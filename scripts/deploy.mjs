// Upload and deploy target/deploy/yoink.so through the upgradeable loader with plain RPC calls.
// Needed because Solana CLI 2.2 can't parse SBPF v3 ELFs, and devnet now only accepts v3.
//
// Upgrades in place when the program already exists (buffer rent is refunded to the payer).
// usage: node scripts/deploy.mjs <payer.json> <program-keypair.json> <buffer-keypair.json> <program.so>
import { createRequire } from 'module';
import fs from 'fs';

const require = createRequire(new URL('../web/package.json', import.meta.url));
const {
  Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, ComputeBudgetProgram,
  SYSVAR_RENT_PUBKEY, SYSVAR_CLOCK_PUBKEY,
} = require('@solana/web3.js');

const RPC = process.env.RPC || 'https://api.devnet.solana.com';
const LOADER = new PublicKey('BPFLoaderUpgradeab1e11111111111111111111111');
const CHUNK = 900;
const [payerPath, programPath, bufferPath, soPath] = process.argv.slice(2);
const load = (p) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(p, 'utf8'))));
const payer = load(payerPath);
const program = load(programPath);
const buffer = load(bufferPath);
const elf = fs.readFileSync(soPath);
const c = new Connection(RPC, 'confirmed');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const prio = ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 20_000 });

async function retry(fn, label) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= 12) throw e;
      const wait = /429|Too Many/.test(String(e)) ? 2000 * (i + 1) : 800;
      if (i > 2) console.log(`  ${label}: retry ${i} (${String(e.message ?? e).slice(0, 80)})`);
      await sleep(wait);
    }
  }
}

async function send(ixs, signers) {
  return retry(async () => {
    const tx = new Transaction().add(prio, ...ixs);
    tx.feePayer = payer.publicKey;
    tx.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
    tx.sign(...signers);
    return c.sendRawTransaction(tx.serialize(), { skipPreflight: false });
  }, 'send');
}

async function confirmAll(sigs) {
  const pending = new Set(sigs);
  for (let round = 0; pending.size && round < 60; round++) {
    const list = [...pending];
    for (let i = 0; i < list.length; i += 200) {
      const { value } = await retry(() => c.getSignatureStatuses(list.slice(i, i + 200)), 'status');
      value.forEach((s, k) => {
        if (s?.err) throw new Error(`tx ${list[i + k]} failed: ${JSON.stringify(s.err)}`);
        if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) pending.delete(list[i + k]);
      });
    }
    if (pending.size) await sleep(1500);
  }
  return pending.size;
}

// 1. buffer account
const size = 37 + elf.length;
const existing = await c.getAccountInfo(buffer.publicKey);
if (!existing) {
  const lamports = await c.getMinimumBalanceForRentExemption(size);
  console.log(`creating buffer ${buffer.publicKey.toBase58()} (${size} bytes, ${(lamports / 1e9).toFixed(3)} SOL)`);
  const init = new TransactionInstruction({
    programId: LOADER,
    keys: [{ pubkey: buffer.publicKey, isSigner: false, isWritable: true }, { pubkey: payer.publicKey, isSigner: false, isWritable: false }],
    data: Buffer.from([0, 0, 0, 0]),
  });
  const sig = await send([SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: buffer.publicKey, lamports, space: size, programId: LOADER }), init], [payer, buffer]);
  if (await confirmAll([sig])) throw new Error('buffer creation not confirmed');
} else if (existing.data.length !== size) {
  throw new Error(`buffer exists with size ${existing.data.length}, need ${size}; close it first`);
}

// 2. write chunks that differ from what the buffer already holds
const current = (await c.getAccountInfo(buffer.publicKey)).data.subarray(37);
const todo = [];
for (let off = 0; off < elf.length; off += CHUNK) {
  const want = elf.subarray(off, off + CHUNK);
  if (!Buffer.from(current.subarray(off, off + want.length)).equals(want)) todo.push(off);
}
console.log(`writing ${todo.length} of ${Math.ceil(elf.length / CHUNK)} chunks`);
for (let i = 0; i < todo.length; i += 8) {
  const batch = todo.slice(i, i + 8);
  const sigs = await Promise.all(
    batch.map((off) => {
      const bytes = elf.subarray(off, off + CHUNK);
      const data = Buffer.alloc(4 + 4 + 8 + bytes.length);
      data.writeUInt32LE(1, 0);
      data.writeUInt32LE(off, 4);
      data.writeBigUInt64LE(BigInt(bytes.length), 8);
      bytes.copy(data, 16);
      const ix = new TransactionInstruction({
        programId: LOADER,
        keys: [{ pubkey: buffer.publicKey, isSigner: false, isWritable: true }, { pubkey: payer.publicKey, isSigner: true, isWritable: false }],
        data,
      });
      return send([ix], [payer]);
    }),
  );
  const left = await confirmAll(sigs);
  if (left) console.log(`  ${left} writes unconfirmed in batch at ${batch[0]}; they are re-checked below`);
  if (i % 80 === 0) console.log(`  ${Math.min(i + 8, todo.length)}/${todo.length}`);
  await sleep(250);
}
const after = (await c.getAccountInfo(buffer.publicKey)).data.subarray(37);
if (!Buffer.from(after).equals(elf)) throw new Error('buffer does not match the ELF yet; run again to resume');
console.log('buffer verified');

// 3. deploy, or upgrade when the program already exists
const [programData] = PublicKey.findProgramAddressSync([program.publicKey.toBytes()], LOADER);
if (await c.getAccountInfo(program.publicKey)) {
  const up = new TransactionInstruction({
    programId: LOADER,
    data: Buffer.from([3, 0, 0, 0]),
    keys: [
      { pubkey: programData, isSigner: false, isWritable: true },
      { pubkey: program.publicKey, isSigner: false, isWritable: true },
      { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
      { pubkey: payer.publicKey, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
    ],
  });
  const sig = await send([ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), up], [payer]);
  if (await confirmAll([sig])) throw new Error('upgrade not confirmed');
  console.log(`upgraded ${program.publicKey.toBase58()}: ${sig}`);
  process.exit(0);
}
const deployData = Buffer.alloc(12);
deployData.writeUInt32LE(2, 0);
deployData.writeBigUInt64LE(BigInt(elf.length * 2), 4);
const deployIxs = [
  ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
  SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: program.publicKey, lamports: await c.getMinimumBalanceForRentExemption(36), space: 36, programId: LOADER }),
  new TransactionInstruction({
    programId: LOADER,
    data: deployData,
    keys: [
      { pubkey: payer.publicKey, isSigner: true, isWritable: true },
      { pubkey: programData, isSigner: false, isWritable: true },
      { pubkey: program.publicKey, isSigner: false, isWritable: true },
      { pubkey: buffer.publicKey, isSigner: false, isWritable: true },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: payer.publicKey, isSigner: true, isWritable: false },
    ],
  }),
];
const sim = new Transaction().add(prio, ...deployIxs);
sim.feePayer = payer.publicKey;
sim.recentBlockhash = (await c.getLatestBlockhash()).blockhash;
sim.sign(payer, program);
const r = await c.simulateTransaction(sim);
if (r.value.err) {
  console.log('deploy simulation failed:', JSON.stringify(r.value.err));
  console.log((r.value.logs || []).join('\n'));
  process.exit(1);
}
const sig = await send(deployIxs, [payer, program]);
if (await confirmAll([sig])) throw new Error(`deploy ${sig} not confirmed`);
console.log(`deployed ${program.publicKey.toBase58()} in ${sig}`);
