import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import * as R from '../game/rules';
import { startTicker, useGame } from '../game/store';
import { useChainRooms, useMyGifts } from '../chain/useRooms';

const NAV = [
  { id: 'play', label: 'Play', icon: '🎁' },
  { id: 'market', label: 'Market', icon: '📈' },
  { id: 'history', label: 'History', icon: '🕘' },
  { id: 'fair', label: 'Fairness', icon: '🔐' },
];

function Spark({ data, color, w = 120, h = 34 }: { data: number[]; color: string; w?: number; h?: number }) {
  const min = Math.min(...data);
  const max = Math.max(...data);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * (h - 4) - 2}`).join(' ');
  return (
    <svg height={h} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="spark">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Ring({ value, label, color }: { value: number; label: string; color: string }) {
  const C = 2 * Math.PI * 42;
  return (
    <svg width="110" height="110" viewBox="0 0 110 110">
      <circle cx="55" cy="55" r="42" stroke="#eef0f4" strokeWidth="12" fill="none" />
      <circle cx="55" cy="55" r="42" stroke={color} strokeWidth="12" fill="none" strokeDasharray={C} strokeDashoffset={C * (1 - value)} transform="rotate(-90 55 55)" strokeLinecap="round" />
      <text x="55" y="58" textAnchor="middle" fontSize="20" fontWeight="800" fill="#141824">
        {Math.round(value * 100)}%
      </text>
      <text x="55" y="76" textAnchor="middle" fontSize="10" fill="#7a8194">
        {label}
      </text>
    </svg>
  );
}

function Bars({ data }: { data: { usd: number; won: boolean }[] }) {
  const max = Math.max(10, ...data.map((d) => d.usd));
  if (!data.length) return <div className="empty">No games yet. Your gift values show up here.</div>;
  return (
    <div className="bars">
      {data.map((d, i) => (
        <div key={i} className="bar-col" title={`$${d.usd.toFixed(2)}`}>
          <i style={{ height: `${(d.usd / max) * 100}%`, background: d.won ? '#ffb703' : d.usd >= 5 ? '#34c38f' : '#f1556c' }} />
        </div>
      ))}
      <div className="bar-line" style={{ bottom: `${(5 / max) * 100}%` }}>
        <span>$5 seat</span>
      </div>
    </div>
  );
}

const ROOM_STATUS = {
  lobby: { label: 'open', cls: 'live' },
  drawing: { label: 'dealing', cls: 'warn' },
  live: { label: 'in play', cls: 'warn' },
  ended: { label: 'results', cls: '' },
} as const;

function MyGifts() {
  const state = useMyGifts();
  const prices = useGame((s) => s.prices);
  const gifts = state?.gifts ?? [];
  const total = gifts.reduce((a, g) => a + g.amount * (prices[R.ASSETS.findIndex((x) => x.symbol === g.symbol)] || 0), 0);
  return (
    <div className="card span2">
      <div className="card-h">
        <b>Your gifts</b>
        {state && (
          <a className="muted small-link" href={`https://explorer.solana.com/address/${state.wallet}/tokens?cluster=devnet`} target="_blank" rel="noreferrer">
            {state.wallet.slice(0, 4)}…{state.wallet.slice(-4)} ↗
          </a>
        )}
      </div>
      {gifts.length === 0 ? (
        <div className="empty">
          <span>🎁</span>
          <div>Win or keep a gift on chain and claim it. The tokens land here.</div>
        </div>
      ) : (
        <>
          <div className="gifts-total">
            ${total.toFixed(2)} <small>at live prices</small>
          </div>
          <div className="gift-chips">
            {gifts.map((g) => {
              const a = R.ASSETS.find((x) => x.symbol === g.symbol)!;
              return (
                <span key={g.mint} className="gift-chip" style={{ borderColor: a.color }}>
                  <i style={{ background: a.color }} />
                  {g.amount >= 1000 ? g.amount.toLocaleString('en-US', { maximumFractionDigits: 0 }) : g.amount.toPrecision(3)} {g.symbol}
                </span>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function ChainRooms() {
  const state = useChainRooms();
  const nav = useNavigate();
  const now = Date.now();
  return (
    <div className="card span2">
      <div className="card-h">
        <b>On-chain tables</b>
        <span className={`chip-status ${state.phase === 'ready' ? 'live' : state.phase === 'error' ? 'bad' : ''}`}>
          {state.phase === 'ready' ? 'TEE rollup' : state.phase === 'error' ? 'offline' : 'connecting'}
        </span>
      </div>
      {state.phase === 'error' && <div className="muted small">Could not reach the rollup: {state.error}</div>}
      {state.phase === 'loading' && <div className="muted small">Signing in to MagicBlock's TEE…</div>}
      {state.phase === 'ready' && (
        <table className="tbl">
          <thead>
            <tr>
              <th>Table</th>
              <th>Seats</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {state.rooms.map((r, i) => {
              // A finished table reopens as soon as someone sits down after the results screen.
              const open = r && (r.status === 'lobby' || (r.status === 'ended' && now > r.endedTs + 12_000)) && (r.status !== 'lobby' || r.seatCount < R.MAX_SEATS);
              const st = r ? ROOM_STATUS[r.status] : null;
              return (
                <tr key={i}>
                  <td>Table {i}</td>
                  <td>
                    {r ? (
                      <span className="seat-dots">
                        {Array.from({ length: R.MAX_SEATS }, (_, k) => (
                          <i key={k} className={r.status !== 'ended' && k < r.seatCount ? 'on' : ''} />
                        ))}
                      </span>
                    ) : (
                      '–'
                    )}
                  </td>
                  <td>{st ? <span className={`chip-status ${st.cls}`}>{st.label}{r!.status === 'live' ? ` · ${r!.seatCount - r!.openedCount} sealed` : ''}</span> : <span className="chip-status">not set up</span>}</td>
                  <td>
                    {r && (
                      <button className="btn-mini" onClick={() => nav(`/play?room=${i}`)}>
                        {open ? 'Join' : 'Watch'}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

export default function Dashboard() {
  const stats = useGame((s) => s.stats);
  const prices = useGame((s) => s.prices);
  const history = useGame((s) => s.history);
  const source = useGame((s) => s.priceSource);
  const name = useGame((s) => s.name);
  const setName = useGame((s) => s.setName);
  const [players, setPlayers] = useState(5);
  const nav = useNavigate();
  useEffect(() => startTicker(), []);

  const winRate = stats.games ? stats.wins / stats.games : 0;
  const avg = stats.history.length ? stats.history.reduce((a, h) => a + h.usd, 0) / stats.history.length : 0;
  const movers = R.ASSETS.map((a, i) => ({ a, i, ch: prices[i] / history[i][0] - 1 })).sort((x, y) => Math.abs(y.ch) - Math.abs(x.ch));

  return (
    <div className="dash">
      <aside className="side">
        <Link to="/" className="logo dark">
          YOINK
        </Link>
        <nav>
          {NAV.map((n) => (
            <a key={n.id} href={`#${n.id}`}>
              <span>{n.icon}</span>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="side-foot">
          <span className="chip-status live">● devnet</span>
          <NavLink to="/">About</NavLink>
        </div>
      </aside>

      <main className="main">
        <header className="top">
          <div>
            <div className="top-title">{name ? `Hi, ${name}` : 'Dashboard'}</div>
            <div className="top-sub">Practice tables run in your browser. On-chain tables run on MagicBlock's devnet TEE.</div>
          </div>
          <input className="name-input" placeholder="Your name" maxLength={12} value={name} onChange={(e) => setName(e.target.value.replace(/[^\w .-]/g, ''))} />
        </header>

        <section className="grid" id="play">
          <div className="card stat accent">
            <span>Games</span>
            <b>{stats.games}</b>
            <small>{stats.wins} won</small>
          </div>
          <div className="card stat">
            <span>Best gift</span>
            <b>${stats.bestUsd.toFixed(2)}</b>
            <small>avg ${avg.toFixed(2)}</small>
          </div>
          <div className="card stat">
            <span>Yoinks made</span>
            <b>{stats.yoinks}</b>
            <small>taken from you: {stats.yoinked}</small>
          </div>
          <div className="card ring-card">
            <Ring value={winRate} label="win rate" color="#6c5ce7" />
          </div>

          <div className="card span2 play-card">
            <div className="card-h">
              <b>Play</b>
              <span className="chip-status live">devnet · free</span>
            </div>
            <button className="btn-primary btn-hero" onClick={() => nav('/play?room=auto')}>
              Quick play on chain
            </button>
            <div className="play-facts">
              <span>🎲 VRF deal</span>
              <span>🔒 boxes sealed in a TEE</span>
              <span>🪙 keep your gift</span>
            </div>
            <div className="play-or">
              <i />
              <span>or practice vs bots</span>
              <i />
            </div>
            <div className="seat-pick">
              {[3, 4, 5, 6, 8].map((n) => (
                <button key={n} className={n === players ? 'on' : ''} onClick={() => setPlayers(n)}>
                  {n}
                </button>
              ))}
              <button className="btn-ghost btn-practice" onClick={() => nav(`/play?players=${players}`)}>
                Practice
              </button>
            </div>
          </div>

          <ChainRooms />
          <MyGifts />

          <div className="card span2" id="market">
            <div className="card-h">
              <b>What could be in a box</b>
              <span className="muted legend-degen">
                <i className="degen-dot" /> degen · {source === 'oracle' ? 'live oracle' : 'simulated'}
              </span>
            </div>
            <div className="market">
              {R.ASSETS.map((a, i) => {
                const ch = prices[i] / history[i][0] - 1;
                return (
                  <div key={a.symbol} className="mkt-row">
                    <span className="mkt-sym" style={{ background: a.color }} title={a.degen ? 'Degen token: swings about 3x more than SOL or BTC' : a.name}>
                      {a.symbol}
                      {a.degen && <i className="degen-dot" />}
                    </span>
                    <Spark data={history[i]} color={ch >= 0 ? '#34c38f' : '#f1556c'} />
                    <span className={ch >= 0 ? 'up' : 'down'}>
                      {ch >= 0 ? '+' : ''}
                      {(ch * 100).toFixed(2)}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card span2" id="history">
            <div className="card-h">
              <b>Your last games</b>
              <span className="muted">gift value at the final bell</span>
            </div>
            <Bars data={stats.history.slice(-20)} />
            <div className="legend">
              <span>
                <i style={{ background: '#ffb703' }} /> won
              </span>
              <span>
                <i style={{ background: '#34c38f' }} /> above $5
              </span>
              <span>
                <i style={{ background: '#f1556c' }} /> below $5
              </span>
            </div>
          </div>

          <div className="card span2">
            <div className="card-h">
              <b>Biggest movers</b>
              <span className="muted">yoink these late</span>
            </div>
            <ol className="movers">
              {movers.slice(0, 4).map((m) => (
                <li key={m.a.symbol}>
                  <span style={{ color: m.a.color }}>{m.a.symbol}</span>
                  <span className="mover-bar">
                    <i style={{ width: `${Math.min(100, Math.abs(m.ch) * 4000)}%`, background: m.ch >= 0 ? '#34c38f' : '#f1556c' }} />
                  </span>
                  <b className={m.ch >= 0 ? 'up' : 'down'}>{(m.ch * 100).toFixed(2)}%</b>
                </li>
              ))}
            </ol>
          </div>

          <div className="card span2" id="fair">
            <div className="card-h">
              <b>Fairness</b>
              <span className="chip-status live">checked every game</span>
            </div>
            <ol className="timeline">
              <li>
                <b>VRF fills boxes</b>
                <span>MagicBlock VRF</span>
              </li>
              <li>
                <b>Hash posted</b>
                <span>before box 1 opens</span>
              </li>
              <li>
                <b>Pick → unwrap</b>
                <span>next slot, no peeking</span>
              </li>
              <li>
                <b>Randomness published</b>
                <span>browser re-derives all boxes</span>
              </li>
            </ol>
          </div>
        </section>
      </main>
    </div>
  );
}
