// YOINK rules, ported 1:1 from programs/yoink/src/logic.rs.
// Used for bot practice games and to re-derive every box from the published randomness.
import { sha256 } from '@noble/hashes/sha2.js';

export const MAX_SEATS = 8;
export const NONE = 255;
export const TURN_SECS = 15;
export const FIRST_TURN_BONUS_SECS = 4;
export const LOCK_AFTER = 2;
/** Last Call: once every box is open, each player in turn order gets one swap-or-keep. */
export const LAST_SECS = 12;
export const SEAT_USD_MICRO = 5_000_000;

export type Status = 'lobby' | 'drawing' | 'live' | 'ended';
export type EventKind = 'none' | 'join' | 'deal' | 'pick' | 'open' | 'yoink' | 'timeout' | 'end' | 'last' | 'swap' | 'keep';

export interface AssetInfo {
  symbol: string;
  name: string;
  color: string;
  degen: boolean;
  /** Fallback price in USD when no oracle read is available. */
  ref: number;
  /** Per-second volatility for the practice price walk. */
  vol: number;
}

/** Safe lookup: a stale or out-of-range index (e.g. mid table reset) falls back to the first asset. */
export const assetOf = (i: number | undefined) => ASSETS[i ?? 0] ?? ASSETS[0];

export const ASSETS: AssetInfo[] = [
  { symbol: 'SOL', name: 'Solana', color: '#9945ff', degen: false, ref: 57.6, vol: 0.0006 },
  { symbol: 'BTC', name: 'Bitcoin', color: '#f7931a', degen: false, ref: 45_840, vol: 0.0003 },
  { symbol: 'ETH', name: 'Ether', color: '#627eea', degen: false, ref: 1_486, vol: 0.0004 },
  { symbol: 'BONK', name: 'Bonk', color: '#ff8a00', degen: true, ref: 0.00000196, vol: 0.0018 },
  { symbol: 'WIF', name: 'dogwifhat', color: '#c49a6c', degen: true, ref: 0.116, vol: 0.0016 },
  { symbol: 'JUP', name: 'Jupiter', color: '#36c3a5', degen: false, ref: 0.20, vol: 0.0009 },
  { symbol: 'PENGU', name: 'Pudgy Penguins', color: '#7ec8ff', degen: true, ref: 0.00336, vol: 0.0017 },
  { symbol: 'POPCAT', name: 'Popcat', color: '#f2c94c', degen: true, ref: 0.0244, vol: 0.002 },
];

export interface Room {
  status: Status;
  nonce: number;
  seatCount: number;
  names: string[];
  avatars: number[];
  bots: boolean[];
  order: number[];
  actor: number;
  nextPtr: number;
  turnDeadline: number; // ms
  forbidden: number;
  pendingBox: number;
  openedCount: number;
  owner: number[];
  asset: number[];
  units: number[]; // whole tokens (float) for display; chain uses 8-decimal integers
  openUsd: number[]; // micro-USD at open
  steals: number[];
  finalUsd: number[]; // per seat, micro-USD
  winner: number;
  totalYoinks: number;
  commitment: string;
  randomness: Uint8Array | null;
  ev: { seq: number; kind: EventKind; actor: number; box: number; victim: number };
  /** Practice tables play a Last Call round; the on-chain program ends at the last unwrap. */
  lastCall?: boolean;
  phase?: 'open' | 'last';
}

export function hash(...parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((s, p) => s + p.length, 0);
  const buf = new Uint8Array(len);
  let o = 0;
  for (const p of parts) {
    buf.set(p, o);
    o += p.length;
  }
  return sha256(buf);
}

const enc = (s: string) => new TextEncoder().encode(s);

export interface Deal {
  asset: number[];
  usd: number[]; // micro-USD
  grail: number;
  coal: number;
}

export function deal(randomness: Uint8Array, n: number): Deal {
  const h = hash(randomness, enc('boxes'));
  const grail = h[0] % n;
  let coal = h[1] % n;
  if (coal === grail) coal = (coal + 1) % n;
  const w = new Array<bigint>(MAX_SEATS).fill(0n);
  const asset = new Array<number>(MAX_SEATS).fill(0);
  for (let i = 0; i < n; i++) {
    const hi = hash(randomness, enc('box'), new Uint8Array([i]));
    w[i] = 70n + BigInt((hi[0] | (hi[1] << 8)) % 61);
    asset[i] = hi[2] % ASSETS.length;
  }
  w[grail] *= 4n;
  w[coal] = 20n;
  const total = BigInt(SEAT_USD_MICRO) * BigInt(n);
  const sum = w.slice(0, n).reduce((a, b) => a + b, 0n);
  const usd = new Array<bigint>(MAX_SEATS).fill(0n);
  let given = 0n;
  for (let i = 0; i < n; i++) {
    usd[i] = (total * w[i]) / sum;
    given += usd[i];
  }
  usd[grail] += total - given;
  return { asset, usd: usd.map(Number), grail, coal };
}

export function turnOrder(randomness: Uint8Array, n: number): number[] {
  const order = new Array<number>(MAX_SEATS).fill(NONE);
  for (let i = 0; i < n; i++) order[i] = i;
  const h = hash(randomness, enc('order'));
  for (let i = n - 1; i >= 1; i--) {
    const j = h[i] % (i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

export function commitment(randomness: Uint8Array, asset: number[], usd: number[], nonce: number, room: number): Uint8Array {
  const usdBytes = new Uint8Array(MAX_SEATS * 8);
  const dv = new DataView(usdBytes.buffer);
  usd.forEach((v, i) => dv.setBigUint64(i * 8, BigInt(v), true));
  const nb = new Uint8Array(4);
  new DataView(nb.buffer).setUint32(0, nonce, true);
  return hash(randomness, Uint8Array.from(asset), usdBytes, nb, new Uint8Array([room]));
}

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export type RuleError =
  | 'NotYourTurn'
  | 'NotLive'
  | 'BoxNotSealed'
  | 'NotOpened'
  | 'OwnGift'
  | 'Locked'
  | 'NoYoinkBack'
  | 'BadBox'
  | 'Pending'
  | 'NoPrice';

export const ERROR_TEXT: Record<RuleError, string> = {
  NotYourTurn: 'Not your turn',
  NotLive: 'No game running',
  BoxNotSealed: 'Already open',
  NotOpened: 'Still sealed',
  OwnGift: "That's yours",
  Locked: 'Locked after 2 yoinks',
  NoYoinkBack: "Can't yoink it straight back",
  BadBox: 'No such box',
  Pending: 'Unwrapping…',
  NoPrice: 'No price yet',
};

export const isSealed = (r: Room, b: number) => b < r.seatCount && r.owner[b] === NONE;
export const giftOf = (r: Room, seat: number) => r.owner.findIndex((o, b) => b < r.seatCount && o === seat);

export function emptyRoom(): Room {
  return {
    status: 'lobby',
    nonce: 0,
    seatCount: 0,
    names: [],
    avatars: [],
    bots: [],
    order: new Array(MAX_SEATS).fill(NONE),
    actor: NONE,
    nextPtr: 0,
    turnDeadline: 0,
    forbidden: NONE,
    pendingBox: NONE,
    openedCount: 0,
    owner: new Array(MAX_SEATS).fill(NONE),
    asset: new Array(MAX_SEATS).fill(0),
    units: new Array(MAX_SEATS).fill(0),
    openUsd: new Array(MAX_SEATS).fill(0),
    steals: new Array(MAX_SEATS).fill(0),
    finalUsd: new Array(MAX_SEATS).fill(0),
    winner: NONE,
    totalYoinks: 0,
    commitment: '',
    randomness: null,
    ev: { seq: 0, kind: 'none', actor: NONE, box: NONE, victim: NONE },
  };
}

function bump(r: Room, kind: EventKind, actor: number, box = NONE, victim = NONE) {
  r.ev = { seq: r.ev.seq + 1, kind, actor, box, victim };
}

export function begin(r: Room, randomness: Uint8Array, now: number) {
  const n = r.seatCount;
  r.order = turnOrder(randomness, n);
  r.actor = r.order[0];
  r.nextPtr = 1;
  r.forbidden = NONE;
  r.pendingBox = NONE;
  r.openedCount = 0;
  r.owner = new Array(MAX_SEATS).fill(NONE);
  r.steals = new Array(MAX_SEATS).fill(0);
  r.finalUsd = new Array(MAX_SEATS).fill(0);
  r.winner = NONE;
  r.status = 'live';
  r.phase = 'open';
  r.turnDeadline = now + (TURN_SECS + FIRST_TURN_BONUS_SECS) * 1000;
  bump(r, 'deal', r.actor);
}

export function pick(r: Room, seat: number, b: number): RuleError | null {
  if (r.status !== 'live') return 'NotLive';
  if (seat !== r.actor) return 'NotYourTurn';
  if (r.pendingBox !== NONE) return 'Pending';
  if (b >= r.seatCount) return 'BadBox';
  if (!isSealed(r, b)) return 'BoxNotSealed';
  r.pendingBox = b;
  bump(r, 'pick', seat, b);
  return null;
}

/** Unwrap the pending box at `price` (USD per whole token). */
export function open(r: Room, boxAsset: number, boxUsd: number, prices: number[], now: number, kind: EventKind = 'open'): RuleError | null {
  if (r.status !== 'live') return 'NotLive';
  const b = r.pendingBox;
  if (b === NONE) return 'BadBox';
  const seat = r.actor;
  const price = prices[boxAsset];
  if (!(price > 0)) return 'NoPrice';
  r.owner[b] = seat;
  r.asset[b] = boxAsset;
  r.units[b] = boxUsd / 1e6 / price;
  r.openUsd[b] = boxUsd;
  r.openedCount += 1;
  r.forbidden = NONE;
  r.pendingBox = NONE;
  bump(r, kind, seat, b);
  if (r.openedCount === r.seatCount) {
    if (r.lastCall) {
      r.phase = 'last';
      r.actor = r.order[0];
      r.nextPtr = 1;
      r.turnDeadline = now + LAST_SECS * 1000;
      bump(r, 'last', r.actor);
    } else finish(r, prices);
  } else {
    r.actor = r.order[r.nextPtr];
    r.nextPtr += 1;
    r.turnDeadline = now + TURN_SECS * 1000;
  }
  return null;
}

export function canYoink(r: Room, seat: number, b: number): RuleError | null {
  if (r.status !== 'live') return 'NotLive';
  if (seat !== r.actor) return 'NotYourTurn';
  if (b >= r.seatCount) return 'BadBox';
  if (r.pendingBox !== NONE) return 'Pending';
  const victim = r.owner[b];
  if (victim === NONE) return 'NotOpened';
  if (victim === seat) return 'OwnGift';
  if (r.steals[b] >= LOCK_AFTER) return 'Locked';
  if (r.forbidden === b) return 'NoYoinkBack';
  if (r.phase === 'last') {
    const mine = giftOf(r, seat);
    if (mine >= 0 && r.steals[mine] >= LOCK_AFTER) return 'Locked';
  }
  return null;
}

const nextLast = (r: Room, now: number, prices: number[]) => {
  if (r.nextPtr >= r.seatCount) return finish(r, prices);
  r.actor = r.order[r.nextPtr];
  r.nextPtr += 1;
  r.turnDeadline = now + LAST_SECS * 1000;
};

/** Last Call: pass, keeping your gift. */
export function keep(r: Room, seat: number, now: number, prices: number[]): RuleError | null {
  if (r.status !== 'live') return 'NotLive';
  if (r.phase !== 'last') return 'BadBox';
  if (seat !== r.actor) return 'NotYourTurn';
  bump(r, 'keep', seat);
  nextLast(r, now, prices);
  return null;
}

export function yoink(r: Room, seat: number, b: number, now: number, prices: number[] = []): RuleError | null {
  const e = canYoink(r, seat, b);
  if (e) return e;
  const victim = r.owner[b];
  if (r.phase === 'last') {
    // A swap: you take theirs, they get yours. Play moves on down the order, not to the victim.
    const mine = giftOf(r, seat);
    r.owner[b] = seat;
    if (mine >= 0) r.owner[mine] = victim;
    r.steals[b] += 1;
    r.totalYoinks += 1;
    bump(r, 'swap', seat, b, victim);
    nextLast(r, now, prices);
    return null;
  }
  r.owner[b] = seat;
  r.steals[b] += 1;
  r.totalYoinks += 1;
  r.actor = victim;
  r.forbidden = b;
  r.turnDeadline = now + TURN_SECS * 1000;
  bump(r, 'yoink', seat, b, victim);
  return null;
}

export const firstSealed = (r: Room) => {
  for (let b = 0; b < r.seatCount; b++) if (isSealed(r, b)) return b;
  return -1;
};

/** Current value of box `b` in USD at `prices`. */
export const valueOf = (r: Room, b: number, prices: number[]) =>
  r.owner[b] === NONE ? 0 : r.units[b] * (prices[r.asset[b]] || 0);

export function finish(r: Room, prices: number[]) {
  let best = -1;
  r.winner = NONE;
  for (let b = 0; b < r.seatCount; b++) {
    const seat = r.owner[b];
    if (seat === NONE) continue;
    const v = Math.round(valueOf(r, b, prices) * 1e6);
    r.finalUsd[seat] = v;
    if (v > best) {
      best = v;
      r.winner = seat;
    }
  }
  r.status = 'ended';
  r.actor = NONE;
  bump(r, 'end', r.winner);
}

// ───────────── bots ─────────────
// FiveThirtyEight's white-elephant rule: steal when the best stealable gift is worth at least
// the average sealed box. Prize total is public ($5 a seat), so the sealed average is known.

export function sealedAverage(r: Room, prices: number[]): number {
  const sealed = r.seatCount - r.openedCount;
  if (sealed <= 0) return 0;
  let opened = 0;
  for (let b = 0; b < r.seatCount; b++) if (r.owner[b] !== NONE) opened += r.openUsd[b] / 1e6;
  void prices;
  return Math.max(0, (r.seatCount * SEAT_USD_MICRO) / 1e6 - opened) / sealed;
}

export type Move = { kind: 'pick'; box: number } | { kind: 'yoink'; box: number } | { kind: 'keep'; box: number };

export function botMove(r: Room, seat: number, prices: number[], rand = Math.random): Move {
  if (r.phase === 'last') {
    const mine = giftOf(r, seat);
    const own = mine >= 0 ? valueOf(r, mine, prices) : 0;
    let best = -1;
    let bestV = -1;
    for (let b = 0; b < r.seatCount; b++) {
      if (canYoink(r, seat, b)) continue;
      const v = valueOf(r, b, prices);
      if (v > bestV) [best, bestV] = [b, v];
    }
    return best >= 0 && bestV > own * (1.04 + rand() * 0.25) ? { kind: 'yoink', box: best } : { kind: 'keep', box: mine };
  }
  const avg = sealedAverage(r, prices);
  let bestB = -1;
  let bestScore = -1;
  for (let b = 0; b < r.seatCount; b++) {
    if (canYoink(r, seat, b)) continue;
    let v = valueOf(r, b, prices);
    if (r.steals[b] === LOCK_AFTER - 1) v *= 1.15; // whoever takes it next keeps it
    if (v > bestScore) {
      bestScore = v;
      bestB = b;
    }
  }
  const sealed = [];
  for (let b = 0; b < r.seatCount; b++) if (isSealed(r, b)) sealed.push(b);
  const threshold = avg * (0.85 + rand() * 0.4);
  if (bestB >= 0 && (sealed.length === 0 || bestScore >= threshold)) return { kind: 'yoink', box: bestB };
  return { kind: 'pick', box: sealed[Math.floor(rand() * sealed.length)] };
}

export type Tier = 'dud' | 'common' | 'rare' | 'grail';
export function tierOf(usdMicro: number): Tier {
  const e = SEAT_USD_MICRO;
  if (usdMicro < 0.7 * e) return 'dud';
  if (usdMicro < 1.4 * e) return 'common';
  if (usdMicro < 2.4 * e) return 'rare';
  return 'grail';
}
export const TIER_COLOR: Record<Tier, string> = { dud: '#9aa0a6', common: '#3b82f6', rare: '#a855f7', grail: '#fbbf24' };
export const TIER_LABEL: Record<Tier, string> = { dud: 'Dud', common: 'Solid', rare: 'Sweet', grail: 'Grail' };
