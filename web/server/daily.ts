// Daily Deal board. Every score is posted to Solana devnet as a Memo signed by the sponsor wallet,
// and the board is read straight back from the sponsor's transaction history, so it lives on chain
// and anyone can audit it in an explorer.
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from '@solana/web3.js';
import bs58 from 'bs58';

const RPC = process.env.L1_RPC || 'https://api.devnet.solana.com';
const MEMO = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const TAG = 'yoink.daily|v1';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS, ...extra } });

function sponsor(): Keypair | null {
  const raw = process.env.SPONSOR_KEY;
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(raw.trim().startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw.trim()));
  } catch {
    return null;
  }
}

export type Entry = { name: string; cents: number; yoinks: number; won: boolean; sig: string; t: number };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const clean = (s: string) => s.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 14) || 'Guest';

let cache: { at: number; rows: Entry[]; day: string } | null = null;

async function board(conn: Connection, who: PublicKey, day: string): Promise<Entry[]> {
  if (cache && cache.day === day && Date.now() - cache.at < 8000) return cache.rows;
  const sigs = await conn.getSignaturesForAddress(who, { limit: 1000 });
  const best = new Map<string, Entry>();
  for (const s of sigs) {
    if (!s.memo || s.err) continue;
    const i = s.memo.indexOf(TAG);
    if (i < 0) continue;
    const [, , d, name, cents, yoinks, won] = s.memo.slice(i).split('|');
    if (d !== day) continue;
    const e = { name, cents: Number(cents) || 0, yoinks: Number(yoinks) || 0, won: won === '1', sig: s.signature, t: (s.blockTime ?? 0) * 1000 };
    const prev = best.get(name.toLowerCase());
    if (!prev || prev.t > e.t) best.set(name.toLowerCase(), e); // first official run per name counts
  }
  const rows = [...best.values()].sort((a, b) => b.cents - a.cents || a.t - b.t);
  cache = { at: Date.now(), rows, day };
  return rows;
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const payer = sponsor();
  if (!payer) return json(503, { error: 'board not configured' });
  const conn = new Connection(RPC, 'confirmed');
  const url = new URL(req.url);

  if (req.method === 'GET') {
    const day = url.searchParams.get('day') || '';
    if (!DAY.test(day)) return json(400, { error: 'day=YYYY-MM-DD' });
    const rows = await board(conn, payer.publicKey, day);
    return json(200, { day, rows: rows.slice(0, 50), total: rows.length, wallet: payer.publicKey.toBase58() }, { 'cache-control': 's-maxage=5' });
  }
  if (req.method !== 'POST') return json(405, { error: 'GET or POST' });

  const body = (await req.json().catch(() => ({}))) as { day?: string; name?: string; usd?: number; yoinks?: number; won?: boolean };
  const today = new Date().toISOString().slice(0, 10);
  const day = String(body.day || '');
  // Accept today, and yesterday for runs that straddle midnight UTC.
  const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  if (day !== today && day !== yesterday) return json(400, { error: 'Only today’s deal' });
  const name = clean(String(body.name || ''));
  const cents = Math.round(Number(body.usd) * 100);
  if (!(cents >= 0 && cents <= 50_000)) return json(400, { error: 'bad score' });
  const yoinks = Math.max(0, Math.min(50, Number(body.yoinks) | 0));

  const rows = await board(conn, payer.publicKey, day);
  if (rows.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
    return json(200, { ok: true, dup: true, rank: rank(rows, name), total: rows.length, rows: rows.slice(0, 10) });
  }
  const memo = `${TAG}|${day}|${name}|${cents}|${yoinks}|${body.won ? 1 : 0}`;
  const tx = new Transaction().add(new TransactionInstruction({ programId: MEMO, keys: [{ pubkey: payer.publicKey, isSigner: true, isWritable: false }], data: Buffer.from(memo) }));
  tx.feePayer = payer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(payer);
  const sig = await conn.sendRawTransaction(tx.serialize());
  const e: Entry = { name, cents, yoinks, won: !!body.won, sig, t: Date.now() };
  const next = [...rows, e].sort((a, b) => b.cents - a.cents || a.t - b.t);
  cache = { at: Date.now(), rows: next, day };
  return json(200, { ok: true, sig, rank: rank(next, name), total: next.length, rows: next.slice(0, 10) });
}

const rank = (rows: Entry[], name: string) => 1 + rows.findIndex((r) => r.name.toLowerCase() === name.toLowerCase());

const safe = (req: Request) => handle(req).catch((e) => json(500, { error: String(e?.message ?? e) }));
export const GET = safe;
export const POST = safe;
export const OPTIONS = safe;
