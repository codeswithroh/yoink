// Small visual building blocks for the dashboard: avatars, charts, skeletons, count-ups.
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as R from '../../game/rules';
import { Glyph } from './Glyph';

export const fmtUsd = (v: number, d = 2) => `$${v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export function fmtPrice(v: number) {
  if (!v) return '–';
  if (v >= 1000) return `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toPrecision(3)}`;
}
export const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

export function Skel({ w = '100%', h = 14, r = 8, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <span className="skel" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

export function CardSkel({ rows = 3, h = 180 }: { rows?: number; h?: number }) {
  return (
    <div className="ac" style={{ minHeight: h }}>
      <Skel w="40%" h={18} />
      <div style={{ display: 'grid', gap: 12, marginTop: 22 }}>
        {Array.from({ length: rows }, (_, i) => (
          <Skel key={i} w={`${90 - i * 12}%`} h={12} />
        ))}
      </div>
    </div>
  );
}

/** Animates a number from its last value to the new one. */
export function CountUp({ value, format = (v: number) => Math.round(v).toLocaleString('en-US'), ms = 900 }: { value: number; format?: (v: number) => string; ms?: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{format(shown)}</>;
}

// ───────── avatars ─────────
const SKIN = ['#f6d1b5', '#e8b48f', '#c98d62', '#8d5a3b', '#f3c9a4', '#a86b45', '#ffd9bd', '#d79f78'];
const BG = ['#ff5d73', '#3ec5ff', '#ffc145', '#7ee081', '#c792ea', '#ff9f43', '#4dd4ac', '#f78fb3'];
export const AVATAR_NAMES = ['Santa hat', 'Beanie', 'Antlers', 'Elf', 'Earmuffs', 'Crown', 'Headphones', 'Big bow'];

function Hat({ k }: { k: number }) {
  switch (k % 8) {
    case 0:
      return (
        <g>
          <path d="M14 24 C18 6 40 2 50 14 L44 22 Z" fill="#e0233c" />
          <circle cx="51" cy="14" r="5" fill="#fff" />
          <rect x="11" y="21" width="38" height="8" rx="4" fill="#fff" />
        </g>
      );
    case 1:
      return (
        <g>
          <path d="M12 27 C12 10 48 10 48 27 Z" fill="#17482f" />
          <rect x="11" y="23" width="38" height="7" rx="3" fill="#2f7a52" />
          <circle cx="30" cy="9" r="5" fill="#f4c25b" />
        </g>
      );
    case 2:
      return (
        <g stroke="#8a5a2b" strokeWidth="3" strokeLinecap="round" fill="none">
          <path d="M20 18 L14 6 M17 12 L10 10 M40 18 L46 6 M43 12 L50 10" />
        </g>
      );
    case 3:
      return (
        <g>
          <path d="M13 25 L36 2 L47 25 Z" fill="#2f9e5b" />
          <circle cx="36" cy="3" r="3.5" fill="#f4c25b" />
          <rect x="12" y="22" width="36" height="6" rx="3" fill="#e0233c" />
        </g>
      );
    case 4:
      return (
        <g>
          <path d="M12 30 C12 8 48 8 48 30" stroke="#7b3fe4" strokeWidth="3" fill="none" />
          <circle cx="11" cy="33" r="6" fill="#fff" stroke="#e8e0ff" strokeWidth="2" />
          <circle cx="49" cy="33" r="6" fill="#fff" stroke="#e8e0ff" strokeWidth="2" />
        </g>
      );
    case 5:
      return <path d="M16 20 L19 8 L25 15 L30 5 L35 15 L41 8 L44 20 Z" fill="#f4c25b" stroke="#d99b1d" strokeWidth="1.5" />;
    case 6:
      return (
        <g>
          <path d="M12 32 C12 10 48 10 48 32" stroke="#222" strokeWidth="3.5" fill="none" />
          <rect x="7" y="28" width="9" height="13" rx="4" fill="#333" />
          <rect x="44" y="28" width="9" height="13" rx="4" fill="#333" />
        </g>
      );
    default:
      return (
        <g fill="#e0233c">
          <path d="M30 16 L18 8 L18 24 Z M30 16 L42 8 L42 24 Z" />
          <circle cx="30" cy="16" r="4" />
        </g>
      );
  }
}

export function Avatar({ i = 0, size = 40, mood = 'happy', ring }: { i?: number; size?: number; mood?: 'happy' | 'shock' | 'smug'; ring?: string }) {
  const k = ((i % 8) + 8) % 8;
  return (
    <svg className="avatar" width={size} height={size} viewBox="0 0 60 60" style={ring ? { boxShadow: `0 0 0 2px #fff, 0 0 0 4px ${ring}` } : undefined} aria-hidden>
      <circle cx="30" cy="30" r="30" fill={BG[k]} />
      <circle cx="30" cy="35" r="15" fill={SKIN[k]} />
      <circle cx="21" cy="38" r="3" fill="#ff8fa3" opacity=".5" />
      <circle cx="39" cy="38" r="3" fill="#ff8fa3" opacity=".5" />
      {mood === 'shock' ? (
        <>
          <circle cx="24.5" cy="33" r="2.6" fill="#1b1d1a" />
          <circle cx="35.5" cy="33" r="2.6" fill="#1b1d1a" />
          <ellipse cx="30" cy="42" rx="3" ry="3.6" fill="#7a2230" />
        </>
      ) : (
        <>
          <ellipse cx="24.5" cy="33.5" rx="2" ry={mood === 'smug' ? 1 : 2.4} fill="#1b1d1a" />
          <ellipse cx="35.5" cy="33.5" rx="2" ry={mood === 'smug' ? 1 : 2.4} fill="#1b1d1a" />
          <path d={mood === 'smug' ? 'M25 41 Q31 44 36 40' : 'M25 40 Q30 45 35 40'} stroke="#7a2230" strokeWidth="2" fill="none" strokeLinecap="round" />
        </>
      )}
      <Hat k={k} />
    </svg>
  );
}

/** Official token logo (public/tokens), with the coloured letter disc as a fallback. */
export function Coin({ symbol, size = 30 }: { symbol: string; size?: number }) {
  const a = R.ASSETS.find((x) => x.symbol === symbol) ?? R.ASSETS[0];
  const [broken, setBroken] = useState(false);
  if (!broken)
    return (
      <img className="coin coin-img" src={`/tokens/${symbol.toLowerCase()}.png`} alt={symbol} width={size} height={size} style={{ width: size, height: size, boxShadow: `0 0 0 2px ${a.color}33` }} onError={() => setBroken(true)} />
    );
  return (
    <span className="coin" style={{ width: size, height: size, background: `radial-gradient(circle at 35% 30%, #fff8 0, transparent 45%), ${a.color}`, fontSize: size * (symbol.length > 4 ? 0.24 : 0.3) }}>
      {symbol}
    </span>
  );
}

// ───────── charts ─────────

/** Y range with a floor of ±0.25% so a flat price doesn't look like a cliff. */
function span(data: number[]): [number, number] {
  const lo = Math.min(...data);
  const hi = Math.max(...data);
  const mid = (lo + hi) / 2;
  const half = Math.max((hi - lo) / 2, Math.abs(mid) * 0.0025);
  return mid === 0 && hi === lo ? [lo - 1, hi + 1] : [mid - half, mid + half];
}

export function Ring({ value, size = 120, stroke = 12, color = 'var(--a-red)', track = '#f0ebe4', children }: { value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  const [v, setV] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setV(Math.max(0, Math.min(1, value))));
    return () => cancelAnimationFrame(t);
  }, [value]);
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeDasharray={C} strokeDashoffset={C * (1 - v)} transform={`rotate(-90 ${size / 2} ${size / 2})`} strokeLinecap="round" style={{ transition: 'stroke-dashoffset 1.2s cubic-bezier(.16,1,.3,1)' }} />
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}

export function Spark({ data, color, w = 120, h = 36, fill = true }: { data: number[]; color: string; w?: number; h?: number; fill?: boolean }) {
  const id = useId();
  if (data.length < 2) return <svg width={w} height={h} />;
  const [min, max] = span(data);
  const xy = data.map((v, i) => [(i / (data.length - 1)) * w, h - ((v - min) / (max - min || 1)) * (h - 4) - 2]);
  const line = xy.map((p) => p.join(',')).join(' ');
  return (
    <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="spark">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && <polygon points={`0,${h} ${line} ${w},${h}`} fill={`url(#${id})`} />}
      <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Line chart with a hover crosshair and value pill. */
export function LineChart({ data, color = 'var(--a-red)', h = 220, format = (v: number) => v.toFixed(2), labels }: { data: number[]; color?: string; h?: number; format?: (v: number) => string; labels?: string[] }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 600;
  if (data.length < 2) return <div className="empty-mini">Not enough data yet</div>;
  const [min, max] = span(data);
  const pad = (max - min || 1) * 0.12;
  const y = (v: number) => h - 24 - ((v - min + pad) / (max - min + 2 * pad)) * (h - 40);
  const x = (i: number) => (i / (data.length - 1)) * W;
  const line = data.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const hi = hover ?? data.length - 1;
  const onMove = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setHover(Math.max(0, Math.min(data.length - 1, Math.round(((e.clientX - r.left) / r.width) * (data.length - 1)))));
  };
  return (
    <div className="linechart" ref={box} onPointerMove={onMove} onPointerLeave={() => setHover(null)} style={{ height: h }}>
      <svg width="100%" height={h} viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity=".22" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((k) => (
          <line key={k} x1="0" x2={W} y1={16 + (h - 40) * k} y2={16 + (h - 40) * k} stroke="#efe9e1" strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
        ))}
        <polygon points={`0,${h - 24} ${line} ${W},${h - 24}`} fill={`url(#${id})`} />
        <polyline points={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="draw" />
        <line x1={x(hi)} x2={x(hi)} y1="8" y2={h - 24} stroke="#1b1d1a" strokeOpacity=".18" strokeDasharray="3 4" vectorEffect="non-scaling-stroke" />
      </svg>
      <span className="lc-dot" style={{ left: `${(hi / (data.length - 1)) * 100}%`, top: y(data[hi]), background: color }} />
      <span className="lc-pill" style={{ left: `${(hi / (data.length - 1)) * 100}%`, top: y(data[hi]) - 40 }}>
        {format(data[hi])}
        {labels?.[hi] && <small>{labels[hi]}</small>}
      </span>
    </div>
  );
}

/** Vertical bars with a highlighted max and hover value pill (the "meeting load" look). */
export function BarChart({ data, labels, color = '#b9a8ff', hot = 'var(--a-red)', h = 200, format = (v: number) => String(Math.round(v)) }: { data: number[]; labels: string[]; color?: string; hot?: string; h?: number; format?: (v: number) => string }) {
  const max = Math.max(1, ...data);
  const top = data.indexOf(Math.max(...data));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="barchart" style={{ height: h }}>
      {data.map((v, i) => {
        const on = hover === i || (hover === null && i === top && v > 0);
        return (
          <div key={i} className={`bc-col${on ? ' on' : ''}`} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)}>
            <span className="bc-val">{format(v)}</span>
            <div className="bc-track">
              <i style={{ height: `${Math.max(4, (v / max) * 100)}%`, ['--c' as string]: on ? hot : color }} />
            </div>
            <span className="bc-lab">{labels[i]}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Donut({ parts, size = 150, stroke = 22, children }: { parts: { v: number; color: string; label: string }[]; size?: number; stroke?: number; children?: ReactNode }) {
  const total = parts.reduce((a, p) => a + p.v, 0) || 1;
  const r = (size - stroke) / 2;
  const C = 2 * Math.PI * r;
  let acc = 0;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="ring donut" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#f0ebe4" strokeWidth={stroke} fill="none" />
        {parts.map((p, i) => {
          const len = (p.v / total) * C;
          const el = (
            <circle key={i} cx={size / 2} cy={size / 2} r={r} stroke={p.color} strokeWidth={hover === i ? stroke + 6 : stroke} fill="none" strokeDasharray={`${Math.max(0, len - 3)} ${C}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`} onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} style={{ transition: 'stroke-width .25s', cursor: 'pointer' }}>
              <title>{`${p.label}: ${Math.round((p.v / total) * 100)}%`}</title>
            </circle>
          );
          acc += len;
          return el;
        })}
      </svg>
      <div className="ring-in">{hover !== null ? <><b>{Math.round((parts[hover].v / total) * 100)}%</b><small>{parts[hover].label}</small></> : children}</div>
    </div>
  );
}

/** Playstyle radar. Values 0..1. */
export function Radar({ axes, values, size = 220, color = 'var(--a-red)' }: { axes: string[]; values: number[]; size?: number; color?: string }) {
  const c = size / 2;
  const r = size / 2 - 34;
  const pt = (i: number, k: number) => {
    const a = (i / axes.length) * Math.PI * 2 - Math.PI / 2;
    return [c + Math.cos(a) * r * k, c + Math.sin(a) * r * k];
  };
  const poly = (k: (i: number) => number) => axes.map((_, i) => pt(i, k(i)).join(',')).join(' ');
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="radar">
      {[0.33, 0.66, 1].map((k) => (
        <polygon key={k} points={poly(() => k)} fill="none" stroke="#ece5dc" />
      ))}
      {axes.map((_, i) => {
        const [x, y] = pt(i, 1);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke="#ece5dc" />;
      })}
      <polygon points={poly((i) => Math.max(0.06, values[i]))} fill={color} fillOpacity=".18" stroke={color} strokeWidth="2" className="radar-shape" />
      {axes.map((a, i) => {
        const [x, y] = pt(i, Math.max(0.06, values[i]));
        const [lx, ly] = pt(i, 1.22);
        return (
          <g key={a}>
            <circle cx={x} cy={y} r="4" fill="#fff" stroke={color} strokeWidth="2" />
            <text x={lx} y={ly + 4} textAnchor="middle" fontSize="11" fontWeight="600" fill="#6d665e">
              {a}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/** GitHub-style grid of games per day for the last N weeks. */
export function Heat({ days, weeks = 12 }: { days: Record<string, number>; weeks?: number }) {
  const cells: { k: string; n: number; d: Date }[] = [];
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setDate(end.getDate() - ((end.getDay() + 6) % 7) - (weeks - 1) * 7);
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push({ k, n: d > end ? -1 : days[k] ?? 0, d });
  }
  const lvl = (n: number) => (n < 0 ? 'f' : n === 0 ? '0' : n < 2 ? '1' : n < 4 ? '2' : n < 7 ? '3' : '4');
  return (
    <div className="heat" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
      {cells.map((c) => (
        <i key={c.k} className={`h${lvl(c.n)}`} data-tip={c.n >= 0 ? `${c.n} game${c.n === 1 ? '' : 's'} · ${c.d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : undefined} />
      ))}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon: string; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="a-empty">
      <span><Glyph v={icon} /></span>
      <b>{title}</b>
      <p>{text}</p>
      {action}
    </div>
  );
}
