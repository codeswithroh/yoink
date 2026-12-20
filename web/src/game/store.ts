import { create } from 'zustand';
import * as R from './rules';
import { useProgress } from './progress';
import * as sfx from '../audio/sfx';
import type { Keypair } from '@solana/web3.js';
import type { ChainRoom } from '../chain/decode';
import * as Daily from './daily';

/** How long the unwrap beat lasts before the lid pops (matches sfx.playOpen). */
export const LID_POP_MS: Record<R.Tier, number> = { dud: 1500, common: 1700, rare: 1980, grail: 2600 };
export const YOINK_MS = 1100;

export const EMOJI = { laugh: '😂', shock: '😱', fire: '🔥', clap: '👏' } as const;
export const BOT_NAMES = ['Mia', 'Theo', 'Ravi', 'Zoe', 'Kai', 'Noor', 'Leo', 'Ivy', 'Sam', 'Ana'];
export const SEAT_COLORS = ['#ff5d73', '#3ec5ff', '#ffc145', '#7ee081', '#c792ea', '#ff9f43', '#4dd4ac', '#f78fb3'];

export interface Beat {
  kind: 'pick' | 'yoink' | 'turn' | 'end';
  box: number;
  actor: number;
  victim: number;
  tier: R.Tier;
  t0: number;
}

export interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
}

export interface Emote {
  id: number;
  seat: number;
  kind: sfx.Emote;
  t0: number;
}

interface Stats {
  games: number;
  wins: number;
  yoinks: number;
  yoinked: number;
  bestUsd: number;
  history: { t: number; usd: number; won: boolean; symbol: string }[];
}

const loadStats = (): Stats => {
  try {
    const s = JSON.parse(localStorage.getItem('yoink.stats') || '');
    if (s && typeof s.games === 'number') return s;
  } catch {
    /* first visit */
  }
  return { games: 0, wins: 0, yoinks: 0, yoinked: 0, bestUsd: 0, history: [] };
};

export interface ChainInfo {
  wallet: string;
  phase: 'connecting' | 'joining' | 'seated' | 'watching' | 'error';
  error?: string;
  lobbyDeadline: number;
  drawRequested: number;
  rng: 'vrf' | 'tee';
  settled: boolean;
  /** Last transaction this browser sent on the rollup. */
  lastSig?: string;
  /** Every transaction this browser sent for the current game, for the receipts list. */
  txs?: { label: string; sig: string; where: 'tee' | 'devnet' }[];
  claim?: { phase: 'working' | 'done' | 'error'; text: string; sig?: string };
}

interface GameState {
  mode: 'idle' | 'practice' | 'chain';
  /** On-chain table id; -1 for practice. */
  roomId: number;
  chain: ChainInfo | null;
  room: R.Room;
  me: number;
  /** Box contents. Practice mode only: on chain they stay in the private rollup. */
  hidden: R.Deal | null;
  prices: number[];
  history: number[][]; // per asset, last 120 samples
  /** Where prices come from: the MagicBlock oracle, or the practice simulation. */
  priceSource: 'oracle' | 'sim';
  openPrice: number[]; // price per box when it was opened
  beat: Beat | null;
  selected: number;
  toasts: Toast[];
  emotes: Emote[];
  stats: Stats;
  name: string;
  /** Set while playing the Daily Deal (YYYY-MM-DD). */
  daily: string | null;
  /** A bot about to yoink: which seat is eyeing which box (telegraphs the steal). */
  eye: { seat: number; box: number } | null;
  dailyBoard: (Daily.Board & { official: boolean; mine: number; pending?: boolean }) | null;
  verify: { ok: boolean; commitment: string; randomness: string } | null;

  setName: (n: string) => void;
  startPractice: (players: number, bots?: string[], daily?: string) => void;
  joinChain: (id: number) => Promise<void>;
  addBot: () => Promise<void>;
  claimGift: () => Promise<void>;
  leave: () => void;
  select: (b: number) => void;
  act: (b: number) => void;
  keep: () => void;
  emote: (kind: sfx.Emote) => void;
  tick: () => void;
}

let toastId = 0;
/** Your own yoinks this game, for XP and quests. */
export const tally = { yoinks: 0, yoinked: 0, calls: 0, hits: 0 };
let botTimer: ReturnType<typeof setTimeout> | null = null;
let lastSecond = -1;

function randomBytes(): Uint8Array {
  const a = new Uint8Array(32);
  crypto.getRandomValues(a);
  return a;
}

const seedHistory = R.ASSETS.map((a) => {
  const h = [a.ref];
  for (let i = 1; i < 120; i++) h.push(h[i - 1] * (1 + (Math.random() - 0.5) * 2 * a.vol * 4 + ((a.ref - h[i - 1]) / a.ref) * 0.002));
  return h;
});

// ───────── chain context (outside zustand: keypairs and sockets are not state) ─────────

const toGame = (c: ChainRoom): R.Room => chainCtx.toGameRoom!(c);

/** Can `kp` take a seat right now? A finished table reopens (and resets) on the next join. */
const canSit = (c: ChainRoom, kp: Keypair) => {
  const seated = c.seats.slice(0, c.seatCount).some((p) => p.equals(kp.publicKey));
  if (c.status === 'ended') return c.settled && Date.now() > c.endedTs + 12_000;
  return c.status === 'lobby' && !seated && c.seatCount < R.MAX_SEATS;
};

const chainCtx = {
  /** The player asked to sit (not just watch), so join as soon as the table allows it. */
  wantSeat: false,
  autoBotNonce: -1,
  chain: null as import('../chain/client').Chain | null,
  me: null as Keypair | null,
  bots: [] as Keypair[],
  busy: false,
  unsub: null as (() => void) | null,
  poll: null as ReturnType<typeof setInterval> | null,
  heartbeat: null as (() => Promise<void>) | null,
  toGameRoom: null as ((c: ChainRoom) => R.Room) | null,
  lastPriceRead: 0,
  stop() {
    this.wantSeat = false;
    this.unsub?.();
    this.unsub = null;
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    this.bots = [];
  },
  reader: null as import('../chain/client').Chain | null,
  /** Real prices when the practice game started; the practice walk drifts around these. */
  anchor: null as number[] | null,
  /** Oracle prices every 2 s. Feeds that can't be read keep their last value. */
  tickPrices(set: (p: Partial<GameState>) => void, get: () => GameState) {
    if (Date.now() - this.lastPriceRead < 2000) return;
    this.lastPriceRead = Date.now();
    void (async () => {
      if (!this.chain && !this.reader) {
        const [{ Chain }, { burner }] = await Promise.all([import('../chain/client'), import('../chain/wallet')]);
        this.reader = new Chain(burner());
      }
      const live = await (this.chain ?? this.reader)!.prices();
      if (live.every((p) => !p)) return;
      const s = get();
      if (s.mode === 'practice') return;
      const prices = live.map((p, i) => p || s.prices[i]);
      // First real read: drop the simulated history so the charts only show oracle data.
      const history = s.priceSource === 'sim' ? prices.map((p) => Array(120).fill(p)) : s.history.map((h, i) => [...h.slice(1), prices[i]]);
      set({ prices, history, priceSource: 'oracle' });
    })().catch(() => {});
  },
};

export const useGame = create<GameState>((set, get) => {
  const toast = (text: string, tone: Toast['tone'] = 'info') => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 2600);
  };

  const name = (seat: number) => (seat === get().me ? 'You' : get().room.names[seat] ?? '?');

  const scheduleBot = () => {
    if (botTimer) clearTimeout(botTimer);
    const { room, me, mode } = get();
    if (mode === 'chain') return chainBots();
    if (mode !== 'practice' || room.status !== 'live' || room.actor === me || room.pendingBox !== R.NONE) return;
    const plan = R.botMove(room, room.actor, get().prices);
    const telegraph = plan.kind === 'yoink';
    const delay = (telegraph ? 1500 : 900) + Math.random() * 1100 + (room.phase === 'last' ? 600 : 0);
    if (telegraph) setTimeout(() => get().room.actor === room.actor && !get().beat && set({ eye: { seat: room.actor, box: plan.box } }), delay * 0.3);
    botTimer = setTimeout(() => {
      const s = get();
      set({ eye: null });
      if (s.room.status !== 'live' || s.room.actor === s.me || s.beat) {
        if (s.beat) scheduleBot();
        return;
      }
      const still = plan.kind === 'yoink' ? !R.canYoink(s.room, s.room.actor, plan.box) : plan.kind === 'pick' ? R.isSealed(s.room, plan.box) : true;
      const m = still && s.room.actor === room.actor ? plan : R.botMove(s.room, s.room.actor, s.prices);
      if (m.kind === 'keep') s.keep();
      else s.act(m.box);
    }, delay);
  };

  const startTurn = () => {
    const { room, me } = get();
    if (room.status !== 'live') return;
    sfx.playTurnStart(room.actor === me);
    if (room.actor === me && navigator.vibrate) navigator.vibrate(40);
    set({ selected: -1 });
    scheduleBot();
  };

  const finishUnwrap = (b: number) => {
    const s = get();
    const room = structuredClone(s.room);
    const d = s.hidden!;
    const err = R.open(room, d.asset[b], d.usd[b], s.prices, Date.now(), 'open');
    if (err) return;
    const openPrice = [...s.openPrice];
    openPrice[b] = s.prices[d.asset[b]];
    set({ room, openPrice });
    const tier = R.tierOf(d.usd[b]);
    const who = name(room.owner[b]);
    toast(`${who} unwrapped ${R.assetOf(d.asset[b]).symbol} · $${(d.usd[b] / 1e6).toFixed(2)}`, tier === 'grail' ? 'good' : tier === 'dud' ? 'bad' : 'info');
    if (room.phase === 'last') {
      toast('Last call! Everyone gets one swap', 'good');
      sfx.setMusicIntensity(2);
    }
    setTimeout(() => {
      set({ beat: null });
      if (get().room.status === 'ended') endGame();
      else startTurn();
    }, 1100);
  };

  const endGame = () => {
    const s = get();
    const room = s.room;
    sfx.playGameEnd(room.winner === s.me);
    sfx.startMusic('lobby');
    const myBox = R.giftOf(room, s.me);
    const usd = room.finalUsd[s.me] / 1e6;
    const stats = { ...s.stats };
    stats.games += 1;
    if (room.winner === s.me) stats.wins += 1;
    stats.bestUsd = Math.max(stats.bestUsd, usd);
    stats.history = [...stats.history, { t: Date.now(), usd, won: room.winner === s.me, symbol: R.assetOf(room.asset[myBox])?.symbol ?? '?' }].slice(-30);
    localStorage.setItem('yoink.stats', JSON.stringify(stats));
    if (s.me >= 0 && s.me < room.seatCount) {
      const rank = 1 + room.finalUsd.slice(0, room.seatCount).filter((v, i) => i !== s.me && v > room.finalUsd[s.me]).length;
      useProgress.getState().recordGame({
        t: Date.now(),
        mode: s.mode === 'chain' ? 'chain' : 'practice',
        players: room.seatCount,
        usd,
        usdMicro: room.finalUsd[s.me],
        won: room.winner === s.me,
        symbol: R.assetOf(room.asset[myBox])?.symbol ?? '?',
        yoinks: tally.yoinks,
        yoinked: tally.yoinked,
        calls: tally.calls,
        hits: tally.hits,
        rank,
      });
    }
    const myYoinks = tally.yoinks;
    tally.yoinks = tally.yoinked = tally.calls = tally.hits = 0;
    if (s.daily && s.mode === 'practice') {
      const day = s.daily;
      const official = !Daily.myRun(day);
      set({ dailyBoard: { day, rows: [], total: 0, official, mine: usd, pending: true } });
      if (official) Daily.saveRun(day, { usd });
      const done = (b: Daily.Board | null) => {
        if (official && b?.rank) Daily.saveRun(day, { usd, rank: b.rank, total: b.total, sig: b.sig });
        set({ dailyBoard: { ...(b ?? { day, rows: [], total: 0 }), official, mine: usd, pending: false } });
      };
      if (official) void Daily.postRun(day, { name: Daily.playerName(), usd, yoinks: myYoinks, won: room.winner === s.me }).then(done);
      else void Daily.fetchBoard(day).then(done);
    }
    // Publish the randomness and re-derive every box against the commitment.
    let verify: GameState['verify'] = null;
    if (room.randomness) {
      const d = R.deal(room.randomness, room.seatCount);
      const c = R.toHex(R.commitment(room.randomness, d.asset, d.usd, room.nonce, Math.max(0, s.roomId)));
      verify = { ok: c === room.commitment, commitment: room.commitment, randomness: R.toHex(room.randomness) };
    }
    set({ stats, beat: { kind: 'end', box: myBox, actor: room.winner, victim: R.NONE, tier: 'grail', t0: performance.now() }, verify });
  };

  // ───────────────────────── on-chain mode ─────────────────────────
  // The rollup is the source of truth. Every room update is queued and played back as a beat,
  // so the table animates the same way it does in practice.

  const queue: ChainRoom[] = [];
  let draining = false;
  let lastSeq = -1;
  let lastRaw: ChainRoom | null = null;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const seatOf = (c: ChainRoom, kp: Keypair) => c.seats.slice(0, c.seatCount).findIndex((p) => p.equals(kp.publicKey));
  const chainSet = (patch: Partial<ChainInfo>) => set((s) => ({ chain: s.chain ? { ...s.chain, ...patch } : s.chain }));

  /** Crank races (it got there first) are expected and stay quiet; real failures get a toast. */
  const RACES = /Nothing picked|No game in progress|not your turn|Not due yet|already being unwrapped|later slot|not taking players/i;
  const send = async (label: string, build: () => Promise<string>, quiet = false) => {
    try {
      const sig = await build();
      set((s) => ({ chain: s.chain ? { ...s.chain, lastSig: sig, txs: [...(s.chain.txs ?? []), { label, sig, where: 'tee' as const }].slice(-40) } : s.chain }));
      return sig;
    } catch (e) {
      const { errorText } = await import('../chain/client');
      const text = errorText(e);
      if (!quiet && !RACES.test(text)) toast(`${label}: ${text}`, 'bad');
      else console.debug(`[yoink] ${label}: ${text}`);
      return null;
    }
  };

  const onChainRoom = (c: ChainRoom) => {
    queue.push(c);
    void drain();
  };

  const drain = async () => {
    if (draining) return;
    draining = true;
    try {
      while (queue.length) {
        // Skip to the newest update when several are waiting, but never skip an open or yoink.
        const c = queue.shift()!;
        await playUpdate(c);
      }
    } finally {
      draining = false;
    }
  };

  const playUpdate = async (c: ChainRoom) => {
    const s = get();
    if (s.mode !== 'chain' || c.id !== s.roomId) return;
    const prev = s.room;
    const next = toGame(c);
    const kp = chainCtx.me!;
    const me = seatOf(c, kp);
    const first = lastSeq < 0;
    const fresh = c.ev.seq !== lastSeq;
    lastSeq = c.ev.seq;
    lastRaw = c;
    chainSet({ lobbyDeadline: c.lobbyDeadline, drawRequested: c.drawRequested, rng: c.rngSource, settled: c.settled, phase: me >= 0 ? 'seated' : 'watching' });
    if (me >= 0 && me !== s.me) set({ me });

    if (first || !fresh) {
      if (!s.beat) set({ room: next });
      if (first && next.status === 'live') startTurn();
      return;
    }

    // The table reset for a new game: clear the last game's results.
    if (prev.status === 'ended' && next.status !== 'ended') {
      chainSet({ claim: undefined });
      set({ verify: null, beat: null, openPrice: Array(R.MAX_SEATS).fill(0) });
    }

    // A new game started in this room.
    if (prev.status !== 'live' && next.status === 'live') {
      set({ room: next, beat: null, verify: null, openPrice: Array(R.MAX_SEATS).fill(0) });
      sfx.startMusic('game');
      sfx.setMusicIntensity(0);
      toast(`Dealt ${next.seatCount} boxes by ${c.rngSource === 'vrf' ? 'MagicBlock VRF' : 'TEE fallback'} · commitment ${next.commitment.slice(0, 8)}…`);
      await wait(900);
      startTurn();
      return;
    }

    // A box was unwrapped (on the last box the event reads 'end', so diff owners instead).
    const opened = next.owner.findIndex((o, b) => b < next.seatCount && prev.owner[b] === R.NONE && o !== R.NONE);
    if (opened >= 0 && prev.status === 'live') {
      const b = opened;
      const tier = R.tierOf(next.openUsd[b]);
      const actor = next.owner[b];
      set({ room: { ...prev, pendingBox: b }, selected: -1, beat: { kind: 'pick', box: b, actor, victim: R.NONE, tier, t0: performance.now() } });
      if (prev.pendingBox !== b) sfx.playPick();
      sfx.playOpen(tier);
      if (c.ev.kind === 'timeout') sfx.playTimeout();
      await wait(LID_POP_MS[tier]);
      const openPrice = [...get().openPrice];
      openPrice[b] = get().prices[next.asset[b]];
      set({ room: next, openPrice });
      toast(`${name(actor)} unwrapped ${R.assetOf(next.asset[b]).symbol} · $${(next.openUsd[b] / 1e6).toFixed(2)}`, tier === 'grail' ? 'good' : tier === 'dud' ? 'bad' : 'info');
      const left = next.seatCount - next.openedCount;
      if (left <= 2) sfx.setMusicIntensity(2);
      if (next.phase === 'last') toast('Last call! Everyone gets one swap', 'good');
      await wait(1100);
      set({ beat: null });
      if (next.status === 'ended') endChainGame(c);
      else startTurn();
      return;
    }

    if ((c.ev.kind === 'yoink' || c.ev.kind === 'swap') && prev.status === 'live') {
      const b = c.ev.box;
      const actor = c.ev.actor;
      const victim = c.ev.victim;
      set({ room: next, selected: -1, beat: { kind: 'yoink', box: b, actor, victim, tier: 'common', t0: performance.now() } });
      sfx.playYoink(0);
      if (next.totalYoinks === 1) sfx.setMusicIntensity(1);
      if (next.steals[b] >= R.LOCK_AFTER) setTimeout(() => sfx.playLock(), YOINK_MS);
      const stats = { ...get().stats };
      if (actor === me) {
        stats.yoinks += 1;
        tally.yoinks += 1;
      }
      if (victim === me) {
        stats.yoinked += 1;
        tally.yoinked += 1;
        setTimeout(() => sfx.playVictim(), YOINK_MS - 200);
      }
      set({ stats });
      toast(c.ev.kind === 'swap' ? `${name(actor)} swapped with ${name(victim)} for ${R.assetOf(next.asset[b]).symbol}` : `${name(actor)} yoinked ${R.assetOf(next.asset[b]).symbol} from ${name(victim)}`, victim === me ? 'bad' : actor === me ? 'good' : 'info');
      await wait(YOINK_MS + 500);
      set({ beat: null });
      startTurn();
      return;
    }

    if ((c.ev.kind === 'keep' || c.ev.kind === 'last') && prev.status === 'live') {
      set({ room: next, selected: -1 });
      if (c.ev.kind === 'keep') toast(`${name(c.ev.actor)} kept their gift`);
      else {
        toast('Last call! Everyone gets one swap', 'good');
        sfx.setMusicIntensity(2);
      }
      startTurn();
      return;
    }

    if (c.ev.kind === 'pick' && next.pendingBox !== R.NONE) {
      set({ room: next, selected: -1 });
      sfx.playPick();
      return;
    }

    if (c.ev.kind === 'join' && next.seatCount > prev.seatCount) {
      sfx.playClick();
      toast(`${next.names[next.seatCount - 1]} sat down`);
    }
    if (next.status === 'ended' && prev.status === 'live') {
      set({ room: next });
      endChainGame(c);
      return;
    }
    set({ room: next });
  };

  const endChainGame = (c: ChainRoom) => {
    endGame();
    // Commit the result to Solana so gifts can be claimed there.
    if (!c.settled && chainCtx.me) {
      void import('../chain/client').then(({ ixSettle }) =>
        send('Settle', () => chainCtx.chain!.sendEr([ixSettle(c.id, chainCtx.me!.publicKey)])),
      );
    }
  };

  /** Seats this browser signs for: the player plus any bots it added. */
  const myKeys = (): Keypair[] => [chainCtx.me!, ...chainCtx.bots];

  /** Moves for bots this browser added, plus backups for the crank (unwrap, tick, start). */
  const chainBots = () => {
    if (botTimer) clearTimeout(botTimer);
    const s = get();
    const c = lastRaw;
    if (s.mode !== 'chain' || !c || !chainCtx.chain) return;
    const bot = chainCtx.bots.find((k) => seatOf(c, k) === c.actor);
    if (c.status !== 'live' || !bot || c.pendingBox !== R.NONE) return;
    botTimer = setTimeout(async () => {
      const st = get();
      if (st.beat || !lastRaw || lastRaw.actor !== seatOf(lastRaw, bot) || lastRaw.pendingBox !== R.NONE) return;
      const m = R.botMove(st.room, st.room.actor, st.prices);
      const { ixPick, ixYoink } = await import('../chain/client');
      const { ixKeep } = await import('../chain/client');
      const ixb = m.kind === 'pick' ? ixPick(c.id, bot.publicKey, m.box) : m.kind === 'keep' ? ixKeep(c.id, bot.publicKey) : ixYoink(c.id, bot.publicKey, m.box);
      await send('Bot move', () => chainCtx.chain!.sendEr([ixb], [bot]));
    }, 1400 + Math.random() * 2600);
  };

  /** Runs every second in chain mode: keep the game moving even if the crank is late. */
  const chainHeartbeat = async () => {
    const c = lastRaw;
    const chain = chainCtx.chain;
    if (!c || !chain || chainCtx.busy) return;
    const now = Date.now();
    const mine = myKeys();
    const seated = mine.find((k) => seatOf(c, k) >= 0);
    const { ixStart, ixTick, ixUnwrap } = await import('../chain/client');
    if (seated) chainCtx.wantSeat = false;
    chainCtx.busy = true;
    try {
      if (chainCtx.wantSeat && canSit(c, chainCtx.me!)) {
        const { ixJoin } = await import('../chain/client');
        await send('Join', () => chain.sendEr([ixJoin(c.id, chainCtx.me!.publicKey, get().name || 'Player', Math.floor(Math.random() * 8), false)]), true);
        return;
      }
      // Alone at the table when the lobby is about to close: fill the second seat with a bot.
      if (c.status === 'lobby' && seated && c.seatCount === 1 && c.lobbyDeadline && now >= c.lobbyDeadline - 2500 && chainCtx.autoBotNonce !== c.nonce) {
        chainCtx.autoBotNonce = c.nonce;
        chainCtx.busy = false;
        await get().addBot();
        return;
      }
      // Seat 0 deals when the lobby timer ends; anyone else steps in if seat 0 has gone quiet.
      const dealer = seated && (seatOf(c, seated) === 0 || now >= c.lobbyDeadline + 4000);
      if (c.status === 'lobby' && seated && dealer && c.seatCount >= 2 && (now >= c.lobbyDeadline || c.seatCount === R.MAX_SEATS)) {
        await send('Start', () => chain.sendEr([ixStart(c.id, seated.publicKey, Math.floor(Math.random() * 256))], [seated]));
      } else if (c.status === 'drawing' && now > c.drawRequested + 9000) {
        await send('Deal fallback', () => chain.sendEr([ixTick(c.id)]), true);
      } else if (c.status === 'live' && c.pendingBox !== R.NONE && mine.some((k) => seatOf(c, k) === c.actor)) {
        await send('Unwrap', () => chain.sendEr([ixUnwrap(c.id)]), true);
      } else if (c.status === 'live' && now > c.turnDeadline + 2500) {
        await send('Shot clock', () => chain.sendEr([ixTick(c.id)]), true);
      }
    } finally {
      chainCtx.busy = false;
    }
  };
  chainCtx.heartbeat = chainHeartbeat;

  return {
    mode: 'idle',
    roomId: -1,
    chain: null,
    room: R.emptyRoom(),
    me: 0,
    hidden: null,
    prices: seedHistory.map((h) => h[h.length - 1]),
    history: seedHistory,
    priceSource: 'sim',
    openPrice: Array(R.MAX_SEATS).fill(0),
    beat: null,
    selected: -1,
    toasts: [],
    emotes: [],
    stats: loadStats(),
    name: localStorage.getItem('yoink.name') || '',
    verify: null,
    daily: null,
    eye: null,
    dailyBoard: null,

    setName: (n) => {
      localStorage.setItem('yoink.name', n);
      set({ name: n });
    },

    startPractice: (players, given, daily) => {
      chainCtx.anchor = get().priceSource === 'oracle' ? [...get().prices] : null;
      tally.yoinks = tally.yoinked = tally.calls = tally.hits = 0;
      useProgress.setState({ lastReward: null });
      const n = Math.max(2, Math.min(R.MAX_SEATS, players));
      const room = R.emptyRoom();
      const bots = given?.length ? given : [...BOT_NAMES].sort(() => Math.random() - 0.5);
      room.seatCount = n;
      room.names = Array.from({ length: n }, (_, i) => (i === 0 ? get().name || 'You' : bots[(i - 1) % bots.length]));
      room.avatars = Array.from({ length: n }, (_, i) => i);
      room.bots = Array.from({ length: n }, (_, i) => i !== 0);
      room.nonce = (get().room.nonce || 0) + 1;
      room.lastCall = true;
      const randomness = daily ? Daily.dailySeed(daily) : randomBytes();
      const d = R.deal(randomness, n);
      room.commitment = R.toHex(R.commitment(randomness, d.asset, d.usd, room.nonce, 0));
      R.begin(room, randomness, Date.now());
      room.randomness = randomness;
      set({ mode: 'practice', roomId: -1, chain: null, room, me: 0, hidden: d, beat: null, selected: -1, verify: null, daily: daily ?? null, dailyBoard: null, openPrice: Array(R.MAX_SEATS).fill(0) });
      sfx.startMusic('game');
      sfx.setMusicIntensity(0);
      toast(`Dealt ${n} boxes · commitment ${room.commitment.slice(0, 8)}…`);
      setTimeout(startTurn, 900);
    },

    leave: () => {
      if (botTimer) clearTimeout(botTimer);
      sfx.startMusic('off');
      const s = get();
      if (s.mode === 'chain') {
        const c = lastRaw;
        if (c && c.status === 'lobby' && chainCtx.chain) {
          void import('../chain/client').then(({ ixLeave }) => {
            for (const k of myKeys()) if (seatOf(c, k) >= 0) void chainCtx.chain!.sendEr([ixLeave(c.id, k.publicKey)], [k]).catch(() => {});
          });
        }
        chainCtx.stop();
        queue.length = 0;
        lastSeq = -1;
        lastRaw = null;
      }
      set({ mode: 'idle', roomId: -1, chain: null, room: R.emptyRoom(), hidden: null, beat: null, verify: null });
    },

    joinChain: async (id) => {
      const [{ Chain, ixJoin }, { burner }, { toGameRoom }] = await Promise.all([import('../chain/client'), import('../chain/wallet'), import('../chain/decode')]);
      chainCtx.toGameRoom = toGameRoom;
      chainCtx.stop();
      queue.length = 0;
      lastSeq = -1;
      lastRaw = null;
      const me = burner();
      chainCtx.me = me;
      chainCtx.chain ??= new Chain(me);
      const chain = chainCtx.chain;
      set({
        mode: 'chain', roomId: id, room: R.emptyRoom(), hidden: null, beat: null, verify: null, me: -1,
        openPrice: Array(R.MAX_SEATS).fill(0),
        chain: { wallet: me.publicKey.toBase58(), phase: 'connecting', lobbyDeadline: 0, drawRequested: 0, rng: 'vrf', settled: false },
      });
      try {
        await chain.connect();
        let c = await chain.room(id);
        if (!c) throw new Error(`Table ${id} is not open on the rollup yet`);
        // A finished game nobody committed would block the table forever: commit it, then sit.
        if (c.status === 'ended' && !c.settled) {
          const { ixSettle } = await import('../chain/client');
          await chain.sendEr([ixSettle(id, me.publicKey)]).catch(() => {});
          await new Promise((r) => setTimeout(r, 600));
        }
        chainCtx.wantSeat = true;
        if (canSit(c, me)) {
          chainSet({ phase: 'joining' });
          const sig = await chain.sendEr([ixJoin(id, me.publicKey, get().name || 'Player', Math.floor(Math.random() * 8), false)]);
          chainSet({ lastSig: sig, txs: [{ label: 'Join table', sig, where: 'tee' }] });
          c = (await chain.room(id)) ?? c;
        }
        chainCtx.unsub = await chain.watch(id, onChainRoom);
        // Websocket backup: re-read the room every 2 s.
        chainCtx.poll = setInterval(() => void chain.room(id).then((r) => r && (r.ev.seq !== lastSeq || r.status !== lastRaw?.status) && onChainRoom(r)).catch(() => {}), 2000);
        onChainRoom(c);
        sfx.startMusic(c.status === 'live' ? 'game' : 'lobby');
      } catch (e) {
        const { errorText } = await import('../chain/client');
        chainSet({ phase: 'error', error: errorText(e) });
      }
    },

    addBot: async () => {
      const s = get();
      const c = lastRaw;
      if (s.mode !== 'chain' || !c || c.status !== 'lobby' || c.seatCount >= R.MAX_SEATS || !chainCtx.chain) return;
      const [{ Keypair }, { ixJoin }] = await Promise.all([import('@solana/web3.js'), import('../chain/client')]);
      const bot = Keypair.generate();
      const taken = new Set(c.names);
      const nm = BOT_NAMES.find((n) => !taken.has(`${n} (bot)`)) ?? 'Bot';
      const sig = await send('Add bot', () => chainCtx.chain!.sendEr([ixJoin(c.id, bot.publicKey, `${nm} (bot)`.slice(0, 12), chainCtx.bots.length + 1, true)], [bot]));
      if (sig) chainCtx.bots.push(bot);
    },

    claimGift: async () => {
      const s = get();
      const c = lastRaw;
      const chain = chainCtx.chain;
      if (s.mode !== 'chain' || !c || c.status !== 'ended' || !chain || s.me < 0) return;
      const b = R.giftOf(s.room, s.me);
      if (b < 0) return;
      const { ixClaim, ixSettle, errorText } = await import('../chain/client');
      const { roomPda } = await import('../chain/config');
      const { decodeRoom } = await import('../chain/decode');
      const step = (text: string) => chainSet({ claim: { phase: 'working', text } });
      try {
        if (!c.settled) {
          step('Committing the result to Solana…');
          await chain.sendEr([ixSettle(c.id, chain.me.publicKey)]);
        }
        step('Waiting for Solana to see the result…');
        for (let i = 0; i < 40; i++) {
          const info = await chain.l1.getAccountInfo(roomPda(c.id));
          const l1 = info && decodeRoom(info.data);
          if (l1 && l1.nonce === c.nonce && l1.status === 'ended' && l1.settled) break;
          if (i === 39) throw new Error('Result not on Solana yet, try again in a minute');
          await wait(1500);
        }
        step('Minting your gift…');
        let sig: string;
        const res = await fetch(import.meta.env.VITE_CLAIM_URL || '/api/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ room: c.id, nonce: c.nonce, seat: s.me }) }).catch(() => null);
        const body = res ? await res.json().catch(() => ({})) : {};
        if (res?.ok && body.sig) {
          sig = body.sig;
        } else if (body.error === 'Already claimed') {
          throw new Error('Already claimed');
        } else if ((await chain.balance()) >= 0.003) {
          // No sponsor reachable (e.g. local dev): pay the rent from the burner.
          sig = await chain.sendL1([ixClaim(c.id, c.nonce, s.me, c.asset[b], chain.me.publicKey)]);
        } else {
          throw new Error(body.error || 'Claim sponsor unreachable');
        }
        const amount = Number(c.units[b]) / 1e8;
        const shown = amount >= 1000 ? amount.toLocaleString('en-US', { maximumFractionDigits: 0 }) : amount >= 1 ? amount.toFixed(2) : amount.toPrecision(3);
        set((s) => ({ chain: s.chain ? { ...s.chain, claim: { phase: 'done', text: `${shown} ${R.assetOf(c.asset[b]).symbol}`, sig }, txs: [...(s.chain.txs ?? []), { label: 'Claim on Solana', sig, where: 'devnet' as const }] } : s.chain }));
        sfx.playClick();
      } catch (e) {
        chainSet({ claim: { phase: 'error', text: errorText(e) } });
      }
    },

    select: (b) => {
      const s = get();
      if (s.room.actor !== s.me || s.beat) return;
      if (b === s.selected) return s.act(b);
      sfx.playClick();
      set({ selected: b });
    },

    act: (b) => {
      const s = get();
      if (s.beat || s.room.status !== 'live') return;
      if (s.mode === 'chain') {
        if (s.room.actor !== s.me || !chainCtx.chain) return;
        const err = R.isSealed(s.room, b) ? R.pick(structuredClone(s.room), s.me, b) : R.canYoink(s.room, s.me, b);
        if (err) return toast(R.ERROR_TEXT[err], 'bad');
        set({ selected: b });
        sfx.playClick();
        const id = s.roomId;
        const me = chainCtx.me!;
        void import('../chain/client').then(async ({ ixPick, ixYoink, ixUnwrap }) => {
          if (R.isSealed(s.room, b)) {
            const ok = await send('Pick', () => chainCtx.chain!.sendEr([ixPick(id, me.publicKey, b)]));
            // Unwrap must land in a later slot than the pick.
            if (ok) setTimeout(() => void send('Unwrap', () => chainCtx.chain!.sendEr([ixUnwrap(id)]), true), 450);
          } else {
            await send('Yoink', () => chainCtx.chain!.sendEr([ixYoink(id, me.publicKey, b)]));
          }
        });
        return;
      }
      const actor = s.room.actor;
      const room = structuredClone(s.room);
      if (R.isSealed(room, b)) {
        const err = R.pick(room, actor, b);
        if (err) return toast(R.ERROR_TEXT[err], 'bad');
        const tier = R.tierOf(s.hidden!.usd[b]);
        set({ room, selected: -1, beat: { kind: 'pick', box: b, actor, victim: R.NONE, tier, t0: performance.now() } });
        sfx.playPick();
        sfx.playOpen(tier);
        setTimeout(() => finishUnwrap(b), LID_POP_MS[tier]);
      } else {
        const swap = room.phase === 'last';
        const err = R.yoink(room, actor, b, Date.now(), s.prices);
        if (err) return toast(R.ERROR_TEXT[err], 'bad');
        const victim = s.room.owner[b];
        set({ room, selected: -1, beat: { kind: 'yoink', box: b, actor, victim, tier: 'common', t0: performance.now() } });
        sfx.playYoink(0);
        if (room.totalYoinks === 1) sfx.setMusicIntensity(1);
        if (room.steals[b] >= R.LOCK_AFTER) setTimeout(() => sfx.playLock(), YOINK_MS);
        const stats = { ...s.stats };
        if (actor === s.me) {
          stats.yoinks += 1;
          tally.yoinks += 1;
        }
        if (victim === s.me) {
          stats.yoinked += 1;
        tally.yoinked += 1;
          setTimeout(() => sfx.playVictim(), YOINK_MS - 200);
        }
        set({ stats });
        toast(swap ? `${name(actor)} swapped with ${name(victim)} for ${R.assetOf(room.asset[b]).symbol}` : `${name(actor)} yoinked ${R.assetOf(room.asset[b]).symbol} from ${name(victim)}`, victim === s.me ? 'bad' : actor === s.me ? 'good' : 'info');
        if (victim !== s.me && Math.random() < 0.6) {
          const id = Date.now();
          setTimeout(() => set((st) => ({ emotes: [...st.emotes.slice(-6), { id, seat: victim, kind: 'shock', t0: performance.now() }] })), YOINK_MS);
        }
        setTimeout(() => {
          set({ beat: null });
          if (get().room.status === 'ended') endGame();
          else startTurn();
        }, YOINK_MS + 500);
      }
      const left = room.seatCount - room.openedCount;
      if (left <= 2) sfx.setMusicIntensity(2);
    },

    keep: () => {
      const s = get();
      if (s.mode === 'chain') {
        if (s.room.phase !== 'last' || s.room.actor !== s.me || !chainCtx.chain || !chainCtx.me) return;
        sfx.playClick();
        const id = s.roomId;
        const me = chainCtx.me;
        void import('../chain/client').then(({ ixKeep }) => send('Keep', () => chainCtx.chain!.sendEr([ixKeep(id, me.publicKey)])));
        return;
      }
      if (s.mode !== 'practice' || s.beat || s.room.status !== 'live' || s.room.phase !== 'last') return;
      const room = structuredClone(s.room);
      const actor = room.actor;
      if (R.keep(room, actor, Date.now(), s.prices)) return;
      sfx.playClick();
      toast(`${name(actor)} kept ${R.giftOf(room, actor) >= 0 ? R.assetOf(room.asset[R.giftOf(room, actor)]).symbol : 'their gift'}`, 'info');
      set({ room, selected: -1 });
      if (room.status === 'ended') endGame();
      else startTurn();
    },

    emote: (kind) => {
      const s = get();
      if (s.mode === 'idle') return;
      const last = s.emotes.filter((e) => e.seat === s.me).at(-1);
      if (last && performance.now() - last.t0 < 2000) return;
      sfx.playEmote(kind, 0);
      set({ emotes: [...s.emotes.slice(-6), { id: Date.now(), seat: s.me, kind, t0: performance.now() }] });
    },

    tick: () => {
      const s = get();
      if (s.mode === 'chain') {
        void chainCtx.heartbeat?.();
        chainCtx.tickPrices(set, get);
        const room = s.room;
        if (room.status === 'live' && !s.beat && room.actor === s.me) {
          const left = Math.ceil((room.turnDeadline - Date.now()) / 1000);
          if (left !== lastSecond && left >= 0 && left <= 15) {
            lastSecond = left;
            sfx.countdownTick(left);
          }
        }
        return;
      }
      if (s.mode !== 'practice') {
        chainCtx.tickPrices(set, get);
        return;
      }
      // Practice: a faster walk around the real prices, so a two-minute game has swings.
      // Degen tokens move ~3x more than blue chips.
      const prices = s.prices.map((p, i) => {
        const a = R.ASSETS[i];
        const anchor = chainCtx.anchor?.[i] || a.ref;
        const shock = (Math.random() - 0.5) * 2 * a.vol * 4;
        const pull = ((anchor - p) / anchor) * 0.002;
        return p * (1 + shock + pull);
      });
      const history = s.history.map((h, i) => [...h.slice(1), prices[i]]);
      set({ prices, history, priceSource: 'sim' });
      const room = s.room;
      if (room.status !== 'live' || s.beat) return;
      const left = Math.ceil((room.turnDeadline - Date.now()) / 1000);
      if (left !== lastSecond && left >= 0 && left <= 15) {
        lastSecond = left;
        if (room.actor === s.me) sfx.countdownTick(left);
      }
      if (Date.now() > room.turnDeadline) {
        // The shot clock opens the first sealed box for whoever is up (same as `tick` on chain).
        sfx.playTimeout();
        if (room.phase === 'last') {
          toast(`${name(room.actor)} ran out of time and keeps their gift`, room.actor === s.me ? 'bad' : 'info');
          return s.keep();
        }
        const b = R.firstSealed(room);
        if (b < 0) return;
        toast(`${name(room.actor)} ran out of time`, room.actor === s.me ? 'bad' : 'info');
        s.act(b);
      }
    },
  };
});

let ticker: ReturnType<typeof setInterval> | null = null;
export function startTicker() {
  if (ticker) return;
  ticker = setInterval(() => useGame.getState().tick(), 1000);
}

// Dev only: lets the QA and demo-recording scripts drive the game.
if (import.meta.env.DEV) Object.assign(window, { __yoink: useGame, __R: R });
