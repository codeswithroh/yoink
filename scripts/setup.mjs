// One-time devnet setup for YOINK. Safe to re-run: every step checks before it acts.
//   Solana:  8 gift mints, rooms 0..N-1 with their box accounts, delegation of both to the TEE validator.
//   Rollup:  permissions (room public, boxes private with zero members) and a Hydra crank per room.
//
// usage: node scripts/setup.mjs <payer.json> [rooms=4]
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire(new URL('../web/package.json', import.meta.url));
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction } = require('@solana/web3.js');
const { ed25519 } = require('@noble/curves/ed25519');
const bs58 = require('bs58').default;

const L1 = process.env.RPC || 'https://api.devnet.solana.com';
const TEE = process.env.TEE || 'https://devnet-tee.magicblock.app';
const PROGRAM = new PublicKey('HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn');
const DELEGATION = new PublicKey('DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh');
const TEE_VALIDATOR = new PublicKey('MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo');
const PERMISSION = new PublicKey('ACLseoPoyC3cBqoUtkbjZ4aDrkurZW86v19pXz2XQnp1');
const MAGIC = new PublicKey('Magic11111111111111111111111111111111111111');
const VAULT = new PublicKey('MagicVau1t999999999999999999999999999999999');
const HYDRA_EPHEMERAL = new PublicKey('eHyd5BU8QffvHi4GnXwxrK4WpS7pM2x9UGKHBWii7mf');
const TOKEN = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const SYSTEM = SystemProgram.programId;
/** Rollup slots are ~50 ms, so 20 slots ≈ 1 s between ticks. */
const CRANK_INTERVAL_SLOTS = 20n;
const CRANK_ITERATIONS = 2_000_000n;

const [payerPath, roomsArg] = process.argv.slice(2);
const ROOMS = Number(roomsArg || 4);
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(payerPath, 'utf8'))));
const idl = JSON.parse(fs.readFileSync(new URL('../target/idl/yoink.json', import.meta.url), 'utf8'));
const DISC = Object.fromEntries(idl.instructions.map((i) => [i.name, i.discriminator]));

const enc = (s) => new TextEncoder().encode(s);
const pda = (seeds, program = PROGRAM) => PublicKey.findProgramAddressSync(seeds, program)[0];
const roomPda = (id) => pda([enc('room'), Uint8Array.of(id)]);
const boxesPda = (id) => pda([enc('boxes'), Uint8Array.of(id)]);
const w = (pubkey, isSigner = false) => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey, isSigner = false) => ({ pubkey, isSigner, isWritable: false });
const ix = (name, keys, args = []) => new TransactionInstruction({ programId: PROGRAM, keys, data: Buffer.from([...DISC[name], ...args]) });
const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return [...b];
};

async function send(conn, ixs, label, signers = [payer]) {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = payer.publicKey;
  tx.recentBlockhash = (await conn.getLatestBlockhash()).blockhash;
  tx.sign(...signers);
  try {
    const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    const { value } = await conn.confirmTransaction(sig, 'confirmed');
    if (value.err) throw new Error(JSON.stringify(value.err));
    console.log(`  ✓ ${label}  ${sig}`);
    return sig;
  } catch (e) {
    console.log(`  ✕ ${label}: ${e.message?.slice(0, 300)}`);
    if (e.logs) console.log('    ' + e.logs.slice(-6).join('\n    '));
    throw e;
  }
}

async function teeConnection() {
  const who = payer.publicKey.toBase58();
  const { challenge } = await fetch(`${TEE}/auth/challenge?pubkey=${who}`).then((x) => x.json());
  const signature = bs58.encode(ed25519.sign(enc(challenge), payer.secretKey.slice(0, 32)));
  const res = await fetch(`${TEE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pubkey: who, challenge, signature }) });
  const { token, error } = await res.json();
  if (!token) throw new Error(`TEE login failed: ${error}`);
  return new Connection(`${TEE}?token=${encodeURIComponent(token)}`, 'confirmed');
}

const l1 = new Connection(L1, 'confirmed');
console.log(`payer ${payer.publicKey.toBase58()} · ${(await l1.getBalance(payer.publicKey)) / 1e9} SOL`);

// ── Solana: mints ──
console.log('mints');
const mintAuth = pda([enc('mint-auth')]);
for (let a = 0; a < 8; a++) {
  const mint = pda([enc('mint'), Uint8Array.of(a)]);
  if (await l1.getAccountInfo(mint)) continue;
  await send(l1, [ix('init_mint', [w(payer.publicKey, true), r(mintAuth), w(mint), r(TOKEN), r(SYSTEM)], [a])], `mint ${a}`);
}

// ── Solana: rooms + delegation ──
for (let id = 0; id < ROOMS; id++) {
  console.log(`room ${id}`);
  const room = roomPda(id);
  const boxes = boxesPda(id);
  if (!(await l1.getAccountInfo(room))) {
    await send(l1, [ix('init_room', [w(room), w(boxes), w(payer.publicKey, true), r(SYSTEM)], [id])], 'init_room');
  }
  for (const [tag, acct] of [[0, room], [1, boxes]]) {
    const info = await l1.getAccountInfo(acct);
    if (info.owner.equals(DELEGATION)) continue;
    await send(
      l1,
      [
        ix(
          'delegate_pda',
          [
            w(pda([enc('buffer'), acct.toBytes()])),
            w(pda([enc('delegation'), acct.toBytes()], DELEGATION)),
            w(pda([enc('delegation-metadata'), acct.toBytes()], DELEGATION)),
            w(acct),
            r(payer.publicKey, true),
            r(TEE_VALIDATOR),
            r(PROGRAM),
            r(DELEGATION),
            r(SYSTEM),
          ],
          [tag, id],
        ),
      ],
      `delegate ${tag ? 'boxes' : 'room'}`,
    );
  }
}

// ── Rollup: permissions + cranks ──
console.log('waiting for the TEE to pick up delegated accounts…');
await new Promise((res) => setTimeout(res, 4000));
const er = await teeConnection();
for (let id = 0; id < ROOMS; id++) {
  console.log(`rollup room ${id}`);
  const room = roomPda(id);
  const boxes = boxesPda(id);
  for (const [tag, acct] of [[0, room], [1, boxes]]) {
    const perm = pda([enc('permission:'), acct.toBytes()], PERMISSION);
    if (await er.getAccountInfo(perm)) continue;
    await send(er, [ix('init_permission', [w(acct), w(perm), w(payer.publicKey, true), r(PERMISSION), w(VAULT), r(MAGIC)], [tag, id])], `permission ${tag ? 'boxes (private)' : 'room (public)'}`);
  }
  const roomInfo = await er.getAccountInfo(room);
  // Room.crank is the last 32 bytes of the account.
  const crankNow = new PublicKey(roomInfo.data.subarray(roomInfo.data.length - 32));
  if (!crankNow.equals(PublicKey.default) && (await er.getAccountInfo(crankNow))) {
    console.log(`  crank already armed ${crankNow.toBase58()}`);
    continue;
  }
  const seed = Keypair.generate().publicKey.toBytes();
  const crank = pda([enc('crank'), room.toBytes(), seed], HYDRA_EPHEMERAL);
  await send(
    er,
    [ix('arm_crank', [r(payer.publicKey, true), w(room), r(boxes), w(crank), w(VAULT), r(MAGIC), r(HYDRA_EPHEMERAL)], [...seed, ...u64(CRANK_INTERVAL_SLOTS), ...u64(CRANK_ITERATIONS)])],
    `crank ${crank.toBase58()}`,
  );
}
console.log('done');
