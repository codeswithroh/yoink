// Player progression: XP and levels, daily streak, daily quests, sticker album, badges and the weekly league.
// Everything lives in localStorage so it works for practice and on-chain games alike.
import { create } from 'zustand';
import * as R from './rules';

export interface GameRecord {
  t: number;
  mode: 'practice' | 'chain';
  players: number;
  usd: number;
  won: boolean;
  symbol: string;
  tier: R.Tier;
  yoinks: number;
  yoinked: number;
  rank: number;
  xp: number;
}

export interface QuestDef {
  id: string;
  title: string;
  icon: string;
  target: number;
  xp: number;
  /** How much one game adds to this quest. */
  step: (g: GameRecord) => number;
}

const DEGEN = new Set(R.ASSETS.filter((a) => a.degen).map((a) => a.symbol));

export const QUESTS: QuestDef[] = [
  { id: 'play3', title: 'Play 3 games', icon: '🎮', target: 3, xp: 60, step: () => 1 },
  { id: 'yoink4', title: 'Yoink 4 gifts', icon: '🫳', target: 4, xp: 80, step: (g) => g.yoinks },
  { id: 'win1', title: 'Win a table', icon: '🏆', target: 1, xp: 100, step: (g) => +g.won },
  { id: 'big6', title: 'Finish with a gift worth $6+', icon: '💰', target: 1, xp: 90, step: (g) => +(g.usd >= 6) },
  { id: 'table6', title: 'Finish a table of 6 or more', icon: '👥', target: 1, xp: 70, step: (g) => +(g.players >= 6) },
  { id: 'degen', title: 'Keep a degen token to the bell', icon: '🐶', target: 1, xp: 70, step: (g) => +DEGEN.has(g.symbol) },
  { id: 'survive', title: 'Get yoinked and still beat $5', icon: '🛡️', target: 1, xp: 90, step: (g) => +(g.yoinked > 0 && g.usd >= 5) },
  { id: 'chain', title: 'Play a game on chain', icon: '⛓️', target: 1, xp: 120, step: (g) => +(g.mode === 'chain') },
  { id: 'top2', title: 'Finish top 2 twice', icon: '🥈', target: 2, xp: 80, step: (g) => +(g.rank <= 2) },
];

export interface BadgeDef {
  id: string;
  title: string;
  hint: string;
  icon: string;
  test: (p: ProgressData) => boolean;
}

export const BADGES: BadgeDef[] = [
  { id: 'first', title: 'First unwrap', hint: 'Finish a game', icon: '🎁', test: (p) => p.games.length >= 1 },
  { id: 'win', title: 'Top of the tree', hint: 'Win a table', icon: '🎄', test: (p) => p.games.some((g) => g.won) },
  { id: 'sticky', title: 'Sticky fingers', hint: 'Yoink 10 gifts', icon: '🫳', test: (p) => p.totals.yoinks >= 10 },
  { id: 'grail', title: 'Grail hunter', hint: 'Hold a Grail at the bell', icon: '👑', test: (p) => p.games.some((g) => g.tier === 'grail') },
  { id: 'streak3', title: 'Warm hands', hint: '3-day streak', icon: '🔥', test: (p) => p.streak.best >= 3 },
  { id: 'streak7', title: 'Yule log', hint: '7-day streak', icon: '🪵', test: (p) => p.streak.best >= 7 },
  { id: 'chain', title: 'On chain', hint: 'Finish an on-chain game', icon: '⛓️', test: (p) => p.games.some((g) => g.mode === 'chain') },
  { id: 'all8', title: 'Full stocking', hint: 'Collect all 8 tokens', icon: '🧦', test: (p) => R.ASSETS.every((a) => (p.album[a.symbol] ?? []).length > 0) },
  { id: 'ten', title: 'Ten dollar gift', hint: 'Finish with $10+', icon: '💵', test: (p) => p.games.some((g) => g.usd >= 10) },
  { id: 'regular', title: 'Regular', hint: 'Play 25 games', icon: '🪑', test: (p) => p.games.length >= 25 },
];

export const TIERS: R.Tier[] = ['dud', 'common', 'rare', 'grail'];

/** XP to go from level L to L+1. */
export const xpForLevel = (l: number) => 120 + (l - 1) * 70;
export function levelOf(xp: number) {
  let l = 1;
  let left = xp;
  while (left >= xpForLevel(l)) left -= xpForLevel(l++);
  return { level: l, into: left, need: xpForLevel(l) };
}
export const LEVEL_TITLES = ['Elf', 'Caroler', 'Gift wrapper', 'Snowballer', 'Chimney climber', 'Sleigh driver', 'Reindeer wrangler', 'Grinch', 'Krampus', 'Santa'];
export const titleOf = (level: number) => LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, level - 1)];

export const dayKey = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Today's three quests, the same for everyone on the same date. */
export function questsFor(day: string): QuestDef[] {
  const r = rng(hashStr(day));
  const pool = [...QUESTS];
  const out: QuestDef[] = [];
  while (out.length < 3) out.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  return out;
}

export interface Note {
  id: number;
  t: number;
  icon: string;
  text: string;
}

export interface ProgressData {
  xp: number;
  avatar: number;
  sound: boolean;
  streak: { days: number; last: string; best: number };
  quests: { day: string; progress: Record<string, number>; claimed: string[] };
  album: Record<string, R.Tier[]>;
  badges: Record<string, number>;
  totals: { yoinks: number; yoinked: number };
  games: GameRecord[];
  notes: Note[];
  seen: number;
}

export interface Reward {
  xp: number;
  breakdown: { label: string; xp: number }[];
  levelBefore: number;
  levelAfter: number;
  streak: number;
  quests: { def: QuestDef; before: number; after: number; done: boolean }[];
  sticker: { symbol: string; tier: R.Tier; isNew: boolean };
  badges: BadgeDef[];
}

const KEY = 'yoink.progress.v1';
const fresh = (): ProgressData => ({
  xp: 0,
  avatar: 0,
  sound: true,
  streak: { days: 0, last: '', best: 0 },
  quests: { day: dayKey(), progress: {}, claimed: [] },
  album: {},
  badges: {},
  totals: { yoinks: 0, yoinked: 0 },
  games: [],
  notes: [],
  seen: 0,
});

function load(): ProgressData {
  try {
    const p = { ...fresh(), ...JSON.parse(localStorage.getItem(KEY) || '{}') } as ProgressData;
    if (p.quests.day !== dayKey()) p.quests = { day: dayKey(), progress: {}, claimed: [] };
    return p;
  } catch {
    return fresh();
  }
}

/** Streak still counts if the last game was today or yesterday. */
export function liveStreak(s: ProgressData['streak']) {
  const y = dayKey(Date.now() - 864e5);
  return s.last === dayKey() || s.last === y ? s.days : 0;
}

interface ProgressState extends ProgressData {
  lastReward: Reward | null;
  recordGame: (g: Omit<GameRecord, 'xp' | 'tier'> & { usdMicro: number; calls?: number; hits?: number }) => Reward;
  claimQuest: (id: string) => void;
  setAvatar: (i: number) => void;
  setSound: (on: boolean) => void;
  markSeen: () => void;
  reset: () => void;
}

const save = (p: ProgressData) => {
  const { xp, avatar, sound, streak, quests, album, badges, totals, games, notes, seen } = p;
  localStorage.setItem(KEY, JSON.stringify({ xp, avatar, sound, streak, quests, album, badges, totals, games, notes, seen }));
};

let noteId = Date.now();

export const useProgress = create<ProgressState>((set, get) => ({
  ...load(),
  lastReward: null,

  recordGame: (input) => {
    const p = get();
    const today = dayKey();
    const quests = p.quests.day === today ? { ...p.quests, progress: { ...p.quests.progress } } : { day: today, progress: {}, claimed: [] as string[] };
    const tier = R.tierOf(input.usdMicro);
    const streak = { ...p.streak };
    if (streak.last !== today) {
      streak.days = streak.last === dayKey(Date.now() - 864e5) ? streak.days + 1 : 1;
      streak.last = today;
      streak.best = Math.max(streak.best, streak.days);
    }
    const breakdown: Reward['breakdown'] = [{ label: 'Finished a table', xp: 40 }];
    if (input.yoinks) breakdown.push({ label: `${input.yoinks} yoink${input.yoinks > 1 ? 's' : ''}`, xp: input.yoinks * 15 });
    if (input.won) breakdown.push({ label: 'Best gift at the table', xp: 60 });
    const tierXp = { dud: 0, common: 10, rare: 25, grail: 50 }[tier];
    if (tierXp) breakdown.push({ label: `${R.TIER_LABEL[tier]} gift`, xp: tierXp });
    if (input.mode === 'chain') breakdown.push({ label: 'On chain', xp: 30 });
    if (input.calls) breakdown.push({ label: `${input.calls} right call${input.calls > 1 ? 's' : ''}`, xp: input.calls * 10 });
    if (input.hits) breakdown.push({ label: `${input.hits} snowball hit${input.hits > 1 ? 's' : ''}`, xp: Math.min(input.hits, 5) * 2 });
    let xp = breakdown.reduce((a, b) => a + b.xp, 0);
    const mult = 1 + Math.min(streak.days - 1, 6) * 0.05;
    if (mult > 1) {
      const bonus = Math.round(xp * (mult - 1));
      breakdown.push({ label: `${streak.days}-day streak`, xp: bonus });
      xp += bonus;
    }
    const { calls: _c, hits: _h, ...rest } = input;
    void _c;
    void _h;
    const game: GameRecord = { ...rest, tier, xp };

    const qs = questsFor(today).map((def) => {
      const before = quests.progress[def.id] ?? 0;
      const after = Math.min(def.target, before + def.step(game));
      quests.progress[def.id] = after;
      return { def, before, after, done: after >= def.target && before < def.target };
    });

    const have = p.album[input.symbol] ?? [];
    const isNew = !have.includes(tier);
    const album = { ...p.album, [input.symbol]: isNew ? [...have, tier] : have };
    const totals = { yoinks: p.totals.yoinks + input.yoinks, yoinked: p.totals.yoinked + input.yoinked };
    const next: ProgressData = { ...p, xp: p.xp + xp, streak, quests, album, totals, games: [...p.games, game].slice(-200) };
    const badges = { ...p.badges };
    const newBadges = BADGES.filter((b) => !badges[b.id] && b.test(next));
    newBadges.forEach((b) => (badges[b.id] = Date.now()));
    next.badges = badges;

    const notes: Note[] = [];
    const add = (icon: string, text: string) => notes.push({ id: noteId++, t: Date.now(), icon, text });
    const lb = levelOf(p.xp).level;
    const la = levelOf(next.xp).level;
    if (la > lb) add('⭐', `Level ${la}: ${titleOf(la)}`);
    qs.filter((q) => q.done).forEach((q) => add('✅', `Quest done: ${q.def.title}. Claim ${q.def.xp} XP`));
    if (isNew) add('🧩', `New sticker: ${R.TIER_LABEL[tier]} ${input.symbol}`);
    newBadges.forEach((b) => add(b.icon, `Badge unlocked: ${b.title}`));
    next.notes = [...notes.reverse(), ...p.notes].slice(0, 30);

    const reward: Reward = { xp, breakdown, levelBefore: lb, levelAfter: la, streak: streak.days, quests: qs, sticker: { symbol: input.symbol, tier, isNew }, badges: newBadges };
    save(next);
    set({ ...next, lastReward: reward });
    return reward;
  },

  claimQuest: (id) => {
    const p = get();
    const def = QUESTS.find((q) => q.id === id);
    if (!def || p.quests.claimed.includes(id) || (p.quests.progress[id] ?? 0) < def.target) return;
    const next = { ...p, xp: p.xp + def.xp, quests: { ...p.quests, claimed: [...p.quests.claimed, id] } };
    save(next);
    set(next);
  },
  setAvatar: (avatar) => {
    const next = { ...get(), avatar };
    save(next);
    set({ avatar });
  },
  setSound: (sound) => {
    const next = { ...get(), sound };
    save(next);
    set({ sound });
  },
  markSeen: () => {
    const next = { ...get(), seen: Date.now() };
    save(next);
    set({ seen: next.seen });
  },
  reset: () => {
    localStorage.removeItem(KEY);
    set({ ...fresh(), lastReward: null });
  },
}));

// ───────── weekly league ─────────
// You against the table regulars (bots). Their scores follow a fixed curve for the week, seeded by the week number.

const weekStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
};

export interface LeagueRow {
  name: string;
  avatar: number;
  xp: number;
  me: boolean;
  daily: number[];
}

export function league(p: Pick<ProgressData, 'games'>, myName: string, myAvatar: number): LeagueRow[] {
  const start = weekStart();
  const r = rng(hashStr('week' + start));
  const progress = Math.min(1, (Date.now() - start) / (7 * 864e5));
  const day = Math.min(6, Math.floor(progress * 7));
  const rows: LeagueRow[] = ['Mia', 'Theo', 'Ravi', 'Zoe', 'Kai', 'Noor', 'Leo', 'Ivy', 'Sam', 'Ana'].map((name, i) => {
    const total = 300 + r() * 1700;
    const daily = Array.from({ length: 7 }, () => r());
    const sum = daily.reduce((a, b) => a + b, 0);
    const per = daily.map((d, k) => (k <= day ? Math.round((d / sum) * total) : 0));
    return { name, avatar: (i + 1) % 8, xp: per.reduce((a, b) => a + b, 0), me: false, daily: per };
  });
  const mine = Array(7).fill(0);
  p.games.filter((g) => g.t >= start).forEach((g) => (mine[Math.min(6, Math.floor((g.t - start) / 864e5))] += g.xp));
  rows.push({ name: myName || 'You', avatar: myAvatar, xp: mine.reduce((a, b) => a + b, 0), me: true, daily: mine });
  return rows.sort((a, b) => b.xp - a.xp);
}

export const weekEndsIn = () => weekStart() + 7 * 864e5 - Date.now();
