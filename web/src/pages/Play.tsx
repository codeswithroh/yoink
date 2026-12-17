import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import * as R from '../game/rules';
import { EMOJI, SEAT_COLORS, startTicker, useGame } from '../game/store';
import { initAudio, isMuted, setMuted } from '../audio/sfx';

const Scene = lazy(() => import('../scene/Scene'));

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: !hasWebGL() };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="loading no-gl">
          <b>3D table needs WebGL</b>
          <span>Turn on hardware acceleration in your browser settings, then reload. The game still runs below.</span>
        </div>
      );
    return this.props.children;
  }
}

function Clock() {
  const room = useGame((s) => s.room);
  const beat = useGame((s) => s.beat);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, []);
  const total = 15000;
  const left = beat ? total : Math.max(0, room.turnDeadline - now);
  const k = Math.min(1, left / total);
  const C = 2 * Math.PI * 22;
  const urgent = left < 5000 && !beat;
  return (
    <svg width="56" height="56" viewBox="0 0 56 56" className={urgent ? 'clock urgent' : 'clock'}>
      <circle cx="28" cy="28" r="22" stroke="rgba(255,255,255,.15)" strokeWidth="5" fill="none" />
      <circle cx="28" cy="28" r="22" stroke={urgent ? '#ff4d6d' : '#ffd166'} strokeWidth="5" fill="none" strokeDasharray={C} strokeDashoffset={C * (1 - k)} transform="rotate(-90 28 28)" strokeLinecap="round" />
      <text x="28" y="34" textAnchor="middle" fontSize="17" fontWeight="800" fill="#fff">
        {Math.ceil(left / 1000)}
      </text>
    </svg>
  );
}

function Banner() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  if (room.status !== 'live') return null;
  const mine = room.actor === me;
  const color = SEAT_COLORS[room.actor % SEAT_COLORS.length];
  const forbidden = room.forbidden !== R.NONE && mine ? room.names[room.owner[room.forbidden]] : null;
  return (
    <div className="banner" key={`${room.actor}-${room.ev.seq}`}>
      <Clock />
      <div>
        <div className="banner-title" style={{ color: mine ? '#ffd166' : color }}>
          {beat?.kind === 'pick' ? 'Unwrapping…' : beat?.kind === 'yoink' ? 'YOINK!' : mine ? 'Your turn' : `${room.names[room.actor]}'s turn`}
        </div>
        <div className="banner-sub">{mine && !beat ? (forbidden ? `Open a box or yoink · not back from ${forbidden}` : 'Open a box or yoink a gift') : `${room.seatCount - room.openedCount} sealed`}</div>
      </div>
    </div>
  );
}

function Leaderboard() {
  const room = useGame((s) => s.room);
  const prices = useGame((s) => s.prices);
  const me = useGame((s) => s.me);
  const rows = Array.from({ length: room.seatCount }, (_, s) => {
    const b = R.giftOf(room, s);
    return { s, v: b >= 0 ? R.valueOf(room, b, prices) : 0, sym: b >= 0 ? R.assetOf(room.asset[b]).symbol : '—' };
  }).sort((a, b) => b.v - a.v);
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (
    <div className="board">
      {rows.map((r, i) => (
        <div key={r.s} className={`board-row ${r.s === me ? 'me' : ''}`} style={{ order: i }}>
          <span className="dot" style={{ background: SEAT_COLORS[r.s % SEAT_COLORS.length] }} />
          <span className="board-name">{r.s === me ? 'You' : room.names[r.s]}</span>
          <span className="board-bar">
            <i style={{ width: `${(r.v / max) * 100}%`, background: SEAT_COLORS[r.s % SEAT_COLORS.length] }} />
          </span>
          <span className="board-sym">{r.sym}</span>
          <span className="board-usd">{r.v ? `$${r.v.toFixed(2)}` : '—'}</span>
        </div>
      ))}
    </div>
  );
}

function SealedChip() {
  const room = useGame((s) => s.room);
  const prices = useGame((s) => s.prices);
  const hidden = useGame((s) => s.hidden);
  if (room.status !== 'live') return null;
  const sealed = room.seatCount - room.openedCount;
  const avg = R.sealedAverage(room, prices);
  const grailOut = hidden ? room.owner[hidden.grail] === R.NONE : true;
  return (
    <div className="chips">
      <span className="chip">
        Sealed <b>{sealed}</b> · avg <b>${avg.toFixed(2)}</b>
      </span>
      {grailOut && sealed > 0 && <span className="chip chip-gold">Grail still sealed</span>}
    </div>
  );
}

function ActionBar() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const selected = useGame((s) => s.selected);
  const beat = useGame((s) => s.beat);
  const prices = useGame((s) => s.prices);
  const act = useGame((s) => s.act);
  const emote = useGame((s) => s.emote);
  const mine = room.status === 'live' && room.actor === me && !beat;
  let label = mine ? 'Tap a box or a gift' : 'Waiting…';
  if (mine && selected >= 0) {
    label = R.isSealed(room, selected) ? `Open box ${selected + 1}` : `Yoink ${R.assetOf(room.asset[selected]).symbol} · $${R.valueOf(room, selected, prices).toFixed(2)}`;
  }
  return (
    <div className="actionbar">
      <div className="emotes">
        {(Object.keys(EMOJI) as (keyof typeof EMOJI)[]).map((k) => (
          <button key={k} onClick={() => emote(k)} aria-label={k}>
            {EMOJI[k]}
          </button>
        ))}
      </div>
      {room.status === 'live' && (
        <button className={`cta ${mine && selected >= 0 ? (R.isSealed(room, selected) ? 'cta-open' : 'cta-yoink') : mine ? 'cta-idle cta-prompt' : 'cta-idle'}`} disabled={!mine || selected < 0} onClick={() => act(selected)}>
          {label}
        </button>
      )}
    </div>
  );
}

function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

const short = (k: string) => `${k.slice(0, 4)}…${k.slice(-4)}`;
const TEE_EXPLORER = (sig: string) =>
  `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent('https://devnet-tee.magicblock.app')}`;

/** Lobby, deal and connection state for an on-chain table. */
function ChainPanel() {
  const chain = useGame((s) => s.chain);
  const room = useGame((s) => s.room);
  const roomId = useGame((s) => s.roomId);
  const me = useGame((s) => s.me);
  const addBot = useGame((s) => s.addBot);
  const join = useGame((s) => s.joinChain);
  const [now, setNow] = useState(Date.now());
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const invite = async () => {
    const url = `${location.origin}/play?room=${roomId}`;
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: 'YOINK', text: 'Sit down at my YOINK table', url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  if (!chain) return null;
  if (room.status === 'live' || room.status === 'ended') {
    return chain.lastSig ? (
      <a className="chain-chip" href={TEE_EXPLORER(chain.lastSig)} target="_blank" rel="noreferrer">
        <i /> TEE rollup · last tx ↗
      </a>
    ) : (
      <div className="chain-chip">
        <i /> TEE rollup · {short(chain.wallet)}
      </div>
    );
  }
  const lobbyLeft = Math.max(0, Math.ceil((chain.lobbyDeadline - now) / 1000));
  const status =
    chain.phase === 'error'
      ? chain.error
      : chain.phase === 'connecting'
        ? 'Signing in to the TEE rollup…'
        : chain.phase === 'joining'
          ? 'Taking a seat…'
          : room.status === 'drawing'
            ? now - chain.drawRequested > 8000
              ? 'VRF is slow, dealing from TEE entropy…'
              : 'MagicBlock VRF is dealing the boxes…'
            : room.seatCount < 2
              ? lobbyLeft > 2
                ? `Invite a friend · a bot sits in ${lobbyLeft - 2}s`
                : 'A bot is sitting down…'
              : lobbyLeft > 0
                ? `Deal in ${lobbyLeft}s`
                : 'Dealing…';
  return (
    <div className="gate chain-gate">
      <div className="gate-card">
        <div className="gate-title">Table {roomId} · on chain</div>
        <div className={`chain-status ${chain.phase === 'error' ? 'bad' : ''}`}>{status}</div>
        <ul className="chain-seats">
          {Array.from({ length: R.MAX_SEATS }, (_, i) => (
            <li key={i} className={i < room.seatCount ? 'on' : ''} style={{ borderColor: i < room.seatCount ? SEAT_COLORS[i] : undefined }}>
              {i < room.seatCount ? (i === me ? 'You' : room.names[i]) : 'open'}
            </li>
          ))}
        </ul>
        <div className="results-actions">
          {chain.phase === 'error' ? (
            <button className="cta cta-open" onClick={() => join(roomId)}>
              Retry
            </button>
          ) : (
            <>
              <button className="btn-ghost" onClick={invite}>
                {copied ? 'Link copied ✓' : 'Invite a friend'}
              </button>
              <button className="btn-ghost" disabled={room.status !== 'lobby' || room.seatCount >= R.MAX_SEATS} onClick={() => addBot()}>
                + Add a bot
              </button>
            </>
          )}
        </div>
        <div className="gate-hint">
          Burner wallet {short(chain.wallet)} · boxes sealed in a TEE{chain.lastSig && (
            <>
              {' · '}
              <a href={TEE_EXPLORER(chain.lastSig)} target="_blank" rel="noreferrer">last tx ↗</a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Claim() {
  const chain = useGame((s) => s.chain);
  const claim = useGame((s) => s.claimGift);
  const me = useGame((s) => s.me);
  if (!chain || me < 0) return null;
  const c = chain.claim;
  if (c?.phase === 'done')
    return (
      <div className="claimed">
        <span className="claimed-icon">🪙</span>
        <div>
          <b>{c.text}</b>
          <small>minted to {short(chain.wallet)} on Solana devnet</small>
        </div>
        <a href={`https://explorer.solana.com/tx/${c.sig}?cluster=devnet`} target="_blank" rel="noreferrer">
          View ↗
        </a>
      </div>
    );
  return (
    <div className="claim">
      <button className="cta cta-open" disabled={c?.phase === 'working'} onClick={() => claim()}>
        {c?.phase === 'working' ? c.text : 'Claim gift on Solana'}
      </button>
      {c?.phase === 'error' && <div className="chain-status bad">{c.text}</div>}
    </div>
  );
}

function Results() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const mode = useGame((s) => s.mode);
  const roomId = useGame((s) => s.roomId);
  const verify = useGame((s) => s.verify);
  const rng = useGame((s) => s.chain?.rng);
  const startPractice = useGame((s) => s.startPractice);
  const joinChain = useGame((s) => s.joinChain);
  const start = (n: number) => (mode === 'chain' ? joinChain(roomId) : startPractice(n));
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (room.status !== 'ended') return setShow(false);
    const id = setTimeout(() => setShow(true), 3200);
    return () => clearTimeout(id);
  }, [room.status]);
  if (!show) return null;
  const rows = Array.from({ length: room.seatCount }, (_, s) => ({ s, v: room.finalUsd[s] / 1e6, b: R.giftOf(room, s) })).sort((a, b) => b.v - a.v);
  const robbed = [...Array(room.seatCount).keys()].map((s) => ({ s, n: 0 }));
  void robbed;
  const won = room.winner === me;
  const myV = me >= 0 ? room.finalUsd[me] / 1e6 : 0;
  return (
    <div className="results">
      <div className="results-card">
        <div className="results-head">{won ? 'You took the best gift' : `${room.names[room.winner]} took the best gift`}</div>
        {me >= 0 && <div className="results-big">
          ${myV.toFixed(2)} <span className={myV >= 5 ? 'up' : 'down'}>{myV >= 5 ? '+' : ''}{(((myV - 5) / 5) * 100).toFixed(0)}% vs $5 seat</span>
        </div>}
        <ol className="results-list">
          {rows.map((r, i) => (
            <li key={r.s} className={r.s === me ? 'me' : ''}>
              <span>{i === 0 ? '👑' : i + 1}</span>
              <span>{r.s === me ? 'You' : room.names[r.s]}</span>
              <span style={{ color: R.assetOf(room.asset[r.b]).color }}>{R.assetOf(room.asset[r.b]).symbol}</span>
              <b>${r.v.toFixed(2)}</b>
            </li>
          ))}
        </ol>
        {verify && (
          <div className={`verify ${verify.ok ? 'ok' : 'bad'}`}>
            <div>{verify.ok ? '✓ Every box re-derived from the published randomness matches the commitment posted before the first box opened.' : '✕ Commitment mismatch'}</div>
            <code>
              {mode === 'chain' ? (rng === 'tee' ? 'dealt from TEE entropy (VRF timed out) · ' : 'dealt by MagicBlock VRF · ') : ''}
              commit {verify.commitment.slice(0, 16)}… · rand {verify.randomness.slice(0, 16)}…
            </code>
          </div>
        )}
        {mode === 'chain' && <Claim />}
        <div className="results-actions">
          <button className="cta cta-open" onClick={() => start(room.seatCount)}>
            Play again
          </button>
          <Link className="btn-ghost" to="/app">
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Play() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const mode = useGame((s) => s.mode);
  const start = useGame((s) => s.startPractice);
  const joinChain = useGame((s) => s.joinChain);
  const leave = useGame((s) => s.leave);
  const [muted, setM] = useState(isMuted());
  const [armed, setArmed] = useState(false);
  const players = Number(params.get('players') || 5);
  const roomParam = params.get('room');
  const auto = roomParam === 'auto';
  const chainRoom = roomParam === null ? -1 : auto ? 0 : Number(roomParam);
  const [gateError, setGateError] = useState('');

  useEffect(() => {
    startTicker();
    return () => leave();
  }, [leave]);

  const begin = () => {
    initAudio();
    setArmed(true);
    if (auto) {
      void import('../chain/useRooms')
        .then(({ pickRoom }) => pickRoom())
        .then((id) => {
          nav(`/play?room=${id}`, { replace: true });
          return joinChain(id);
        })
        .catch((e) => {
          setArmed(false);
          setGateError(String(e?.message ?? e));
        });
    } else if (chainRoom >= 0) void joinChain(chainRoom);
    else start(players);
  };

  return (
    <div className="play">
      <div className="canvas-wrap">
        <SceneBoundary>
          <Suspense fallback={<div className="loading">Setting the table…</div>}>
            <Scene />
          </Suspense>
        </SceneBoundary>
      </div>
      <div className="hud-top">
        <button className="icon-btn" onClick={() => nav('/app')} aria-label="Back to dashboard">
          ←
        </button>
        <Banner />
        <button
          className="icon-btn"
          onClick={() => {
            setMuted(!muted);
            setM(!muted);
          }}
          aria-label="Mute"
        >
          {muted ? '🔇' : '🔊'}
        </button>
      </div>
      {mode !== 'idle' && <Leaderboard />}
      {mode === 'chain' && <ChainPanel />}
      <SealedChip />
      <ActionBar />
      <Toasts />
      <Results />
      {!armed && mode === 'idle' && (
        <div className="gate" onClick={begin}>
          <div className="gate-card">
            {chainRoom >= 0 ? (
              <>
                <div className="gate-title">{auto ? 'Quick play' : `Table ${chainRoom}`} · on chain</div>
                <div className="gate-sub">Real players, boxes dealt by MagicBlock VRF and sealed in a TEE rollup. A burner wallet is made for you.</div>
              </>
            ) : (
              <>
                <div className="gate-title">Practice table · {players} seats</div>
                <div className="gate-sub">You vs {players - 1} bots. Same rules and same deal math as the on-chain game.</div>
              </>
            )}
            <ol className="rules">
              <li>
                <span>🎁</span>
                <div>
                  <b>Open a box</b> to get a random crypto gift worth about $5.
                </div>
              </li>
              <li>
                <span>🫳</span>
                <div>
                  <b>Or yoink</b> someone's gift. They go next, and can't take it straight back.
                </div>
              </li>
              <li>
                <span>📈</span>
                <div>
                  Prices move live. <b>Biggest gift at the bell wins.</b> A gift locks after 2 yoinks.
                </div>
              </li>
            </ol>
            {gateError && <div className="chain-status bad">{gateError}</div>}
            <button className="cta cta-open">Sit down</button>
            <div className="gate-hint">Drag to orbit · scroll or pinch to zoom · tap twice to act</div>
          </div>
        </div>
      )}
    </div>
  );
}
