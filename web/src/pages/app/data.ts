import * as R from '../../game/rules';
import type { GameRecord } from '../../game/progress';
import { dayKey } from '../../game/progress';

export function summary(games: GameRecord[], since = 0) {
  const g = games.filter((x) => x.t >= since);
  const n = g.length;
  return {
    n,
    wins: g.filter((x) => x.won).length,
    winRate: n ? g.filter((x) => x.won).length / n : 0,
    best: g.reduce((a, x) => Math.max(a, x.usd), 0),
    avg: n ? g.reduce((a, x) => a + x.usd, 0) / n : 0,
    yoinks: g.reduce((a, x) => a + x.yoinks, 0),
    xp: g.reduce((a, x) => a + x.xp, 0),
  };
}

/** Percent change between this week and last week, or null when there is nothing to compare. */
export function delta(games: GameRecord[], pick: (s: ReturnType<typeof summary>) => number) {
  const now = Date.now();
  const a = summary(games.filter((g) => g.t >= now - 7 * 864e5));
  const b = summary(games.filter((g) => g.t >= now - 14 * 864e5 && g.t < now - 7 * 864e5));
  const va = pick(a);
  const vb = pick(b);
  if (!vb) return va ? null : null;
  return (va - vb) / vb;
}

export function perDay(games: GameRecord[]) {
  const m: Record<string, number> = {};
  games.forEach((g) => (m[dayKey(g.t)] = (m[dayKey(g.t)] ?? 0) + 1));
  return m;
}

/** Days of the current week (Mon..Sun) on which you played. */
export function weekDots(games: GameRecord[]) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  const mon = d.getTime() - ((d.getDay() + 6) % 7) * 864e5;
  const days = perDay(games);
  return Array.from({ length: 7 }, (_, i) => {
    const t = mon + i * 864e5;
    return { label: 'MTWTFSS'[i], played: (days[dayKey(t)] ?? 0) > 0, today: dayKey(t) === dayKey(), future: t > Date.now() };
  });
}

/** Playstyle 0..1 on five axes. */
export function playstyle(games: GameRecord[]) {
  const g = games.slice(-40);
  if (!g.length) return [0, 0, 0, 0, 0];
  const n = g.length;
  const degen = new Set(R.ASSETS.filter((a) => a.degen).map((a) => a.symbol));
  return [
    Math.min(1, g.reduce((a, x) => a + x.yoinks, 0) / n / 2.5), // Thief
    Math.min(1, g.filter((x) => x.won).length / n / 0.5), // Winner
    Math.min(1, g.filter((x) => degen.has(x.symbol)).length / n), // Degen
    Math.min(1, g.filter((x) => x.yoinked === 0).length / n), // Untouchable
    Math.min(1, g.filter((x) => x.players >= 6).length / n), // Crowd
  ];
}
export const STYLE_AXES = ['Thief', 'Winner', 'Degen', 'Untouchable', 'Crowd'];

/** What a box tends to hold: sample the real deal function many times. */
let oddsCache: { tier: Record<R.Tier, number>; asset: number[] } | null = null;
export function boxOdds() {
  if (oddsCache) return oddsCache;
  const tier: Record<R.Tier, number> = { dud: 0, common: 0, rare: 0, grail: 0 };
  const asset = Array(R.ASSETS.length).fill(0);
  let n = 0;
  for (let k = 0; k < 400; k++) {
    const rnd = new Uint8Array(32);
    crypto.getRandomValues(rnd);
    const d = R.deal(rnd, 8);
    for (let b = 0; b < 8; b++) {
      tier[R.tierOf(d.usd[b])]++;
      asset[d.asset[b]]++;
      n++;
    }
  }
  (Object.keys(tier) as R.Tier[]).forEach((t) => (tier[t] /= n));
  oddsCache = { tier, asset: asset.map((a) => a / n) };
  return oddsCache;
}
