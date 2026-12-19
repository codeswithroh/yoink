import Lenis from 'lenis';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as R from '../game/rules';
import { startTicker, useGame } from '../game/store';
import { useWipe, WipeLink } from '../ui/Wipe';

const HeroGift = lazy(() => import('./landing/HeroGift'));

const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ───────── motion helpers ─────────

let lenis: Lenis | null = null;

function useSmoothScroll() {
  useEffect(() => {
    if (reduceMotion()) return;
    lenis = new Lenis({ duration: 1.15, easing: (t) => 1 - Math.pow(1 - t, 4), smoothWheel: true });
    let raf = 0;
    const loop = (t: number) => {
      lenis?.raf(t);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      lenis?.destroy();
      lenis = null;
    };
  }, []);
}

const scrollToId = (id: string) => {
  const el = document.getElementById(id);
  if (!el) return;
  if (lenis) lenis.scrollTo(el, { offset: -20 });
  else el.scrollIntoView({ behavior: 'smooth' });
};

/** Adds `.in` to every [data-reveal] element the first time it scrolls into view. */
function useReveal(root: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const els = root.current?.querySelectorAll<HTMLElement>('[data-reveal]');
    if (!els) return;
    if (reduceMotion()) return els.forEach((e) => e.classList.add('in'));
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((en) => {
          if (en.isIntersecting) {
            en.target.classList.add('in');
            io.unobserve(en.target);
          }
        }),
      { threshold: 0.18, rootMargin: '0px 0px -6% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [root]);
}

function useInView<T extends HTMLElement>(threshold = 0.35) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    }, { threshold });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}

/** Buttons that lean toward the cursor. */
function Magnetic({ children, strength = 0.3 }: { children: ReactNode; strength?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const move = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el || e.pointerType !== 'mouse') return;
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * strength}px, ${(e.clientY - r.top - r.height / 2) * strength}px)`;
  };
  return (
    <span ref={ref} className="magnetic" onPointerMove={move} onPointerLeave={() => ref.current && (ref.current.style.transform = '')}>
      {children}
    </span>
  );
}

const fmtUsd = (v: number) => `$${v.toFixed(2)}`;
const fmtPrice = (p: number) => (p >= 100 ? p.toLocaleString('en-US', { maximumFractionDigits: 0 }) : p >= 1 ? p.toFixed(2) : p >= 0.01 ? p.toFixed(4) : p.toPrecision(3));

// ───────── hero ─────────

function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const g = c.getContext('2d')!;
    let w = 0;
    let h = 0;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const resize = () => {
      w = c.clientWidth;
      h = c.clientHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    addEventListener('resize', resize);
    const flakes = Array.from({ length: Math.round(Math.min(90, Math.max(30, w / 14))) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1 + Math.random() * 2.6,
      s: 0.2 + Math.random() * 0.6,
      d: Math.random() * Math.PI * 2,
    }));
    let mx = 0;
    const onMove = (e: PointerEvent) => (mx = (e.clientX / innerWidth - 0.5) * 2);
    addEventListener('pointermove', onMove);
    let raf = 0;
    const still = reduceMotion();
    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !still) raf = requestAnimationFrame(draw);
    });
    const draw = () => {
      g.clearRect(0, 0, w, h);
      for (const f of flakes) {
        if (!still) {
          f.y += f.s;
          f.d += 0.01;
          f.x += Math.sin(f.d) * 0.3 + mx * f.r * 0.12;
          if (f.y > h + 5) {
            f.y = -5;
            f.x = Math.random() * w;
          }
          if (f.x > w + 5) f.x = -5;
          if (f.x < -5) f.x = w + 5;
        }
        g.globalAlpha = 0.25 + f.r / 6;
        g.fillStyle = '#fff';
        g.beginPath();
        g.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        g.fill();
      }
      if (!still && visible) raf = requestAnimationFrame(draw);
    };
    io.observe(c);
    draw();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      removeEventListener('resize', resize);
      removeEventListener('pointermove', onMove);
    };
  }, []);
  return <canvas ref={ref} className="snow" aria-hidden />;
}

/** The thin arc behind the gift, with token chips riding along it. */
function OrbitArc() {
  const chips = [0, 3, 1, 6, 4];
  return (
    <svg className="orbit-arc" viewBox="0 0 1200 360" preserveAspectRatio="none" aria-hidden>
      <path id="hero-arc" d="M -40 350 Q 600 -60 1240 350" fill="none" stroke="rgba(255,255,255,.32)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      {chips.map((a, i) => (
        <g key={a}>
          <circle r="17" fill="#fff" />
          <circle r="11" fill={R.ASSETS[a].color} />
          <text textAnchor="middle" dy="3.5" fontSize="8" fontWeight="800" fill="#fff" fontFamily="Inter, sans-serif">
            {R.ASSETS[a].symbol.slice(0, 4)}
          </text>
          <animateMotion dur="26s" repeatCount="indefinite" begin={`${-i * 5.2}s`} rotate="0">
            <mpath href="#hero-arc" />
          </animateMotion>
        </g>
      ))}
    </svg>
  );
}

function SpinBadge() {
  return (
    <button className="spin-badge" onClick={() => scrollToId('how')} aria-label="How to play">
      <svg viewBox="0 0 120 120" aria-hidden>
        <defs>
          <path id="badge-circle" d="M60,60 m-44,0 a44,44 0 1,1 88,0 a44,44 0 1,1 -88,0" />
        </defs>
        <text>
          <textPath href="#badge-circle">how to play ✦ how to play ✦ how to play ✦ </textPath>
        </text>
      </svg>
      <span aria-hidden>↓</span>
    </button>
  );
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const [opened, setOpened] = useState<number | null>(null);
  const [gl, setGl] = useState(true);
  const title = 'Yoink!';

  useEffect(() => {
    const c = document.createElement('canvas');
    setGl(!!(c.getContext('webgl2') || c.getContext('webgl')));
  }, []);

  // Title letters drift a little with the cursor.
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || !ref.current) return;
    ref.current.style.setProperty('--mx', String(e.clientX / innerWidth - 0.5));
    ref.current.style.setProperty('--my', String(e.clientY / innerHeight - 0.5));
  };

  return (
    <section className="hx" ref={ref} onPointerMove={onMove}>
      <Snow />
      <h1 className="hx-title" aria-label="Yoink">
        {title.split('').map((ch, i) => (
          <span key={i} style={{ '--i': i } as CSSProperties} aria-hidden>
            {ch}
          </span>
        ))}
      </h1>

      <OrbitArc />

      <div className="hx-stage" onAnimationEnd={() => window.dispatchEvent(new Event('resize'))}>
        {gl ? (
          <Suspense fallback={<div className="hg-fallback">🎁</div>}>
            <HeroGift onOpen={setOpened} />
          </Suspense>
        ) : (
          <div className="hg-fallback">🎁</div>
        )}
      </div>
      <div className={`hx-hint ${opened !== null ? 'gone' : ''}`} aria-hidden>
        tap the gift
        <svg viewBox="0 0 80 50">
          <path d="M6 10 C 30 4, 58 12, 66 38" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M57 32 L 66 41 L 73 30" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      <div className="hx-left">
        <SpinBadge />
      </div>

      <div className="hx-right">
        <h2>
          Steal the
          <br />
          best gift.
        </h2>
        <p>Open a sealed box or take one from a friend. Every gift is a real token priced live, so the best steal changes while you play.</p>
        <button className="link-u" onClick={() => scrollToId('fair')}>
          See why nobody can cheat
        </button>
      </div>

      <div className="hx-cta">
        <Magnetic>
          <WipeLink className="pill-cta" to="/play?room=auto">
            Play now, no wallet
          </WipeLink>
        </Magnetic>
        <WipeLink className="hx-sub" to="/play?daily=1">
          or play today’s Daily Deal
        </WipeLink>
      </div>
    </section>
  );
}

// ───────── live ticker ─────────

function Ticker() {
  const prices = useGame((s) => s.prices);
  const history = useGame((s) => s.history);
  const source = useGame((s) => s.priceSource);
  const items = R.ASSETS.map((a, i) => {
    const first = history[i].find((v) => v > 0) || prices[i];
    const ch = first ? (prices[i] - first) / first : 0;
    return { a, p: prices[i], ch };
  });
  const row = (k: string) => (
    <div className="tk-row" key={k} aria-hidden={k === 'b'}>
      {items.map(({ a, p, ch }) => (
        <span key={a.symbol} className="tk-item">
          <i style={{ background: a.color }} />
          <b>{a.symbol}</b>
          <span>${fmtPrice(p)}</span>
          <em className={ch >= 0 ? 'up' : 'down'}>
            {ch >= 0 ? '▲' : '▼'} {(Math.abs(ch) * 100).toFixed(2)}%
          </em>
          <span className="tk-star">✦</span>
        </span>
      ))}
    </div>
  );
  return (
    <div className="ticker" title={source === 'oracle' ? 'Live from MagicBlock’s oracle' : 'Simulated until the oracle answers'}>
      <span className="tk-live">
        <i /> {source === 'oracle' ? 'live' : 'sim'}
      </span>
      <div className="tk-track">
        {row('a')}
        {row('b')}
      </div>
    </div>
  );
}

// ───────── how a round goes ─────────

const STEPS = [
  { icon: '🪑', t: 'Sit down', d: '2 to 8 seats. Each seat adds $5 of gifts to the pile, all sealed.', c: 'about 20 seconds' },
  { icon: '🎁', t: 'Open or yoink', d: 'On your turn, open a sealed box or take a gift someone already opened.', c: '15 s per turn' },
  { icon: '🫳', t: 'Get robbed, strike back', d: 'Whoever you rob goes next. They can’t take it straight back.', c: 'locks after 2 yoinks' },
  { icon: '🔔', t: 'Last call, then the bell', d: 'Once every box is open, each player gets one final swap. Then the bell rings and you mint the gift in your hands.', c: 'real SPL tokens' },
];

function HowItWorks() {
  return (
    <section id="how" className="sx sx-cream">
      <header className="sx-head" data-reveal>
        <span className="script red">for 2 to 8 friends</span>
        <h2 className="display red">How a round goes</h2>
      </header>
      <div className="garland">
        <svg className="garland-line" viewBox="0 0 1200 100" preserveAspectRatio="none" aria-hidden>
          <path d="M-10 14 Q 300 92 600 48 T 1210 22" fill="none" stroke="#8a6a46" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        {STEPS.map((s, i) => (
          <article key={s.t} className="tag" data-reveal style={{ '--i': i } as CSSProperties}>
            <div className="tag-swing">
              <span className="tag-string" aria-hidden />
              <div className="tag-card">
                <span className="tag-hole" aria-hidden />
                <div className="tag-top">
                  <span className="tag-n">{i + 1}</span>
                  <span className="tag-icon" aria-hidden>
                    {s.icon}
                  </span>
                </div>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
                <span className="tag-chip">{s.c}</span>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

// ───────── try a yoink ─────────

type DemoGift = { id: number; asset: number; units: number; owner: number; steals: number; start: number };

const HOLDERS = [
  { name: 'You', color: '#ffd166' },
  { name: 'Mia', color: '#ff8fa3' },
  { name: 'Theo', color: '#7ec8ff' },
  { name: 'Noor', color: '#8ee6b0' },
];
const START = [
  { asset: 5, usd: 4.1, owner: 0, steals: 0 },
  { asset: 3, usd: 6.2, owner: 1, steals: 0 },
  { asset: 0, usd: 3.4, owner: 2, steals: 0 },
  { asset: 4, usd: 5.3, owner: 3, steals: 1 },
];

function useMedia(q: string) {
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

function TryYoink() {
  const base = useGame((s) => s.prices);
  const baseRef = useRef(base);
  baseRef.current = base;
  const narrow = useMedia('(max-width: 760px)');
  const [walk, setWalk] = useState<number[]>(() => R.ASSETS.map(() => 1));
  const walkRef = useRef(walk);
  walkRef.current = walk;
  const [gifts, setGifts] = useState<DemoGift[]>([]);
  const [turn, setTurn] = useState<'you' | 'them' | 'done'>('you');
  const [blocked, setBlocked] = useState<number | null>(null);
  const [log, setLog] = useState('Your turn. Tap any gift to take it.');
  const [flash, setFlash] = useState<number | null>(null);
  const [ref, seen] = useInView<HTMLDivElement>(0.3);

  const valueAt = (g: DemoGift, p = baseRef.current, w = walkRef.current) => g.units * (p[g.asset] || R.ASSETS[g.asset].ref) * w[g.asset];

  const deal = useCallback(() => {
    const p = baseRef.current;
    setGifts(START.map((g, id) => ({ id, asset: g.asset, owner: g.owner, steals: g.steals, units: g.usd / (p[g.asset] || R.ASSETS[g.asset].ref), start: g.usd })));
    setWalk(R.ASSETS.map(() => 1));
    setTurn('you');
    setBlocked(null);
    setLog('Your turn. Tap any gift to take it.');
  }, []);
  useEffect(deal, [deal]);

  // Exaggerated price walk so a ten-second demo has swings.
  useEffect(() => {
    if (!seen || turn === 'done') return;
    const id = setInterval(() => {
      setWalk((w) => w.map((x, i) => Math.min(1.3, Math.max(0.75, x * (1 + (Math.random() - 0.49) * (R.ASSETS[i].degen ? 0.032 : 0.012))))));
    }, 650);
    return () => clearInterval(id);
  }, [seen, turn]);

  const mine = gifts.find((g) => g.owner === 0);

  const yoink = (g: DemoGift) => {
    if (turn !== 'you' || g.owner === 0 || g.steals >= 2 || !mine) return;
    const victim = g.owner;
    const lost = mine;
    const after = gifts.map((x) => (x.id === g.id ? { ...x, owner: 0, steals: x.steals + 1 } : x.id === lost.id ? { ...x, owner: victim } : x));
    setGifts(after);
    setFlash(g.id);
    setTimeout(() => setFlash(null), 900);
    setTurn('them');
    setBlocked(g.id);
    const sym = R.ASSETS[g.asset].symbol;
    const name = HOLDERS[victim].name;
    setLog(g.steals + 1 >= 2 ? `You yoinked ${sym} from ${name}. That was its 2nd yoink, so it’s locked with you.` : `You yoinked ${sym} from ${name}. ${name} goes next and can’t take it straight back.`);

    // The robbed player answers: steal the best gift they're allowed to, if it beats what they hold.
    setTimeout(() => {
      const gs = after;
      const theirs = gs.find((x) => x.owner === victim)!;
      const opts = gs.filter((x) => x.owner !== victim && x.steals < 2 && x.id !== g.id).sort((a, b) => valueAt(b) - valueAt(a));
      const pick = opts[0];
      if (!pick || valueAt(pick) <= valueAt(theirs)) {
        setLog(`${name} keeps your old ${R.ASSETS[theirs.asset].symbol}. Your turn.`);
      } else {
        const robbed = pick.owner;
        const ps = R.ASSETS[pick.asset].symbol;
        setLog(robbed === 0 ? `${name} yoinked ${ps} from you! Your turn.` : `${name} yoinked ${ps} from ${HOLDERS[robbed].name}. Your turn.`);
        setFlash(pick.id);
        setTimeout(() => setFlash(null), 900);
        setGifts(gs.map((x) => (x.id === pick.id ? { ...x, owner: victim, steals: x.steals + 1 } : x.id === theirs.id ? { ...x, owner: robbed } : x)));
      }
      setBlocked(null);
      setTurn('you');
    }, 1800);
  };

  const ring = () => {
    if (!mine) return;
    setTurn('done');
    const ranked = [...gifts].sort((a, b) => valueAt(b) - valueAt(a));
    const top = ranked[0];
    setLog(top.owner === 0 ? `Bell! You hold the best gift at ${fmtUsd(valueAt(top))}.` : `Bell! ${HOLDERS[top.owner].name} wins with ${fmtUsd(valueAt(top))}. You keep ${fmtUsd(valueAt(mine))}.`);
  };

  const slots = narrow
    ? [
        { x: 50, y: 74 },
        { x: 26, y: 6 },
        { x: 74, y: 6 },
        { x: 50, y: 38 },
      ]
    : [
        { x: 50, y: 60 },
        { x: 17, y: 8 },
        { x: 50, y: 8 },
        { x: 83, y: 8 },
      ];

  return (
    <section id="try" className="sx sx-green">
      <header className="sx-head" data-reveal>
        <span className="script gold">try it right here</span>
        <h2 className="display cream">Which one would you yoink?</h2>
        <p className="sx-lead">Prices are moving. Take the gift you think will be worth the most when the bell rings.</p>
      </header>
      <div className="ty" ref={ref} data-reveal>
        <div className="ty-felt">
          {HOLDERS.map((h, i) => (
            <div key={h.name} className={`ty-seat ${i === 0 ? 'me' : ''}`} style={{ left: `${slots[i].x}%`, top: `${slots[i].y}%`, '--c': h.color } as CSSProperties}>
              <span>{h.name}</span>
            </div>
          ))}
          {gifts.map((g) => {
            const a = R.ASSETS[g.asset];
            const v = g.units * (base[g.asset] || a.ref) * walk[g.asset];
            const ch = (v - g.start) / g.start;
            const s = slots[g.owner];
            const locked = g.steals >= 2;
            const canTake = turn === 'you' && g.owner !== 0 && !locked;
            return (
              <button
                key={g.id}
                className={`ty-gift ${g.owner === 0 ? 'mine' : ''} ${canTake ? 'takeable' : ''} ${locked ? 'locked' : ''} ${flash === g.id ? 'flash' : ''} ${blocked === g.id ? 'blocked' : ''}`}
                style={{ left: `${s.x}%`, top: `${s.y}%`, '--c': a.color } as CSSProperties}
                onClick={() => yoink(g)}
                disabled={!canTake}
                aria-label={`${a.symbol} gift worth ${fmtUsd(v)}${canTake ? ', tap to yoink' : ''}`}
              >
                <span className="ty-sym">{a.symbol}</span>
                <span className="ty-val">{fmtUsd(v)}</span>
                <span className={`ty-ch ${ch >= 0 ? 'up' : 'down'}`}>
                  {ch >= 0 ? '▲' : '▼'} {(Math.abs(ch) * 100).toFixed(1)}%
                </span>
                <span className="ty-dots" aria-hidden>
                  <i className={g.steals > 0 ? 'on' : ''} />
                  <i className={g.steals > 1 ? 'on' : ''} />
                  {locked && <b>🔒</b>}
                </span>
                {canTake && <span className="ty-take">Yoink</span>}
              </button>
            );
          })}
        </div>
        <div className="ty-side">
          <p className="ty-log" aria-live="polite" key={log}>
            {log}
          </p>
          <div className="ty-rules">
            <span>🫳 Robbed player goes next</span>
            <span>↩︎ No taking it straight back</span>
            <span>🔒 Locks after 2 yoinks</span>
          </div>
          <div className="ty-actions">
            {turn === 'done' ? (
              <button className="pill-gold" onClick={deal}>
                Deal again
              </button>
            ) : (
              <button className="pill-gold" onClick={ring} disabled={turn !== 'you'}>
                🔔 Ring the bell
              </button>
            )}
            <WipeLink className="link-u cream" to="/play?room=auto">
              Play the real thing
            </WipeLink>
          </div>
          <small className="ty-note">Demo prices move faster than the market. In the game they come from MagicBlock’s oracle.</small>
        </div>
      </div>
    </section>
  );
}

// ───────── fairness ─────────

const STAMPS = [
  {
    t: 'Sealed in a TEE',
    d: 'Boxes live on MagicBlock’s Private Ephemeral Rollup behind a permission with zero members. No wallet can read them, ours included.',
    icon: (
      <>
        <rect x="14" y="28" width="36" height="26" rx="5" />
        <path d="M22 28 v-7 a10 10 0 0 1 20 0 v7" />
        <circle cx="32" cy="40" r="3.2" />
        <path d="M32 43 v5" />
      </>
    ),
  },
  {
    t: 'Dealt by VRF',
    d: 'MagicBlock VRF decides which token goes in which box and who goes first. Only the VRF program can deliver that result.',
    icon: (
      <>
        <rect x="12" y="12" width="40" height="40" rx="8" />
        <circle cx="23" cy="23" r="2.6" />
        <circle cx="41" cy="23" r="2.6" />
        <circle cx="32" cy="32" r="2.6" />
        <circle cx="23" cy="41" r="2.6" />
        <circle cx="41" cy="41" r="2.6" />
      </>
    ),
  },
  {
    t: 'Committed up front',
    d: 'A hash of every box is posted before the first one opens. At the end your browser re-derives every box and checks it.',
    icon: (
      <>
        <path d="M20 10 h18 l10 10 v34 h-28 z" />
        <path d="M38 10 v10 h10" />
        <path d="M26 30 h16 M26 37 h16 M26 44 h10" />
      </>
    ),
  },
  {
    t: 'Pick, then unwrap',
    d: 'Choosing a box and opening it happen in different slots, so a simulated transaction can’t peek before you commit.',
    icon: (
      <>
        <path d="M20 10 h24 M20 54 h24" />
        <path d="M22 10 c0 14 20 14 20 22 c0 8 -20 8 -20 22" />
        <path d="M42 10 c0 14 -20 14 -20 22 c0 8 20 8 20 22" />
      </>
    ),
  },
];

const STATS = [
  { n: 15, suf: ' s', l: 'shot clock per turn, run by a Hydra crank' },
  { n: 2, suf: '', l: 'yoinks and a gift locks for good' },
  { n: 0, suf: '', l: 'wallets that can read a sealed box' },
  { n: 8, suf: '', l: 'live oracle prices on the rollup' },
];

function CountUp({ to, suf }: { to: number; suf: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>(0.6);
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!seen) return;
    if (reduceMotion() || to === 0) return setV(to);
    const t0 = performance.now();
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 1100);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [seen, to]);
  return (
    <span ref={ref}>
      {v}
      {suf}
    </span>
  );
}

function Fairness() {
  return (
    <section id="fair" className="sx sx-paper">
      <header className="sx-head" data-reveal>
        <span className="script red">built on MagicBlock</span>
        <h2 className="display green">Nobody can peek. Not even us.</h2>
      </header>
      <div className="stamps">
        {STAMPS.map((s, i) => (
          <article key={s.t} className={`stamp ${i % 2 ? 'red' : 'green'}`} data-reveal style={{ '--i': i } as CSSProperties}>
            {i === 0 && <span className="clip" aria-hidden />}
            <div className="stamp-in">
              <div className="stamp-body">
                <span className="stamp-no">No. {i + 1}</span>
                <svg viewBox="0 0 64 64" className="stamp-ic" aria-hidden>
                  {s.icon}
                </svg>
                <h3>{s.t}</h3>
                <p>{s.d}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="stats" data-reveal>
        {STATS.map((s) => (
          <div key={s.l}>
            <b>
              <CountUp to={s.n} suf={s.suf} />
            </b>
            <span>{s.l}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

// ───────── invitation ─────────

function Invitation() {
  const [ref, seen] = useInView<HTMLDivElement>(0.45);
  const go = useWipe();
  return (
    <section className="sx sx-red invite">
      <Snow />
      <header className="sx-head" data-reveal>
        <span className="script cream">the table is set</span>
        <h2 className="display white">Eight seats are waiting.</h2>
      </header>
      <div ref={ref} className={`envelope ${seen ? 'open' : ''}`}>
        <div className="env-back" />
        <div className="env-card">
          <span className="script red">You’re invited</span>
          <h3>A table for eight</h3>
          <ul>
            <li>
              <b>$5</b> of sealed gifts per seat
            </li>
            <li>
              <b>15 s</b> to open or yoink
            </li>
            <li>
              <b>Keep</b> the token you end with
            </li>
          </ul>
          <button className="pill-red" onClick={(e) => go('/play?room=auto', { x: e.clientX, y: e.clientY })}>
            Sit down
          </button>
        </div>
        <div className="env-front" />
        <div className="env-flap" />
        <div className="env-seal" aria-hidden>
          Y
        </div>
      </div>
      <div className="invite-alt" data-reveal>
        <WipeLink className="link-u cream" to="/play?daily=1">
          Today’s Daily Deal
        </WipeLink>
        <span aria-hidden>·</span>
        <WipeLink className="link-u cream" to="/play?players=5">
          Practice against bots
        </WipeLink>
        <span aria-hidden>·</span>
        <WipeLink className="link-u cream" to="/app">
          Open the dashboard
        </WipeLink>
      </div>
    </section>
  );
}

// ───────── page ─────────

function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const on = () => setSolid(scrollY > 40);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  return (
    <header className={`lx-nav ${solid ? 'solid' : ''}`}>
      <button className="lx-logo" onClick={() => (lenis ? lenis.scrollTo(0) : scrollTo({ top: 0, behavior: 'smooth' }))}>
        Yoink<span>!</span>
      </button>
      <nav>
        <button onClick={() => scrollToId('how')}>How it works</button>
        <button onClick={() => scrollToId('try')}>Try it</button>
        <button onClick={() => scrollToId('fair')}>Fairness</button>
        <WipeLink className="pill-white sm" to="/app">
          Open app
        </WipeLink>
      </nav>
    </header>
  );
}

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  useSmoothScroll();
  useReveal(root);
  useEffect(() => startTicker(), []);
  const year = useMemo(() => new Date().getFullYear(), []);

  return (
    <div className="lx" ref={root}>
      <Nav />
      <Hero />
      <Ticker />
      <HowItWorks />
      <TryYoink />
      <Fairness />
      <Invitation />
      <footer className="lx-foot">
        <div className="lx-foot-big" aria-hidden>
          Yoink!
        </div>
        <div className="lx-foot-row">
          <span>Built for Solana Blitz v11 · {year}</span>
          <span>Devnet play money · prices from MagicBlock’s oracle</span>
          <WipeLink className="link-u cream" to="/app">
            Dashboard
          </WipeLink>
        </div>
      </footer>
    </div>
  );
}
