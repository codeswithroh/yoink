// Byte decoders for the program's accounts (layout from programs/yoink/src/state.rs).
import { PublicKey } from '@solana/web3.js';
import * as R from '../game/rules';
import { ACCOUNT } from './idl';

const EV: R.EventKind[] = ['none', 'join', 'deal', 'open', 'yoink', 'timeout', 'end', 'pick', 'last', 'swap', 'keep'];
const STATUS: R.Status[] = ['lobby', 'drawing', 'live', 'ended'];

class Reader {
  o = 0;
  v: DataView;
  constructor(public b: Uint8Array) {
    this.v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u8 = () => this.b[this.o++];
  bool = () => this.u8() !== 0;
  u16 = () => ((this.o += 2), this.v.getUint16(this.o - 2, true));
  u32 = () => ((this.o += 4), this.v.getUint32(this.o - 4, true));
  i32 = () => ((this.o += 4), this.v.getInt32(this.o - 4, true));
  u64 = () => ((this.o += 8), this.v.getBigUint64(this.o - 8, true));
  i64 = () => ((this.o += 8), this.v.getBigInt64(this.o - 8, true));
  bytes = (n: number) => ((this.o += n), this.b.slice(this.o - n, this.o));
  key = () => new PublicKey(this.bytes(32));
  arr = <T>(n: number, f: () => T) => Array.from({ length: n }, f);
}

const hasDisc = (b: Uint8Array, d: readonly number[]) => d.every((x, i) => b[i] === x);

/** Everything the chain stores about a table, in raw units. */
export interface ChainRoom {
  id: number;
  status: R.Status;
  nonce: number;
  seatCount: number;
  seats: PublicKey[];
  names: string[];
  avatars: number[];
  bots: boolean[];
  lobbyDeadline: number; // ms
  drawRequested: number; // ms
  rngSource: 'vrf' | 'tee';
  commitment: string;
  randomness: Uint8Array;
  order: number[];
  actor: number;
  nextPtr: number;
  turnDeadline: number; // ms
  forbidden: number;
  pendingBox: number;
  pickSlot: bigint;
  openedCount: number;
  startedTs: number;
  endedTs: number;
  owner: number[];
  asset: number[];
  units: bigint[];
  openUsd: number[];
  steals: number[];
  finalUsd: number[];
  winner: number;
  settled: boolean;
  ev: R.Room['ev'];
  lastPrice: bigint[];
  totalYoinks: number;
  gamesPlayed: number;
  crank: PublicKey;
}

export function decodeRoom(data: Uint8Array): ChainRoom {
  if (!hasDisc(data, ACCOUNT.Room)) throw new Error('not a Room account');
  const r = new Reader(data);
  r.o = 8;
  const N = R.MAX_SEATS;
  const id = r.u8();
  r.u8(); // bump
  const status = STATUS[r.u8()] ?? 'lobby';
  const nonce = r.u32();
  const seatCount = r.u8();
  const seats = r.arr(N, r.key);
  const names = r.arr(N, () => new TextDecoder().decode(r.bytes(12)).replace(/\0+$/, ''));
  const avatars = r.arr(N, r.u8);
  const botBits = r.u8();
  const lobbyDeadline = Number(r.i64()) * 1000;
  const drawRequested = Number(r.i64()) * 1000;
  const rngSource = r.u8() === 1 ? 'tee' : 'vrf';
  const commitment = R.toHex(r.bytes(32));
  const randomness = r.bytes(32);
  const order = r.arr(N, r.u8);
  const actor = r.u8();
  const nextPtr = r.u8();
  const turnDeadline = Number(r.i64()) * 1000;
  const forbidden = r.u8();
  const pendingBox = r.u8();
  const pickSlot = r.u64();
  const openedCount = r.u8();
  const startedTs = Number(r.i64()) * 1000;
  const endedTs = Number(r.i64()) * 1000;
  const owner = r.arr(N, r.u8);
  const asset = r.arr(N, r.u8);
  const units = r.arr(N, r.u64);
  const openUsd = r.arr(N, () => Number(r.u64()));
  const steals = r.arr(N, r.u8);
  const finalUsd = r.arr(N, () => Number(r.u64()));
  const winner = r.u8();
  const settled = r.bool();
  const ev = { seq: r.u32(), kind: EV[r.u8()] ?? 'none', actor: r.u8(), box: r.u8(), victim: r.u8() };
  const lastPrice = r.arr(8, r.u64);
  const totalYoinks = r.u16();
  const gamesPlayed = r.u32();
  const crank = r.key();
  return {
    id, status, nonce, seatCount, seats, names, avatars,
    bots: Array.from({ length: N }, (_, i) => ((botBits >> i) & 1) === 1),
    lobbyDeadline, drawRequested, rngSource, commitment, randomness, order, actor, nextPtr, turnDeadline,
    forbidden, pendingBox, pickSlot, openedCount, startedTs, endedTs, owner, asset, units, openUsd, steals,
    finalUsd, winner, settled, ev, lastPrice, totalYoinks, gamesPlayed, crank,
  };
}

/** The view the 3D table and HUD already understand. */
export function toGameRoom(c: ChainRoom): R.Room {
  const n = c.seatCount;
  return {
    status: c.status,
    nonce: c.nonce,
    seatCount: n,
    names: c.names.slice(0, n),
    avatars: c.avatars.slice(0, n),
    bots: c.bots.slice(0, n),
    order: c.order,
    actor: c.actor,
    nextPtr: c.nextPtr,
    turnDeadline: c.turnDeadline,
    forbidden: c.forbidden,
    pendingBox: c.pendingBox,
    openedCount: c.openedCount,
    owner: c.owner,
    asset: c.asset,
    units: c.units.map((u) => Number(u) / 1e8),
    openUsd: c.openUsd,
    steals: c.steals,
    finalUsd: c.finalUsd,
    winner: c.winner,
    totalYoinks: c.totalYoinks,
    commitment: c.commitment,
    // All-zero until the game ends and the program publishes it.
    randomness: c.status === 'ended' && c.randomness.some((x) => x !== 0) ? c.randomness : null,
    ev: c.ev,
    // Every box open on a live table = Last Call (actor NONE while the bell is due).
    phase: c.status === 'live' && n > 0 && c.openedCount >= n ? 'last' : 'open',
  };
}

/** Price in USD per whole token from a MagicBlock oracle feed (Pyth Lazer layout), or 0. */
export function decodePrice(data: Uint8Array | null | undefined, expo: number): number {
  if (!data || data.length < 8 + 32 + 1 + 32 + 8) return 0;
  const r = new Reader(data);
  r.o = 8 + 32; // discriminator + write_authority
  const level = r.u8();
  if (level === 0) r.u8(); // Partial { num_signatures }
  r.o += 32; // feed_id
  const price = r.i64();
  r.o += 8 + 4; // conf, exponent
  const publishTime = Number(r.i64());
  // Same 10-minute freshness rule as the program (oracle.rs MAX_PRICE_AGE_SECS).
  if (Math.abs(Date.now() / 1000 - publishTime) > 600) return 0;
  return price > 0n ? Number(price) * 10 ** expo : 0;
}
