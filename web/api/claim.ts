// Claim sponsor: pays the rent for a player's gift claim on Solana devnet, so a fresh burner
// wallet never needs SOL. The program sends the tokens to the seat's wallet no matter who pays,
// and everything is read from the room as committed to Solana, so callers can't fake a claim.
import { Connection, Keypair, PublicKey, Transaction } from '@solana/web3.js';
import bs58 from 'bs58';
import { roomPda } from '../src/chain/config';
import { ixClaim } from '../src/chain/client';
import { decodeRoom } from '../src/chain/decode';

const RPC = process.env.L1_RPC || 'https://api.devnet.solana.com';
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type' };

function sponsor(): Keypair | null {
  const raw = process.env.SPONSOR_KEY;
  if (!raw) return null;
  try {
    return Keypair.fromSecretKey(raw.trim().startsWith('[') ? Uint8Array.from(JSON.parse(raw)) : bs58.decode(raw.trim()));
  } catch {
    return null;
  }
}

async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const payer = sponsor();
  const conn = new Connection(RPC, 'confirmed');
  if (req.method === 'GET') {
    if (!payer) return json(503, { ok: false, error: 'sponsor not configured' });
    return json(200, { ok: true, sponsor: payer.publicKey.toBase58(), sol: (await conn.getBalance(payer.publicKey)) / 1e9 });
  }
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!payer) return json(503, { error: 'Claims are not sponsored right now' });

  let body: { room?: number; nonce?: number; seat?: number };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'bad json' });
  }
  const { room: id, nonce, seat } = body;
  if (![id, nonce, seat].every((v) => Number.isInteger(v) && (v as number) >= 0) || (id as number) > 15 || (seat as number) > 7) {
    return json(400, { error: 'room, nonce and seat must be small integers' });
  }

  const info = await conn.getAccountInfo(roomPda(id!));
  if (!info) return json(404, { error: 'No such table' });
  const r = decodeRoom(info.data);
  if (r.nonce !== nonce) return json(409, { error: 'This table has moved on to another game' });
  if (r.status !== 'ended' || !r.settled) return json(409, { error: 'The result is not on Solana yet, try again in a few seconds' });
  if (seat! >= r.seatCount) return json(400, { error: 'No such seat' });
  if (r.bots[seat!]) return json(400, { error: 'Bots do not get gifts' });
  const box = r.owner.findIndex((o, b) => b < r.seatCount && o === seat);
  if (box < 0) return json(400, { error: 'No gift for that seat' });
  const wallet = r.seats[seat!];
  const asset = r.asset[box];

  const ix = ixClaim(id!, nonce!, seat!, asset, wallet);
  ix.keys[0] = { pubkey: payer.publicKey, isSigner: true, isWritable: true };
  try {
    const tx = new Transaction().add(ix);
    tx.feePayer = payer.publicKey;
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash();
    tx.recentBlockhash = blockhash;
    tx.sign(payer);
    const sig = await conn.sendRawTransaction(tx.serialize());
    const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, 'confirmed');
    if (res.value.err) throw new Error(JSON.stringify(res.value.err));
    return json(200, { sig, wallet: wallet.toBase58(), asset, units: r.units[box].toString() });
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    // ClaimRecord already exists: this gift was claimed before.
    if (/already in use|0x0\b/.test(msg)) return json(409, { error: 'Already claimed' });
    return json(502, { error: msg.slice(0, 200) });
  }
}

export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
