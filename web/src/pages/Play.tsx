import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Gate from './Gate';
import * as Daily from '../game/daily';
import * as R from '../game/rules';
import { EMOJI, SEAT_COLORS, startTicker, useGame } from '../game/store';
import { initAudio, isMuted, setMuted } from '../audio/sfx';
import { Coach, Floats, Keys, Predict, Rewards, Splat, TurnSplash, Finale, YoinkedSplash, DailyCard, LastCallSplash } from './PlayHud';
import { Glyph } from './app/Glyph';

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
  const last = room.phase === 'last';
  return (
    <div className={`banner ${last ? 'banner-last' : ''}`} key={`${room.actor}-${room.ev.seq}`}>
      <Clock />
      <div>
        <div className="banner-title" style={{ color: mine ? '#ffd166' : color }}>
          {beat?.kind === 'pick' ? 'Unwrapping…' : beat?.kind === 'yoink' ? (last ? 'SWAP!' : 'YOINK!') : last ? (room.actor === R.NONE ? 'The bell!' : mine ? 'Last call: you' : `Last call: ${room.names[room.actor]}`) : mine ? 'Your turn' : `${room.names[room.actor]}'s turn`}
        </div>
        <div className="banner-sub">
          {last
            ? room.actor === R.NONE
              ? 'Ringing the bell at live prices…'
              : mine && !beat
              ? 'Swap for any unlocked gift, or keep yours'
              : `${room.seatCount - room.nextPtr + 1} swap${room.seatCount - room.nextPtr + 1 === 1 ? '' : 's'} left before the bell`
            : mine && !beat
              ? forbidden
                ? `Open a box or yoink · not back from ${forbidden}`
                : 'Open a box or yoink a gift'
              : `${room.seatCount - room.openedCount} sealed`}
        </div>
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
  const emote = useGame((s) => s.emote);
  return (
    <div className="actionbar">
      <div className="emotes">
        {(Object.keys(EMOJI) as (keyof typeof EMOJI)[]).map((k) => (
          <button key={k} onClick={() => emote(k)} aria-label={k} data-tip={`React ${EMOJI[k]}`}>
            {EMOJI[k]}
          </button>
        ))}
      </div>
      <div className="hud-center">
        <Coach />
        <Predict />
      </div>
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
        <span className="claimed-icon"><img src={`/tokens/${(c.text.split(' ').pop() ?? 'sol').toLowerCase()}.png`} alt="" width={36} height={36} style={{ borderRadius: '50%' }} /></span>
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

/** Every transaction behind this game, each with an explorer link. */
function Receipts() {
  const txs = useGame((s) => s.chain?.txs);
  if (!txs?.length) return null;
  return (
    <details className="receipts">
      <summary>
        On-chain receipts <span>{txs.length} transactions</span>
      </summary>
      <ol>
        {txs.map((t) => (
          <li key={t.sig}>
            <b>{t.label}</b>
            <span className={`rc-where ${t.where}`}>{t.where === 'tee' ? 'TEE rollup' : 'Solana'}</span>
            <a href={t.where === 'tee' ? TEE_EXPLORER(t.sig) : `https://explorer.solana.com/tx/${t.sig}?cluster=devnet`} target="_blank" rel="noreferrer">
              {short(t.sig)} ↗
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}

function Results() {
  const room = useGame((s) => s.room);
  const mode = useGame((s) => s.mode);
  const roomId = useGame((s) => s.roomId);
  const verify = useGame((s) => s.verify);
  const rng = useGame((s) => s.chain?.rng);
  const startPractice = useGame((s) => s.startPractice);
  const joinChain = useGame((s) => s.joinChain);
  const daily = useGame((s) => s.daily);
  const start = (n: number) => (mode === 'chain' ? joinChain(roomId) : daily ? startPractice(Daily.DAILY_SEATS, Daily.dailyBots(daily), daily) : startPractice(n));
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (room.status !== 'ended') return setShow(false);
    const id = setTimeout(() => setShow(true), 4400);
    return () => clearTimeout(id);
  }, [room.status]);
  if (!show) return null;
  return (
    <Rewards onAgain={() => start(room.seatCount)}>
      <DailyCard />
      {verify && (
        <div className={`verify ${verify.ok ? 'ok' : 'bad'}`}>
          <div>{verify.ok ? '✓ Fair deal: every box matches the commitment posted before the first box opened.' : '✕ Commitment mismatch'}</div>
          <code>
            {mode === 'chain' ? (rng === 'tee' ? 'dealt from TEE entropy (VRF timed out) · ' : 'dealt by MagicBlock VRF · ') : ''}
            commit {verify.commitment.slice(0, 16)}… · rand {verify.randomness.slice(0, 16)}…
          </code>
        </div>
      )}
      {mode === 'chain' && <Claim />}
      {mode === 'chain' && <Receipts />}
    </Rewards>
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
  const dailyDay = params.get('daily') ? Daily.today() : null;
  const players = dailyDay ? Daily.DAILY_SEATS : Number(params.get('players') || 5);
  const roomParam = params.get('room');
  const auto = roomParam === 'auto';
  const chainRoom = roomParam === null ? -1 : auto ? 0 : Number(roomParam);
  const [gateError, setGateError] = useState('');
  const [gateGone, setGateGone] = useState(false);

  useEffect(() => {
    startTicker();
    return () => leave();
  }, [leave]);

  const begin = (bots: string[]) => {
    initAudio();
    setGateError('');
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
          setGateGone(false);
          setGateError(String(e?.message ?? e));
        });
    } else if (chainRoom >= 0) void joinChain(chainRoom);
    else if (dailyDay) start(players, Daily.dailyBots(dailyDay), dailyDay);
    else start(players, bots);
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
          <Glyph v={muted ? '🔇' : '🔊'} />
        </button>
      </div>
      {mode !== 'idle' && <Leaderboard />}
      {mode === 'chain' && <ChainPanel />}
      <SealedChip />
      <ActionBar />
      <Toasts />
      <Floats />
      <Splat />
      <TurnSplash />
      <LastCallSplash />
      <YoinkedSplash />
      <Finale />
      <Keys />
      <Results />
      {!gateGone && (
        <Gate daily={dailyDay} players={players} chainRoom={chainRoom} auto={auto} error={gateError} leaving={armed} onBegin={begin} onGone={() => setGateGone(true)} />
      )}
    </div>
  );
}
