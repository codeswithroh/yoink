// Daily Deal: one seeded table per UTC day. Same five boxes, same rivals, same turn order for
// everyone; the live market decides the rest. Scores go on chain through /api/daily.
import { hash } from './rules';
import { BOT_NAMES } from './store';

export const DAILY_SEATS = 5;
export type Row = { name: string; cents: number; yoinks: number; won: boolean; sig: string; t: number };
export type Board = { day: string; rows: Row[]; total: number; rank?: number; sig?: string; wallet?: string };

export const today = () => new Date().toISOString().slice(0, 10);
const API = (import.meta.env.VITE_DAILY_URL as string | undefined) || '/api/daily';

export function dailySeed(day: string): Uint8Array {
  return hash(new TextEncoder().encode(`yoink-daily-v1:${day}`));
}

/** Today's rivals, fixed by the seed. */
export function dailyBots(day: string): string[] {
  const s = dailySeed(day);
  const pool = [...BOT_NAMES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = s[i % 32] % (i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, DAILY_SEATS - 1);
}

/** Deal number since launch, for the "Deal #12" label. */
export const dealNo = (day: string) => Math.max(1, Math.round((Date.parse(day) - Date.parse('2026-12-17')) / 864e5) + 1);

export const msToNext = () => {
  const n = new Date();
  return Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1) - n.getTime();
};

const KEY = (day: string) => `yoink.daily.${day}`;
export type MyRun = { usd: number; rank?: number; total?: number; sig?: string };
export const myRun = (day = today()): MyRun | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY(day)) || 'null');
  } catch {
    return null;
  }
};
export const saveRun = (day: string, r: MyRun) => localStorage.setItem(KEY(day), JSON.stringify(r));

/** Consecutive days with an official Daily Deal run, ending today or yesterday. */
export function dailyStreak(): number {
  let n = 0;
  const d = new Date();
  if (!myRun(today())) d.setUTCDate(d.getUTCDate() - 1);
  while (myRun(d.toISOString().slice(0, 10))) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

export function playerName(): string {
  let n = localStorage.getItem('yoink.name') || '';
  if (!n) {
    const elf = ['Elf', 'Sprout', 'Comet', 'Tinsel', 'Juniper', 'Frost', 'Pip', 'Holly'];
    n = `${elf[Math.floor(Math.random() * elf.length)]}${Math.floor(100 + Math.random() * 900)}`;
    localStorage.setItem('yoink.name', n);
  }
  return n;
}

export async function fetchBoard(day = today()): Promise<Board | null> {
  try {
    const r = await fetch(`${API}?day=${day}`);
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export async function postRun(day: string, run: { name: string; usd: number; yoinks: number; won: boolean }): Promise<Board | null> {
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ day, ...run }) });
    const b = await r.json();
    if (!r.ok) return null;
    return { day, rows: b.rows, total: b.total, rank: b.rank, sig: b.sig };
  } catch {
    return null;
  }
}
