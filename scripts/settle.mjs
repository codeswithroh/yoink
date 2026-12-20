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
const [payerPath, roomArg] = process.argv.slice(2);
const ID = Number(roomArg || 0);
const payer = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(payerPath, 'utf8'))));
const idl = JSON.parse(fs.readFileSync(new URL('../target/idl/yoink.json', import.meta.url), 'utf8'));
const DISC = Object.fromEntries(idl.instructions.map((i) => [i.name, i.discriminator]));
const enc = (s) => new TextEncoder().encode(s);
const room = PublicKey.findProgramAddressSync([enc('room'), Uint8Array.of(ID)], PROGRAM)[0];
const { challenge } = await fetch(`${TEE}/auth/challenge?pubkey=${payer.publicKey.toBase58()}`).then((x) => x.json());
const signature = bs58.encode(ed25519.sign(enc(challenge), payer.secretKey.slice(0, 32)));
const { token } = await fetch(`${TEE}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pubkey: payer.publicKey.toBase58(), challenge, signature }) }).then((x) => x.json());
const er = new Connection(`${TEE}?token=${encodeURIComponent(token)}`, 'processed');
const tx = new Transaction().add(new TransactionInstruction({ programId: PROGRAM, data: Buffer.from(DISC.settle), keys: [
  { pubkey: payer.publicKey, isSigner: true, isWritable: true }, { pubkey: room, isSigner: false, isWritable: true },
  { pubkey: new PublicKey('Magic11111111111111111111111111111111111111'), isSigner: false, isWritable: false },
  { pubkey: new PublicKey('MagicContext1111111111111111111111111111111'), isSigner: false, isWritable: true }] }));
tx.feePayer = payer.publicKey; tx.recentBlockhash = (await er.getLatestBlockhash()).blockhash; tx.sign(payer);
try { console.log('settled', await er.sendRawTransaction(tx.serialize())); } catch (e) { console.log('fail', JSON.stringify(e.transactionLogs || e.logs || e.message)); }
