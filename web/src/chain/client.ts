// Transactions and reads against the YOINK program: play happens on the Private Ephemeral
// Rollup (TEE), claims happen on Solana devnet.
import { Buffer } from 'buffer';
// web3.js 1.x expects a global Buffer in the browser.
(globalThis as { Buffer?: typeof Buffer }).Buffer ??= Buffer;
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction, type AccountMeta } from '@solana/web3.js';
import * as C from './config';
import { IX } from './idl';
import { decodePrice, decodeRoom, type ChainRoom } from './decode';
import { teeToken } from './wallet';
// YoinkError messages, code 6000 + index (generated from the IDL).
import PROGRAM_ERRORS from './errors.json';

const w = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: false });
const feeds = () => C.FEEDS.map((f) => r(f.feed));

function ix(name: keyof typeof IX, keys: AccountMeta[], args: number[] = []) {
  return new TransactionInstruction({ programId: C.PROGRAM_ID, keys, data: Buffer.from([...IX[name], ...args]) });
}

const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const nameBytes = (s: string) => {
  const b = new TextEncoder().encode(s.trim()).slice(0, 12);
  return [...b, ...Array(12 - b.length).fill(0)];
};

// ───────── instruction builders ─────────

export const ixJoin = (id: number, player: PublicKey, name: string, avatar: number, bot: boolean) =>
  ix('join', [r(player, true), w(C.roomPda(id))], [...nameBytes(name), avatar & 255, bot ? 1 : 0]);

export const ixLeave = (id: number, player: PublicKey) => ix('leave', [r(player, true), w(C.roomPda(id))]);

export const ixStart = (id: number, payer: PublicKey, seed: number) =>
  ix(
    'start',
    [
      w(payer, true),
      w(C.roomPda(id)),
      r(C.boxesPda(id)),
      w(C.VRF_EPHEMERAL_QUEUE),
      r(C.programIdentity()),
      r(C.VRF_PROGRAM),
      r(C.SLOT_HASHES),
      r(C.SYSTEM),
      ...feeds(),
    ],
    [seed & 255],
  );

export const ixPick = (id: number, player: PublicKey, b: number) => ix('pick', [r(player, true), w(C.roomPda(id))], [b]);
export const ixYoink = (id: number, player: PublicKey, b: number) => ix('yoink', [r(player, true), w(C.roomPda(id))], [b]);
/** Last Call: keep your gift and pass. */
export const ixKeep = (id: number, player: PublicKey) => ix('keep', [r(player, true), w(C.roomPda(id))]);
/** Permissionless: anyone can unwrap a picked box once a slot has passed. */
export const ixUnwrap = (id: number) => ix('unwrap', [w(C.roomPda(id)), w(C.boxesPda(id)), ...feeds()]);
/** Permissionless: the Hydra crank calls this; clients call it too as a backup. */
export const ixTick = (id: number) => ix('tick', [w(C.roomPda(id)), w(C.boxesPda(id)), ...feeds()]);
export const ixSettle = (id: number, payer: PublicKey) =>
  ix('settle', [w(payer, true), w(C.roomPda(id)), r(C.MAGIC_PROGRAM), w(C.MAGIC_CONTEXT)]);

export function ixClaim(id: number, nonce: number, seat: number, asset: number, wallet: PublicKey) {
  const mint = C.mintPda(asset);
  return ix(
    'claim',
    [
      w(wallet, true),
      r(C.roomPda(id)),
      r(wallet),
      w(C.claimPda(id, nonce, seat)),
      r(C.mintAuthPda()),
      w(mint),
      w(C.ataOf(wallet, mint)),
      r(C.TOKEN_PROGRAM),
      r(C.ATA_PROGRAM),
      r(C.SYSTEM),
    ],
    [id, ...u32(nonce), seat, asset],
  );
}

// ───────── connections ─────────

export class Chain {
  readonly l1 = new Connection(C.L1_URL, 'confirmed');
  er: Connection | null = null;
  constructor(readonly me: Keypair) {}

  /** Authenticate with the TEE and open the rollup connection. */
  async connect(): Promise<Connection> {
    if (this.er) return this.er;
    const token = await teeToken(this.me);
    const http = `${C.TEE_URL}?token=${encodeURIComponent(token)}`;
    this.er = new Connection(http, { commitment: 'processed', wsEndpoint: http.replace(/^http/, 'ws') });
    return this.er;
  }

  /** Sign and send on the rollup. Resolves once the rollup has processed it. */
  async sendEr(ixs: TransactionInstruction[], signers: Keypair[] = [this.me]): Promise<string> {
    const er = await this.connect();
    const tx = new Transaction().add(...ixs);
    tx.feePayer = signers[0].publicKey;
    tx.recentBlockhash = (await er.getLatestBlockhash()).blockhash;
    tx.sign(...signers);
    const sig = await er.sendRawTransaction(tx.serialize(), { skipPreflight: true });
    await waitFor(er, sig);
    return sig;
  }

  async sendL1(ixs: TransactionInstruction[], signers: Keypair[] = [this.me]): Promise<string> {
    const tx = new Transaction().add(...ixs);
    tx.feePayer = signers[0].publicKey;
    const { blockhash, lastValidBlockHeight } = await this.l1.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    tx.sign(...signers);
    const sig = await this.l1.sendRawTransaction(tx.serialize());
    const res = await this.l1.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
    if (res.value.err) throw new TxError(sig, res.value.err);
    return sig;
  }

  async room(id: number): Promise<ChainRoom | null> {
    const er = await this.connect();
    const info = await er.getAccountInfo(C.roomPda(id));
    return info ? decodeRoom(info.data) : null;
  }

  /** Every listed room as the rollup sees it (null = not created or not delegated yet). */
  async rooms(): Promise<(ChainRoom | null)[]> {
    const er = await this.connect();
    const keys = Array.from({ length: C.LISTED_ROOMS }, (_, i) => C.roomPda(i));
    const infos = await er.getMultipleAccountsInfo(keys);
    return infos.map((i) => {
      try {
        return i ? decodeRoom(i.data) : null;
      } catch {
        return null;
      }
    });
  }

  /** Live room updates from the rollup websocket. Returns an unsubscribe function. */
  async watch(id: number, cb: (room: ChainRoom) => void): Promise<() => void> {
    const er = await this.connect();
    const sub = er.onAccountChange(C.roomPda(id), (info) => cb(decodeRoom(info.data)), { commitment: 'processed' });
    return () => void er.removeAccountChangeListener(sub);
  }

  /** Oracle prices in USD (0 where a feed could not be read). Tries the rollup, then devnet. */
  async prices(): Promise<number[]> {
    const keys = C.FEEDS.map((f) => f.feed);
    const read = async (c: Connection) => (await c.getMultipleAccountsInfo(keys)).map((a, i) => decodePrice(a?.data, C.FEEDS[i].expo));
    const er = await this.connect().catch(() => null);
    let p = er ? await read(er).catch(() => C.FEEDS.map(() => 0)) : C.FEEDS.map(() => 0);
    if (p.some((x) => x === 0)) {
      const l1 = await read(this.l1).catch(() => C.FEEDS.map(() => 0));
      p = p.map((x, i) => x || l1[i]);
    }
    return p;
  }

  async balance(): Promise<number> {
    return (await this.l1.getBalance(this.me.publicKey)) / 1e9;
  }
}

export class TxError extends Error {
  constructor(readonly sig: string, readonly err: unknown) {
    super(`transaction failed: ${JSON.stringify(err)}`);
  }
}

/** Poll for a signature: the rollup processes in ~50 ms, so polling beats a websocket round trip. */
async function waitFor(c: Connection, sig: string, timeoutMs = 8000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const { value } = await c.getSignatureStatuses([sig]);
    const s = value[0];
    if (s?.err) throw new TxError(sig, s.err);
    if (s) return;
    await new Promise((res) => setTimeout(res, 120));
  }
  throw new Error(`rollup did not process ${sig.slice(0, 8)}… in ${timeoutMs / 1000}s`);
}

/** Pull the program's error name out of a failed transaction, for a readable toast. */
export function errorText(e: unknown): string {
  const m = /custom program error: 0x([0-9a-f]+)|"Custom":(\d+)/i.exec(String((e as Error)?.message ?? e));
  if (!m) return String((e as Error)?.message ?? e).slice(0, 120);
  const code = m[1] ? parseInt(m[1], 16) : Number(m[2]);
  return PROGRAM_ERRORS[code - 6000] ?? `error ${code}`;
}

