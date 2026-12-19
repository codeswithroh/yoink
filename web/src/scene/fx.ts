// Side effects that live only in this browser: snowball fights, coach marks, floating XP.
import { create } from 'zustand';
import { tally } from '../game/store';

export const ME = -1;

export interface Throw {
  id: number;
  from: number; // seat, or ME for the camera
  to: number; // seat, or ME
  t0: number;
}

export interface Float {
  id: number;
  text: string;
  tone: 'xp' | 'good' | 'bad';
  t0: number;
}

interface FxState {
  throws: Throw[];
  hits: Record<number, number>; // seat -> time of last hit
  splat: number; // last time you got hit
  floats: Float[];
  rips: number;
  rip: () => void;
  throwAt: (from: number, to: number) => void;
  float: (text: string, tone?: Float['tone']) => void;
}

export const FLIGHT_MS = 650;
let id = 1;

export const useFx = create<FxState>((set, get) => ({
  throws: [],
  hits: {},
  splat: 0,
  floats: [],
  rips: 0,
  rip: () => set({ rips: get().rips + 1 }),
  throwAt: (from, to) => {
    const t = { id: id++, from, to, t0: performance.now() };
    if (from === ME) tally.hits += 1;
    set({ throws: [...get().throws.filter((x) => performance.now() - x.t0 < 2000), t] });
    setTimeout(() => {
      if (to === ME) set({ splat: performance.now() });
      else set({ hits: { ...get().hits, [to]: performance.now() } });
    }, FLIGHT_MS);
  },
  float: (text, tone = 'xp') => {
    const f = { id: id++, text, tone, t0: performance.now() };
    set({ floats: [...get().floats.slice(-4), f] });
    setTimeout(() => set({ floats: get().floats.filter((x) => x.id !== f.id) }), 1800);
  },
}));
