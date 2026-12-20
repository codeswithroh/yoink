import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useChainRooms } from '../../chain/useRooms';
import { useGame } from '../../game/store';
import { useProgress } from '../../game/progress';
import { Avatar, Skel } from './ui';
import { Glyph } from './Glyph';

const STATUS = {
  lobby: { label: 'Open', cls: 'green-soft' },
  drawing: { label: 'Dealing', cls: 'gold-soft' },
  live: { label: 'In play', cls: 'red-soft' },
  ended: { label: 'Results', cls: 'soft' },
} as const;

function Tables() {
  const rooms = useChainRooms();
  const nav = useNavigate();
  const now = Date.now();
  return (
    <div className="ac span-12">
      <div className="ac-h">
        <b>On-chain tables</b>
        <span className={`chip ${rooms.phase === 'ready' ? 'green-soft' : rooms.phase === 'error' ? 'red-soft' : 'soft'}`}>
          {rooms.phase === 'ready' ? '● MagicBlock TEE rollup' : rooms.phase === 'error' ? 'offline' : 'signing in to the TEE…'}
        </span>
      </div>
      {rooms.phase === 'error' && <p className="muted small">Could not reach the rollup ({rooms.error}). Practice rooms below still work.</p>}
      <div className="tables">
        {rooms.phase !== 'ready'
          ? Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="table-card">
                <Skel w="40%" h={16} />
                <div className="tc-ring skel-ring" />
                <Skel w="70%" h={12} />
                <Skel w="100%" h={36} r={99} />
              </div>
            ))
          : rooms.rooms.map((r, i) => {
              if (!r)
                return (
                  <div key={i} className="table-card off">
                    <b>Table {i}</b>
                    <p className="muted small">Not set up</p>
                  </div>
                );
              const open = (r.status === 'lobby' && r.seatCount < 8) || (r.status === 'ended' && now > r.endedTs + 12_000);
              const seated = r.status === 'ended' ? 0 : r.seatCount;
              const st = STATUS[r.status];
              return (
                <div key={i} className={`table-card ${r.status}`}>
                  <div className="tc-h">
                    <b>Table {i}</b>
                    <span className={`chip ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="tc-ring">
                    {Array.from({ length: 8 }, (_, k) => {
                      const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
                      return (
                        <span key={k} style={{ left: `${50 + Math.cos(a) * 40}%`, top: `${50 + Math.sin(a) * 40}%` }} data-tip={k < seated ? r.names[k] || `Seat ${k + 1}` : 'Open seat'}>
                          {k < seated ? <Avatar i={r.avatars[k] ?? k} size={30} /> : <i className="tc-empty" />}
                        </span>
                      );
                    })}
                    <div className="tc-mid">
                      <b>{seated}/8</b>
                      <small>{r.status === 'live' ? `${r.seatCount - r.openedCount} sealed` : 'seated'}</small>
                    </div>
                  </div>
                  <button className={`a-btn ${open ? 'red' : 'ghost'} full`} onClick={() => nav(`/play?room=${i}`)} data-tip={open ? 'Take a seat' : 'Watch the game live'}>
                    {open ? 'Join table' : 'Watch'}
                  </button>
                </div>
              );
            })}
      </div>
    </div>
  );
}

function Practice() {
  const [n, setN] = useState(5);
  const nav = useNavigate();
  const name = useGame((s) => s.name);
  const avatar = useProgress((s) => s.avatar);
  return (
    <div className="ac span-7 practice">
      <div className="ac-h">
        <b>Practice room</b>
        <span className="chip soft">runs in your browser</span>
      </div>
      <p className="muted">Same rules, bots in the other seats. Good for learning when to steal.</p>
      <div className="pr-table">
        <div className="pr-felt">
          {Array.from({ length: n }, (_, k) => {
            const a = (k / n) * Math.PI * 2 + Math.PI / 2;
            return (
              <span key={`${n}-${k}`} className="pr-seat" style={{ left: `${50 + Math.cos(a) * 41}%`, top: `${50 + Math.sin(a) * 38}%`, animationDelay: `${k * 40}ms` }}>
                <Avatar i={k === 0 ? avatar : (k + 2) % 8} size={k === 0 ? 46 : 38} ring={k === 0 ? '#e0233c' : undefined} />
                <small>{k === 0 ? name || 'You' : 'bot'}</small>
              </span>
            );
          })}
          <div className="pr-pile">
            {Array.from({ length: n }, (_, k) => (
              <i key={k} style={{ ['--k' as string]: k }}>
                <Glyph v="🎁" size={28} />
              </i>
            ))}
          </div>
        </div>
      </div>
      <div className="pr-row">
        <div className="seg" role="radiogroup" aria-label="Players">
          {[3, 4, 5, 6, 8].map((v) => (
            <button key={v} className={v === n ? 'on' : ''} onClick={() => setN(v)} data-tip={`${v} seats, ${fmt(v * 5)} in gifts`}>
              {v}
            </button>
          ))}
        </div>
        <button className="a-btn red" onClick={() => nav(`/play?players=${n}`)}>
          Start practice
        </button>
      </div>
    </div>
  );
}
const fmt = (v: number) => `$${v}`;

const STEPS = [
  { icon: '🪑', t: 'Sit down', d: 'Each seat adds a $5 sealed box to the pile.' },
  { icon: '📦', t: 'Open or yoink', d: 'Your turn: open a sealed box, or take an opened gift from someone.' },
  { icon: '😤', t: 'Robbed? Go again', d: 'Whoever you rob plays next. They can’t take it straight back.' },
  { icon: '🔒', t: 'Locks after 2', d: 'A gift stolen twice is locked to its owner.' },
  { icon: '🔔', t: 'Last box opens', d: 'Prices are live the whole game. Best value at the bell wins.' },
];

function HowTo() {
  return (
    <div className="ac span-5">
      <div className="ac-h">
        <b>How a round goes</b>
        <span className="chip soft">2 min</span>
      </div>
      <ol className="howto">
        {STEPS.map((s, i) => (
          <li key={s.t} style={{ animationDelay: `${i * 60}ms` }}>
            <span className="st-ic"><Glyph v={s.icon} /></span>
            <div>
              <b>{s.t}</b>
              <small>{s.d}</small>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function PlayHub() {
  const nav = useNavigate();
  return (
    <div className="a-grid">
      <div className="ac span-12 quick">
        <div>
          <span className="chip glass"><Glyph v="⚡" /> fastest way in</span>
          <h2>Quick play on chain</h2>
          <p>We seat you at the fullest open table. If you’re alone, a bot joins so the game still starts. Free devnet money, real VRF deal, real token at the end.</p>
        </div>
        <button className="a-btn gold lg" onClick={() => nav('/play?room=auto')}>
          Quick play →
        </button>
      </div>
      <Tables />
      <Practice />
      <HowTo />
    </div>
  );
}

