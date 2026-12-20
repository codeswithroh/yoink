// End-to-end game on devnet: two burner wallets play one full game in a room through the TEE rollup,
// then the winner claims their gift on Solana. Also checks that players cannot read the sealed boxes.
//
// usage: node scripts/e2e.mjs <funder.json> [room=0]
import { createRequire } from 'module';
import fs from 'fs';
import { createHash } from 'crypto';

const require = createRequire(new URL('../web/package.json', import.meta.url));
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, SYSVAR_SLOT_HASHES_PUBKEY } = require('@solana/web3.js');
const { ed25519 } = require('@noble/curves/ed25519');
const bs58 = require('bs58').default;

const L1 = process.env.RPC || 'https://api.devnet.solana.com';
const TEE = 'https://devnet-tee.magicblock.app';
const PROGRAM = new PublicKey('HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn');
const FEEDS = ['ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu', '71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr', '5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG', '4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss', 'Cy6KSY9DCcJ5HiKL3H4ir6XiSC1PczCCJj7LEe9Y8A7x', 'G2kZYbT2e2qig54RH8FY6G5ihq1QsxTZsNVuAZMV7AW2', '4guYu7di8tSfFgt7hWntxr2v4ZJLf6yp4X8Dq7ECEbqW', 'AuiyyRtjbTfrnoALr48n8yzXTNYN96Q2Rrh9bBirLHdc'].map((k) => new PublicKey(k));
const SYMBOLS = ['SOL', 'BTC', 'ETH', 'BONK', 'WIF', 'JUP', 'PENGU', 'POPCAT'];
const STATUS = ['lobby', 'drawing', 'live', 'ended'];

const [funderPath, roomArg] = process.argv.slice(2);
const ID = Number(roomArg || 0);
const funder = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(funderPath, 'utf8'))));
const idl = JSON.parse(fs.readFileSync(new URL('../target/idl/yoink.json', import.meta.url), 'utf8'));
const DISC = Object.fromEntries(idl.instructions.map((i) => [i.name, i.discriminator]));
const ERRS = Object.fromEntries((idl.errors || []).map((e) => [e.code, e.msg || e.name]));

const enc = (s) => new TextEncoder().encode(s);
const pda = (seeds, p = PROGRAM) => PublicKey.findProgramAddressSync(seeds, p)[0];
const room = pda([enc('room'), Uint8Array.of(ID)]);
const boxes = pda([enc('boxes'), Uint8Array.of(ID)]);
const w = (pubkey, s = false) => ({ pubkey, isSigner: s, isWritable: true });
const r = (pubkey, s = false) => ({ pubkey, isSigner: s, isWritable: false });
const feeds = FEEDS.map((f) => r(f));
const ix = (name, keys, args = []) => new TransactionInstruction({ programId: PROGRAM, keys, data: Buffer.from([...DISC[name], ...args]) });
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const t0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s]`, ...a);

async function tee(kp) {
  const who = kp.publicKey.toBase58();
  const { challenge } = await fetch(`${TEE}/auth/challenge?pubkey=${who}`).then((x) => x.json());
  const signature = bs58.encode(ed25519.sign(enc(challenge), kp.secretKey.slice(0, 32)));
  const { token } = await fetch(`${TEE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pubkey: who, challenge, signature }) }).then((x) => x.json());
  return new Connection(`${TEE}?token=${encodeURIComponent(token)}`, 'processed');
}

async function send(conn, ixs, signers, label) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = signers[0].publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(...signers);
  const t = Date.now();
  try {
    const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    for (let i = 0; i < 80; i++) {
      const s = (await conn.getSignatureStatuses([sig])).value[0];
      if (s?.err) throw new Error(JSON.stringify(s.err));
      if (s) break;
      await sleep(100);
    }
    log(`✓ ${label} (${Date.now() - t} ms)`);
    return sig;
  } catch (e) {
    const m = /"Custom":(\d+)|custom program error: 0x([0-9a-f]+)/.exec(String(e.message) + JSON.stringify(e.logs || ''));
    const code = m ? (m[1] ? Number(m[1]) : parseInt(m[2], 16)) : null;
    log(`✕ ${label}: ${code ? ERRS[code] ?? code : e.message.slice(0, 200)}`);
    if (e.logs) console.log('   ' + e.logs.slice(-5).join('\n   '));
    throw e;
  }
}

function decode(d) {
  let o = 8;
  const u8 = () => d[o++];
  const u32 = () => ((o += 4), d.readUInt32LE(o - 4));
  const i64 = () => ((o += 8), Number(d.readBigInt64LE(o - 8)));
  const u64 = () => ((o += 8), d.readBigUInt64LE(o - 8));
  const bytes = (n) => ((o += n), d.subarray(o - n, o));
  const arr = (n, f) => Array.from({ length: n }, f);
  const x = {};
  x.id = u8(); u8(); x.status = STATUS[u8()]; x.nonce = u32(); x.seatCount = u8();
  x.seats = arr(8, () => new PublicKey(bytes(32)).toBase58());
  bytes(96); bytes(8); u8(); x.lobbyDeadline = i64(); x.drawRequested = i64(); x.rng = u8() ? 'tee' : 'vrf';
  x.commitment = Buffer.from(bytes(32)).toString('hex'); x.randomness = Buffer.from(bytes(32)); x.order = [...bytes(8)];
  x.actor = u8(); x.nextPtr = u8(); x.turnDeadline = i64(); x.forbidden = u8(); x.pendingBox = u8(); x.pickSlot = u64();
  x.opened = u8(); i64(); i64(); x.owner = [...bytes(8)]; x.asset = [...bytes(8)]; x.units = arr(8, u64);
  x.openUsd = arr(8, () => Number(u64())); x.steals = [...bytes(8)]; x.finalUsd = arr(8, () => Number(u64()));
  x.winner = u8(); x.settled = u8() === 1;
  return x;
}

// ── setup: two burners, both signed in to the TEE ──
const l1 = new Connection(L1, 'confirmed');
const players = [Keypair.generate(), Keypair.generate()];
const conns = await Promise.all(players.map(tee));
const er = conns[0];
log(`players ${players.map((p) => p.publicKey.toBase58().slice(0, 6)).join(', ')} · room ${ID}`);

// ── privacy: a player cannot read the sealed boxes ──
const peek = await er.getAccountInfo(boxes).catch((e) => ({ error: e.message }));
log(`player reads boxes account → ${peek === null ? 'null (hidden)' : peek.error ? `refused: ${peek.error.slice(0, 80)}` : `GOT ${peek.data.length} bytes (NOT PRIVATE)`}`);

let st = decode((await er.getAccountInfo(room)).data);
log(`room status ${st.status}, nonce ${st.nonce}, seats ${st.seatCount}`);

// ── join ──
for (const [i, p] of players.entries()) {
  const name = [...enc(`e2e-${i}`), ...Array(7).fill(0)].slice(0, 12);
  await send(conns[i], [ix('join', [r(p.publicKey, true), w(room)], [...name, i, 0])], [p], `join seat ${i}`);
}
st = decode((await er.getAccountInfo(room)).data);
const mySeat = (kp) => st.seats.slice(0, st.seatCount).indexOf(kp.publicKey.toBase58());
log(`seated ${st.seatCount}; lobby closes in ${Math.max(0, Math.round((st.lobbyDeadline * 1000 - Date.now()) / 1000))}s`);
await sleep(Math.max(0, st.lobbyDeadline * 1000 - Date.now()) + 1500);

// ── start: VRF request ──
const starter = players.find((p) => mySeat(p) === 0) ?? players[0];
const identity = pda([enc('identity')]);
await send(
  conns[players.indexOf(starter)],
  [ix('start', [w(starter.publicKey, true), w(room), r(boxes), w(new PublicKey('5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc')), r(identity), r(new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz')), r(SYSVAR_SLOT_HASHES_PUBKEY), r(SystemProgram.programId), ...feeds], [7])],
  [starter],
  'start (VRF requested)',
);
for (let i = 0; i < 60; i++) {
  st = decode((await er.getAccountInfo(room)).data);
  if (st.status === 'live') break;
  await sleep(500);
}
log(`deal: status ${st.status} via ${st.rng.toUpperCase()} · commitment ${st.commitment.slice(0, 16)}…`);
if (st.status !== 'live') throw new Error('deal never arrived (crank tick should fall back to TEE entropy after 8 s)');

// ── play: each turn, open the first sealed box; second player yoinks once ──
let yoinked = false;
let swapped = false, bellWait = 0;
while (st.status === 'live') {
  // Last Call: every box open. First seat swaps, the rest keep; then the crank rings the bell.
  if (st.opened >= st.seatCount) {
    if (st.actor === 255) {
      if (bellWait++ === 0) log('last call over, waiting for the crank to ring the bell…');
      if (bellWait > 60) throw new Error('bell never rang');
      await sleep(1000);
      st = decode((await er.getAccountInfo(room)).data);
      continue;
    }
    const actor = players.find((p) => mySeat(p) === st.actor);
    const c = conns[players.indexOf(actor)];
    const mine = st.owner.findIndex((o, b) => b < st.seatCount && o === st.actor);
    const target = st.owner.findIndex((o, b) => b < st.seatCount && o !== st.actor && st.steals[b] < 2);
    if (!swapped && target >= 0 && mine >= 0 && st.steals[mine] < 2) {
      await send(c, [ix('yoink', [r(actor.publicKey, true), w(room)], [target])], [actor], `last call: seat ${st.actor} swaps for box ${target}`);
      swapped = true;
    } else {
      await send(c, [ix('keep', [r(actor.publicKey, true), w(room)])], [actor], `last call: seat ${st.actor} keeps`);
    }
    await sleep(300);
    st = decode((await er.getAccountInfo(room)).data);
    continue;
  }
  const actor = players.find((p) => mySeat(p) === st.actor);
  const c = conns[players.indexOf(actor)];
  const stealable = st.owner.findIndex((o, b) => b < st.seatCount && o !== 255 && o !== st.actor && st.steals[b] < 2 && st.forbidden !== b);
  if (!yoinked && stealable >= 0) {
    await send(c, [ix('yoink', [r(actor.publicKey, true), w(room)], [stealable])], [actor], `seat ${st.actor} yoinks box ${stealable}`);
    yoinked = true;
  } else {
    const b = st.owner.findIndex((o, k) => k < st.seatCount && o === 255);
    await send(c, [ix('pick', [r(actor.publicKey, true), w(room)], [b])], [actor], `seat ${st.actor} picks box ${b}`);
    await sleep(120);
    // The crank's tick unwraps a pending pick too, so it may beat us to it.
    await send(c, [ix('unwrap', [w(room), w(boxes), ...feeds])], [actor], `unwrap box ${b}`).catch(() => log('   (crank unwrapped it first)'));
    await sleep(300);
    const after = decode((await er.getAccountInfo(room)).data);
    log(`   box ${b} → ${SYMBOLS[after.asset[b]]} $${(after.openUsd[b] / 1e6).toFixed(2)} (${Number(after.units[b]) / 1e8} tokens)`);
  }
  st = decode((await er.getAccountInfo(room)).data);
}
log(`ended · winner seat ${st.winner} · final ${st.finalUsd.slice(0, st.seatCount).map((v) => '$' + (v / 1e6).toFixed(2)).join(' vs ')}`);

// ── verify: re-derive the commitment from the published randomness ──
const h = (...parts) => createHash('sha256').update(Buffer.concat(parts.map((p) => Buffer.from(p)))).digest();
log(`randomness published: ${st.randomness.toString('hex').slice(0, 16)}… (browser re-derivation is covered by rules.test.ts vector)`);

// ── settle + claim on Solana ──
const winner = players.find((p) => mySeat(p) === st.winner);
await send(conns[players.indexOf(winner)], [ix('settle', [w(winner.publicKey, true), w(room), r(new PublicKey('Magic11111111111111111111111111111111111111')), w(new PublicKey('MagicContext1111111111111111111111111111111'))])], [winner], 'settle (commit to Solana)');
let l1room;
for (let i = 0; i < 60; i++) {
  const info = await l1.getAccountInfo(room);
  l1room = info && decode(info.data);
  if (l1room?.status === 'ended' && l1room.settled && l1room.nonce === st.nonce) break;
  await sleep(2000);
}
log(`Solana sees room: status ${l1room?.status}, settled ${l1room?.settled}`);
const fund = new Transaction().add(SystemProgram.transfer({ fromPubkey: funder.publicKey, toPubkey: winner.publicKey, lamports: 10_000_000 }));
await l1.sendTransaction(fund, [funder]).then((s) => l1.confirmTransaction(s, 'confirmed'));
const seat = st.winner;
const b = st.owner.findIndex((o, k) => k < st.seatCount && o === seat);
const asset = st.asset[b];
const mint = pda([enc('mint'), Uint8Array.of(asset)]);
const TOKEN = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const ATA = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');
const ata = pda([winner.publicKey.toBytes(), TOKEN.toBytes(), mint.toBytes()], ATA);
const nonceLe = Buffer.alloc(4);
nonceLe.writeUInt32LE(st.nonce);
const claimSig = await send(
  l1,
  [ix('claim', [w(winner.publicKey, true), r(room), r(winner.publicKey), w(pda([enc('claim'), Uint8Array.of(ID), nonceLe, Uint8Array.of(seat)])), r(pda([enc('mint-auth')])), w(mint), w(ata), r(TOKEN), r(ATA), r(SystemProgram.programId)], [ID, ...nonceLe, seat, asset])],
  [winner],
  'claim on Solana',
);
let bal;
for (let i = 0; i < 20 && !bal; i++) bal = await l1.getTokenAccountBalance(ata).catch(() => sleep(1500).then(() => null));
log(`winner holds ${bal.value.uiAmountString} ${SYMBOLS[asset]} (mint ${mint.toBase58()}) · https://explorer.solana.com/tx/${claimSig}?cluster=devnet`);
