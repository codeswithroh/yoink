import { PublicKey, SystemProgram, SYSVAR_SLOT_HASHES_PUBKEY } from '@solana/web3.js';

// Also bundled into the Vercel claim function (server/claim.ts), where import.meta.env does not exist.
const env: Record<string, string | undefined> = (import.meta as { env?: Record<string, string> }).env ?? {};

export const PROGRAM_ID = new PublicKey('HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn');

/** Solana devnet (rooms are created and claims are minted here). */
export const L1_URL = env.VITE_L1_URL || 'https://api.devnet.solana.com';
/** MagicBlock Private Ephemeral Rollup (TEE). Every request needs an auth token. */
export const TEE_URL = env.VITE_TEE_URL || 'https://devnet-tee.magicblock.app';

export const MAX_ROOMS = 16;
/** Rooms the dashboard lists. The admin script creates and delegates these. */
export const LISTED_ROOMS = Number(env.VITE_ROOMS || 4);

export const VRF_PROGRAM = new PublicKey('Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz');
export const VRF_EPHEMERAL_QUEUE = new PublicKey('5hBR571xnXppuCPveTrctfTU7tJLSN94nq7kv7FRK5Tc');
export const SLOT_HASHES = SYSVAR_SLOT_HASHES_PUBKEY;
export const SYSTEM = SystemProgram.programId;
export const MAGIC_PROGRAM = new PublicKey('Magic11111111111111111111111111111111111111');
export const MAGIC_CONTEXT = new PublicKey('MagicContext1111111111111111111111111111111');
export const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
export const ATA_PROGRAM = new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL');

/** MagicBlock pricing oracle feeds, same order as rules.ASSETS and oracle.rs. */
export const FEEDS = [
  { feed: new PublicKey('ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu'), expo: -8 }, // SOL
  { feed: new PublicKey('71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr'), expo: -8 }, // BTC
  { feed: new PublicKey('5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG'), expo: -8 }, // ETH
  { feed: new PublicKey('4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss'), expo: -10 }, // BONK
  { feed: new PublicKey('Cy6KSY9DCcJ5HiKL3H4ir6XiSC1PczCCJj7LEe9Y8A7x'), expo: -8 }, // WIF
  { feed: new PublicKey('G2kZYbT2e2qig54RH8FY6G5ihq1QsxTZsNVuAZMV7AW2'), expo: -8 }, // JUP
  { feed: new PublicKey('4guYu7di8tSfFgt7hWntxr2v4ZJLf6yp4X8Dq7ECEbqW'), expo: -8 }, // PENGU
  { feed: new PublicKey('AuiyyRtjbTfrnoALr48n8yzXTNYN96Q2Rrh9bBirLHdc'), expo: -8 }, // POPCAT
];

const pda = (seeds: Uint8Array[], program = PROGRAM_ID) => PublicKey.findProgramAddressSync(seeds, program)[0];
const u32le = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
};
const text = (s: string) => new TextEncoder().encode(s);

export const roomPda = (id: number) => pda([text('room'), Uint8Array.of(id)]);
export const boxesPda = (id: number) => pda([text('boxes'), Uint8Array.of(id)]);
export const mintPda = (asset: number) => pda([text('mint'), Uint8Array.of(asset)]);
export const mintAuthPda = () => pda([text('mint-auth')]);
export const claimPda = (id: number, nonce: number, seat: number) => pda([text('claim'), Uint8Array.of(id), u32le(nonce), Uint8Array.of(seat)]);
export const programIdentity = () => pda([text('identity')]);
export const ataOf = (owner: PublicKey, mint: PublicKey) => pda([owner.toBytes(), TOKEN_PROGRAM.toBytes(), mint.toBytes()], ATA_PROGRAM);

export const explorer = (sig: string, cluster: 'devnet' | 'tee' = 'devnet') =>
  cluster === 'tee'
    ? `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(TEE_URL)}`
    : `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
