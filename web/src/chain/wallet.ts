// A throwaway devnet keypair kept in this browser, so playing needs no wallet popup per move.
import { Keypair } from '@solana/web3.js';
import { ed25519 } from '@noble/curves/ed25519';
import bs58 from 'bs58';
import { TEE_URL } from './config';

const KEY = 'yoink.burner';
const TOKENS = 'yoink.tee-tokens';

export function burner(): Keypair {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(raw)));
  } catch {
    /* corrupted: make a new one */
  }
  const kp = Keypair.generate();
  localStorage.setItem(KEY, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

export const sign = (kp: Keypair, msg: Uint8Array) => ed25519.sign(msg, kp.secretKey.slice(0, 32));

type Cached = Record<string, { token: string; expiresAt: number }>;
const loadTokens = (): Cached => {
  try {
    return JSON.parse(localStorage.getItem(TOKENS) || '{}');
  } catch {
    return {};
  }
};

/** Sign the TEE's challenge to get an access token (same flow as the ER SDK's getAuthToken). */
export async function teeToken(kp: Keypair): Promise<string> {
  const who = kp.publicKey.toBase58();
  const cached = loadTokens()[who];
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const ch = await fetch(`${TEE_URL}/auth/challenge?pubkey=${who}`).then((r) => r.json());
  if (typeof ch.challenge !== 'string' || !ch.challenge) throw new Error(`TEE challenge failed: ${ch.error ?? 'no challenge'}`);
  const signature = bs58.encode(sign(kp, new TextEncoder().encode(ch.challenge)));
  const res = await fetch(`${TEE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pubkey: who, challenge: ch.challenge, signature }),
  });
  const body = await res.json();
  if (res.status !== 200 || typeof body.token !== 'string') throw new Error(`TEE login failed: ${body.error ?? res.status}`);
  const entry = { token: body.token as string, expiresAt: (body.expiresAt as number) ?? Date.now() + 30 * 86_400_000 };
  localStorage.setItem(TOKENS, JSON.stringify({ ...loadTokens(), [who]: entry }));
  return entry.token;
}
