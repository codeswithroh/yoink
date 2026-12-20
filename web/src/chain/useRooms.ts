import { useEffect, useState } from 'react';
import type { ChainRoom } from './decode';
import type { Chain } from './client';

let shared: Chain | null = null;

export type RoomsState = { phase: 'loading' } | { phase: 'error'; error: string } | { phase: 'ready'; rooms: (ChainRoom | null)[] };

/** Polls the rollup for every listed table. Chain code loads only when this hook mounts. */
export function useChainRooms(everyMs = 4000): RoomsState {
  const [state, setState] = useState<RoomsState>({ phase: 'loading' });
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const [{ Chain }, { burner }] = await Promise.all([import('./client'), import('./wallet')]);
        shared ??= new Chain(burner());
        const rooms = await shared.rooms();
        if (alive) setState({ phase: 'ready', rooms });
      } catch (e) {
        if (alive) setState({ phase: 'error', error: String((e as Error)?.message ?? e).slice(0, 90) });
      }
      if (alive) timer = setTimeout(load, everyMs);
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [everyMs]);
  return state;
}

/** The best table to drop into: a lobby that already has people, else any table that can take a seat. */
export async function pickRoom(): Promise<number> {
  const [{ Chain }, { burner }] = await Promise.all([import('./client'), import('./wallet')]);
  shared ??= new Chain(burner());
  const rooms = await shared.rooms();
  const now = Date.now();
  const me = burner().publicKey.toBase58();
  const score = (r: ChainRoom | null) => {
    if (!r) return -1;
    if (r.seats.slice(0, r.seatCount).some((k) => k.toBase58() === me) && r.status !== 'ended') return 100; // rejoin my game
    if (r.status === 'lobby' && r.seatCount < 8) return 10 + r.seatCount;
    // A finished table is free once it's committed to Solana. One that never committed may be stuck on the
    // rollup, so it's the last resort.
    if (r.status === 'ended' && now > r.endedTs + 12_000) return r.settled ? 6 : 2;
    return -1;
  };
  let best = -1;
  let bestScore = -1;
  rooms.forEach((r, i) => {
    const sc = score(r);
    if (sc > bestScore) [best, bestScore] = [i, sc];
  });
  if (best < 0) throw new Error('Every table is mid-game. Watch one from the dashboard, or try again in a minute.');
  return best;
}

export interface Gift {
  symbol: string;
  mint: string;
  amount: number;
}

/** Gift tokens this browser's wallet has claimed on Solana. */
export function useMyGifts(everyMs = 15000) {
  const [state, setState] = useState<{ wallet: string; sol: number; gifts: Gift[] } | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const [{ Chain }, { burner }, C, { ASSETS }] = await Promise.all([import('./client'), import('./wallet'), import('./config'), import('../game/rules')]);
        shared ??= new Chain(burner());
        const me = burner().publicKey;
        const mints = new Map(ASSETS.map((a, i) => [C.mintPda(i).toBase58(), a.symbol]));
        const [res, lamports] = await Promise.all([shared.l1.getParsedTokenAccountsByOwner(me, { programId: C.TOKEN_PROGRAM }), shared.l1.getBalance(me)]);
        const gifts = res.value
          .map((a) => a.account.data.parsed.info as { mint: string; tokenAmount: { uiAmount: number } })
          .filter((i) => mints.has(i.mint) && i.tokenAmount.uiAmount > 0)
          .map((i) => ({ symbol: mints.get(i.mint)!, mint: i.mint, amount: i.tokenAmount.uiAmount }));
        if (alive) setState({ wallet: me.toBase58(), sol: lamports / 1e9, gifts });
      } catch {
        /* keep the last good value */
      }
      if (alive) timer = setTimeout(load, everyMs);
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [everyMs]);
  return state;
}
