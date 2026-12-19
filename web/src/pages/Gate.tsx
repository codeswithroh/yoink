// Opening screen for /play: the live room orbits behind a title card that shows who you're about to play.
import { useProgress } from '@react-three/drei';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BOT_NAMES, SEAT_COLORS } from '../game/store';

type Props = {
  players: number;
  chainRoom: number;
  auto: boolean;
  error: string;
  leaving: boolean;
  onBegin: (bots: string[]) => void;
  onGone: () => void;
};

const STEPS = [
  { n: 'i', t: 'Open', d: 'A sealed box holds a real token worth about $5.' },
  { n: 'ii', t: 'Yoink', d: "Take anyone's gift instead. They play next." },
  { n: 'iii', t: 'Last call', d: 'All boxes open? Everyone gets one swap. Then the bell.' },
];
const CHAIN_LAST = { n: 'iii', t: 'Hold', d: 'Prices move live. Biggest gift at the bell wins.' };

export default function Gate({ players, chainRoom, auto, error, leaving, onBegin, onGone }: Props) {
  const chain = chainRoom >= 0;
  const bots = useMemo(() => [...BOT_NAMES].sort(() => Math.random() - 0.5).slice(0, Math.max(1, players - 1)), [players]);
  const { progress, active } = useProgress();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!active && progress >= 100) setReady(true);
    const t = setTimeout(() => setReady(true), 9000);
    return () => clearTimeout(t);
  }, [active, progress]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !leaving) onBegin(bots);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [bots, leaving, onBegin]);

  const seats = chain ? [] : ['You', ...bots];
  const pct = Math.round(ready ? 100 : progress);

  return (
    <div className={`og ${leaving ? 'og-out' : ''}`} onAnimationEnd={(e) => e.target === e.currentTarget && leaving && onGone()}>
      <div className="og-shade" />
      <div className="og-body">
        <div className="og-eyebrow og-in" style={{ ['--d' as string]: '0ms' }}>
          <i className="og-dot" />
          {chain ? (auto ? 'Quick play · on chain' : `Table ${chainRoom} · on chain`) : `Practice table · ${players} seats · free`}
        </div>

        <h1 className="og-word" aria-label="Yoink">
          {'Yoink'.split('').map((c, i) => (
            <span key={i} style={{ ['--d' as string]: `${120 + i * 70}ms` }}>
              {c}
            </span>
          ))}
          <em className="og-scrawl og-in" style={{ ['--d' as string]: '700ms' }}>
            the gift swap where{' '}
            <br />
            stealing is the point
            <svg viewBox="0 0 80 40" aria-hidden>
              <path d="M4 6 C 30 4, 52 14, 68 32" />
              <path d="M58 30 L 69 33 L 70 21" />
            </svg>
          </em>
        </h1>

        <p className="og-lead og-in" style={{ ['--d' as string]: '450ms' }}>
          {chain
            ? 'Real players. Boxes dealt by MagicBlock VRF and sealed in a TEE rollup. We make you a burner wallet, no extension needed.'
            : 'Open a gift or steal one. When the bell rings, the biggest gift at the table wins.'}
        </p>

        <ol className="og-steps">
          {(chain ? [STEPS[0], STEPS[1], CHAIN_LAST] : STEPS).map((s, i) => (
            <li key={s.t} className="og-in" style={{ ['--d' as string]: `${560 + i * 90}ms` }}>
              <span>{s.n}.</span>
              <b>{s.t}</b>
              <p>{s.d}</p>
            </li>
          ))}
        </ol>

        {seats.length > 0 && (
          <div className="og-table og-in" style={{ ['--d' as string]: '860ms' }}>
            <div className="og-faces">
              {seats.map((n, i) => (
                <div key={n} className={`og-face ${i === 0 ? 'me' : ''}`} style={{ ['--c' as string]: SEAT_COLORS[i % SEAT_COLORS.length], ['--d' as string]: `${900 + i * 80}ms` }}>
                  {i === 0 ? '★' : n[0]}
                </div>
              ))}
            </div>
            <div className="og-who">
              <b>Tonight:</b> you vs {bots.slice(0, -1).join(', ')}
              {bots.length > 1 ? ' and ' : ''}
              {bots[bots.length - 1]}
            </div>
          </div>
        )}

        {error && <div className="chain-status bad">{error}</div>}

        <div className="og-cta-row og-in" style={{ ['--d' as string]: '980ms' }}>
          <button className="og-cta" onClick={() => !leaving && onBegin(bots)} disabled={leaving}>
            <span>{ready ? 'Take your seat' : 'Setting the table…'}</span>
            <kbd>↵</kbd>
            <i className="og-bar" style={{ width: `${pct}%`, opacity: ready ? 0 : 1 }} />
          </button>
          {!chain ? (
            <Link className="og-alt" to="/play?room=auto" reloadDocument>
              Play for real, on chain →
            </Link>
          ) : (
            <Link className="og-alt" to="/play" reloadDocument>
              Practice with bots first →
            </Link>
          )}
        </div>

        <div className="og-foot og-in" style={{ ['--d' as string]: '1100ms' }}>
          Sound on · tap a player to throw a snowball · prices are live
        </div>
      </div>
    </div>
  );
}
