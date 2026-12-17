import { describe, expect, it } from 'vitest';
import * as R from './rules';

const rnd = (seed: number) => {
  const a = new Uint8Array(32);
  for (let i = 0; i < 32; i++) a[i] = (seed * 31 + i * 7) & 255;
  return a;
};

function seat(n: number) {
  const r = R.emptyRoom();
  r.seatCount = n;
  r.names = Array.from({ length: n }, (_, i) => `P${i}`);
  r.bots = Array(n).fill(true);
  return r;
}

describe('rules', () => {
  it('deal sums to n x $5 with one grail and one coal', () => {
    for (let s = 0; s < 50; s++) {
      for (let n = 2; n <= 8; n++) {
        const d = R.deal(rnd(s), n);
        const sum = d.usd.slice(0, n).reduce((a, b) => a + b, 0);
        expect(sum).toBe(n * R.SEAT_USD_MICRO);
        expect(d.grail).not.toBe(d.coal);
        expect(Math.max(...d.usd.slice(0, n))).toBe(d.usd[d.grail]);
      }
    }
  });

  it('order is a permutation', () => {
    const o = R.turnOrder(rnd(3), 6).slice(0, 6);
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('random bot games always end with one gift each', () => {
    const prices = R.ASSETS.map((a) => a.ref);
    for (let g = 0; g < 300; g++) {
      const n = 2 + (g % 7);
      const r = seat(n);
      const randomness = rnd(g);
      const d = R.deal(randomness, n);
      R.begin(r, randomness, 0);
      let steps = 0;
      while (r.status === 'live' && steps++ < 500) {
        const m = R.botMove(r, r.actor, prices);
        if (m.kind === 'pick') {
          expect(R.pick(r, r.actor, m.box)).toBeNull();
          expect(R.open(r, d.asset[m.box], d.usd[m.box], prices, 0)).toBeNull();
        } else {
          expect(R.yoink(r, r.actor, m.box, 0)).toBeNull();
        }
      }
      expect(r.status).toBe('ended');
      for (let s = 0; s < n; s++) expect(R.giftOf(r, s)).toBeGreaterThanOrEqual(0);
    }
  });

  it('enforces no yoink-back and the lock', () => {
    const prices = R.ASSETS.map((a) => a.ref);
    const r = seat(3);
    const randomness = rnd(9);
    const d = R.deal(randomness, 3);
    R.begin(r, randomness, 0);
    const [a, b] = r.order;
    R.pick(r, a, 0);
    R.open(r, d.asset[0], d.usd[0], prices, 0);
    expect(r.actor).toBe(b);
    expect(R.yoink(r, b, 0, 0)).toBeNull();
    expect(r.actor).toBe(a);
    expect(R.canYoink(r, a, 0)).toBe('NoYoinkBack');
  });
});
