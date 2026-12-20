// In-game overlays: turn coach, boom/bust calls while you wait, snowball splats, XP floats,
// keyboard controls and the reward screen.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import * as R from '../game/rules';
import * as Daily from '../game/daily';
import { SEAT_COLORS, tally, useGame } from '../game/store';
import { levelOf, titleOf, useProgress } from '../game/progress';
import { useFx } from '../scene/fx';
import { playClick, playReveal, playTimeout } from '../audio/sfx';
import { Glyph } from './app/Glyph';

/** What to do right now, in one line, always on screen during play. */
export function Coach() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  if (room.status !== 'live' || me < 0) return null;
  const mine = room.actor === me;
  if (beat?.kind === 'pick' && beat.actor === me)
    return (
      <div className="coach hot" key="rip">
        <b>Tap the box</b> to rip the paper off faster
      </div>
    );
  if (beat) return null;
  if (!mine) return null;
  const takeable = Array.from({ length: room.seatCount }, (_, b) => b).filter((b) => !R.isSealed(room, b) && !R.canYoink(room, me, b));
  const sealed = room.seatCount - room.openedCount;
  if (room.phase === 'last')
    return (
      <div className="coach coach-last" key={`l${room.ev.seq}`}>
        <span>
          <i className="k red">⇄</i> {takeable.length ? (
            <>
              Tap a gift tagged <b className="red">SWAP</b> to trade yours for it
            </>
          ) : (
            <>Your gift is locked in</>
          )}
        </span>
        <button className="keep-btn" onClick={() => useGame.getState().keep()}>
          Keep mine <kbd>K</kbd>
        </button>
      </div>
    );
  return (
    <div className="coach" key={`c${room.ev.seq}`}>
      {sealed > 0 && (
        <span>
          <i className="k"><Glyph v="🎁" /></i> Tap a <b>numbered box</b> to open it
        </span>
      )}
      {sealed > 0 && takeable.length > 0 && <em>or</em>}
      {takeable.length > 0 && (
        <span>
          <i className="k red"><Glyph v="🫳" /></i> tap a gift tagged <b className="red">YOINK</b> to steal it
        </span>
      )}
      <small>keys 1–{room.seatCount}</small>
    </div>
  );
}

/** Full-screen card when every box is open and Last Call starts. */
export function LastCallSplash() {
  const phase = useGame((s) => s.room.phase);
  const nonce = useGame((s) => s.room.nonce);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (phase !== 'last') return;
    setShow(true);
    const id = setTimeout(() => setShow(false), 2400);
    return () => clearTimeout(id);
  }, [phase, nonce]);
  if (!show) return null;
  return (
    <div className="last-splash">
      <small>Every box is open</small>
      <b>Last call</b>
      <span>One swap each, in turn order. Then the bell.</span>
    </div>
  );
}

/** The bell: final values revealed from last place up, winner last. */
export function Finale() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (room.status !== 'ended') return setOn(false);
    setOn(true);
    const id = setTimeout(() => setOn(false), 4300);
    return () => clearTimeout(id);
  }, [room.status, room.nonce]);
  if (!on) return null;
  const rows = Array.from({ length: room.seatCount }, (_, s) => ({ s, v: room.finalUsd[s] / 1e6, b: R.giftOf(room, s) })).sort((a, b) => a.v - b.v);
  const step = Math.min(420, 2200 / rows.length);
  return (
    <div className="finale">
      <div className="fn-bell"><Glyph v="🔔" size={64} /></div>
      <div className="fn-title">The bell!</div>
      <ol className="fn-rows">
        {rows.map((r, i) => {
          const top = i === rows.length - 1;
          return (
            <li key={r.s} className={`${top ? 'top' : ''} ${r.s === me ? 'me' : ''}`} style={{ ['--d' as string]: `${700 + i * step + (top ? 350 : 0)}ms`, ['--c' as string]: SEAT_COLORS[r.s % SEAT_COLORS.length] }}>
              <span className="fn-n">{rows.length - i}</span>
              <span className="fn-name">{top ? <><Glyph v="👑" />{' '}</> : ''}{r.s === me ? 'You' : room.names[r.s]}</span>
              <span className="fn-sym">{r.b >= 0 ? R.assetOf(room.asset[r.b]).symbol : ''}</span>
              <b>${r.v.toFixed(2)}</b>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Red flash when someone takes your gift. */
export function YoinkedSplash() {
  const beat = useGame((s) => s.beat);
  const me = useGame((s) => s.me);
  const names = useGame((s) => s.room.names);
  const last = useGame((s) => s.room.phase === 'last');
  const hit = beat?.kind === 'yoink' && beat.victim === me && me >= 0;
  if (!hit) return null;
  return (
    <div className="yoinked" key={beat!.t0}>
      <b>{last ? 'Swapped!' : 'Yoinked!'}</b>
      <span>
        {names[beat!.actor]} took your gift.{last ? ' You got theirs.' : ' Your move: take one back or open a box.'}
      </span>
    </div>
  );
}

/** Big splash when the turn comes round to you. */
export function TurnSplash() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const [show, setShow] = useState(0);
  const prev = useRef(-1);
  useEffect(() => {
    if (room.status === 'live' && room.actor === me && prev.current !== me) {
      setShow(Date.now());
      const id = setTimeout(() => setShow(0), 1300);
      prev.current = room.actor;
      return () => clearTimeout(id);
    }
    prev.current = room.actor;
  }, [room.actor, room.status, me]);
  if (!show) return null;
  return (
    <div className="turn-splash" key={show}>
      <span>Your turn</span>
    </div>
  );
}

/**
 * While someone else is up, call the next box: boom (worth $5 or more) or bust.
 * Right calls pay 10 XP each at the end of the table.
 */
export function Predict() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  const float = useFx((s) => s.float);
  const [call, setCall] = useState<'boom' | 'bust' | null>(null);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<{ ok: boolean; usd: number; t: number } | null>(null);
  const pickBox = useRef(-1);
  const opened = useRef(room.openedCount);

  useEffect(() => {
    if (beat?.kind === 'pick') pickBox.current = beat.box;
  }, [beat]);

  useEffect(() => {
    if (room.openedCount <= opened.current) {
      opened.current = room.openedCount;
      return;
    }
    opened.current = room.openedCount;
    const b = pickBox.current;
    if (!call || b < 0) return;
    const usd = room.openUsd[b] / 1e6;
    const ok = (usd >= 5) === (call === 'boom');
    if (ok) {
      tally.calls += 1;
      setRun((r) => r + 1);
      float('+10 XP · called it', 'xp');
      playReveal('common');
    } else {
      setRun(0);
      float('Missed the call', 'bad');
      playTimeout();
    }
    setResult({ ok, usd, t: Date.now() });
    setCall(null);
  }, [room.openedCount]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (room.status !== 'live') {
      setCall(null);
      setRun(0);
    }
  }, [room.status]);

  if (room.status !== 'live' || me < 0) return null;
  const sealed = room.seatCount - room.openedCount;
  const theirTurn = room.actor !== me;
  if (!theirTurn || sealed === 0 || beat?.actor === me) {
    return result && Date.now() - result.t < 2500 ? <PredictResult r={result} /> : null;
  }
  const color = SEAT_COLORS[room.actor % SEAT_COLORS.length];
  return (
    <div className="predict">
      {result && Date.now() - result.t < 2500 ? (
        <PredictResult r={result} />
      ) : (
        <>
          <div className="predict-q">
            <span className="dot" style={{ background: color }} />
            <b>{room.names[room.actor]}</b> is up. Next box opened is worth…
            {run > 1 && <span className="run"><Glyph v="🔥" /> {run} in a row</span>}
          </div>
          <div className="predict-btns">
            <button
              className={`pb boom ${call === 'boom' ? 'on' : ''}`}
              data-tip="Pays 10 XP if the next box opened is $5 or more"
              onClick={() => {
                playClick();
                setCall('boom');
              }}
            >
              <Glyph v="💥" /> $5 or more
            </button>
            <button
              className={`pb bust ${call === 'bust' ? 'on' : ''}`}
              data-tip="Pays 10 XP if the next box opened is under $5"
              onClick={() => {
                playClick();
                setCall('bust');
              }}
            >
              <Glyph v="🧊" /> Under $5
            </button>
          </div>
          <div className="predict-hint">{call ? 'Locked in. Watch the next box.' : 'Or tap a player to throw a snowball ❄️'}</div>
        </>
      )}
    </div>
  );
}

function PredictResult({ r }: { r: { ok: boolean; usd: number } }) {
  return (
    <div className={`predict-res ${r.ok ? 'ok' : 'bad'}`}>
      {r.ok ? '✓ Called it' : '✕ Wrong call'} · box was ${r.usd.toFixed(2)}
    </div>
  );
}

export function Splat() {
  const splat = useFx((s) => s.splat);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!splat) return;
    setOn(true);
    const id = setTimeout(() => setOn(false), 1400);
    return () => clearTimeout(id);
  }, [splat]);
  if (!on) return null;
  return (
    <div className="splat" key={splat}>
      <svg viewBox="0 0 200 200">
        <path d="M100 20c14 0 18 22 30 26s30-12 38 0-10 26-4 38 26 14 22 30-28 8-36 18 0 32-16 36-18-20-34-20-26 22-40 14 2-28-6-38-34-6-36-22 20-18 22-30-18-26-8-36 26 6 36-2 14-26 32-26z" fill="#fff" />
      </svg>
      <b>Got you!</b>
    </div>
  );
}

export function Floats() {
  const floats = useFx((s) => s.floats);
  return (
    <div className="floats">
      {floats.map((f) => (
        <div key={f.id} className={`float ${f.tone}`}>
          {f.text}
        </div>
      ))}
    </div>
  );
}

/** 1–8 opens or yoinks that box, Space rips while you unwrap. */
export function Keys() {
  const rip = useFx((s) => s.rip);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,textarea')) return;
      const s = useGame.getState();
      if (s.room.status !== 'live') return;
      if (e.code === 'Space') {
        if (s.beat?.kind === 'pick' && s.beat.actor === s.me) {
          e.preventDefault();
          rip();
        }
        return;
      }
      if ((e.key === 'k' || e.key === 'K') && s.room.phase === 'last' && s.room.actor === s.me && !s.beat) return s.keep();
      const n = Number(e.key);
      if (!n || n > s.room.seatCount || s.beat || s.room.actor !== s.me) return;
      const b = n - 1;
      if (R.isSealed(s.room, b) || !R.canYoink(s.room, s.me, b)) s.act(b);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rip]);
  return null;
}

function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v}</>;
}

/** End of table: placing, XP earned, level bar, quests, sticker, then play again. */
function Countdown() {
  const [ms, setMs] = useState(Daily.msToNext());
  useEffect(() => {
    const id = setInterval(() => setMs(Daily.msToNext()), 1000);
    return () => clearInterval(id);
  }, []);
  const h = Math.floor(ms / 36e5);
  const m = Math.floor((ms % 36e5) / 6e4);
  const sec = Math.floor((ms % 6e4) / 1e3);
  return (
    <span className="dc-count">
      {h}h {String(m).padStart(2, '0')}m {String(sec).padStart(2, '0')}s
    </span>
  );
}

/** Daily Deal result: your rank on today's on-chain board. */
export function DailyCard() {
  const b = useGame((s) => s.dailyBoard);
  if (!b) return null;
  const me = Daily.playerName();
  const mine = Daily.myRun(b.day);
  const rows = b.rows.slice(0, 5);
  const streak = Daily.dailyStreak();
  return (
    <div className="dc">
      <div className="dc-top">
        <div>
          <div className="dc-kicker">Daily Deal #{Daily.dealNo(b.day)}</div>
          {b.pending ? (
            <div className="dc-rank">Posting your score to Solana…</div>
          ) : b.official && b.rank ? (
            <div className="dc-rank">
              <b>#{b.rank}</b> of {b.total} today
            </div>
          ) : !b.official ? (
            <div className="dc-rank">
              Replay, not counted. Official: <b>${mine?.usd.toFixed(2) ?? '—'}</b>
              {mine?.rank ? ` · #${mine.rank}` : ''}
            </div>
          ) : (
            <div className="dc-rank">Board offline. Your ${b.mine.toFixed(2)} is saved here.</div>
          )}
        </div>
        <div className="dc-streak">
          <b><Glyph v="🔥" /> {streak}</b>
          <small>day streak</small>
        </div>
      </div>
      {rows.length > 0 && (
        <ol className="dc-rows">
          {rows.map((r, i) => (
            <li key={r.sig} className={r.name === me ? 'me' : ''}>
              <span>{i + 1}</span>
              <em>{r.name}</em>
              <b>${(r.cents / 100).toFixed(2)}</b>
            </li>
          ))}
        </ol>
      )}
      <div className="dc-foot">
        Next deal in <Countdown />
        {b.sig && (
          <a href={`https://explorer.solana.com/tx/${b.sig}?cluster=devnet`} target="_blank" rel="noreferrer">
            Score on Solana ↗
          </a>
        )}
      </div>
    </div>
  );
}

export function Rewards({ onAgain, children }: { onAgain: () => void; children?: ReactNode }) {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const reward = useProgress((s) => s.lastReward);
  const xpNow = useProgress((s) => s.xp);
  const [fill, setFill] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setFill(true), 350);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') onAgain();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAgain]);

  const rows = Array.from({ length: room.seatCount }, (_, s) => ({ s, v: room.finalUsd[s] / 1e6, b: R.giftOf(room, s) })).sort((a, b) => b.v - a.v);
  const place = rows.findIndex((r) => r.s === me) + 1;
  const myV = me >= 0 ? room.finalUsd[me] / 1e6 : 0;
  const won = room.winner === me;
  const lvl = levelOf(xpNow);
  const before = reward ? levelOf(Math.max(0, xpNow - reward.xp)) : lvl;
  const leveled = reward && reward.levelAfter > reward.levelBefore;
  const startPct = leveled ? 0 : (before.into / before.need) * 100;
  const endPct = (lvl.into / lvl.need) * 100;
  const quest = reward?.quests.find((q) => !q.done && q.after < q.def.target) ?? reward?.quests[0];

  return (
    <div className="rw">
      <div className={`rw-card ${won ? 'won' : ''}`}>
        <div className="rw-place">
          <span className="rw-medal">{place <= 3 ? <Glyph v={['🥇', '🥈', '🥉'][place - 1]} size={34} /> : `#${place}`}</span>
          <div>
            <div className="rw-head">{won ? 'Best gift at the table' : place === room.seatCount ? 'Last place. Rematch?' : `${place}${['th', 'st', 'nd', 'rd'][place] ?? 'th'} of ${room.seatCount}`}</div>
            <div className="rw-sub">
              You left with <b>${myV.toFixed(2)}</b>{' '}
              <span className={myV >= 5 ? 'up' : 'down'}>
                {myV >= 5 ? '+' : ''}
                {(((myV - 5) / 5) * 100).toFixed(0)}% on a $5 seat
              </span>
            </div>
          </div>
        </div>

        <ol className="rw-table">
          {rows.map((r, i) => (
            <li key={r.s} className={r.s === me ? 'me' : ''} style={{ animationDelay: `${i * 70}ms` }}>
              <span>{i === 0 ? <Glyph v="👑" /> : i + 1}</span>
              <span>
                <i className="dot" style={{ background: SEAT_COLORS[r.s % SEAT_COLORS.length] }} />
                {r.s === me ? 'You' : room.names[r.s]}
              </span>
              <span style={{ color: R.assetOf(room.asset[r.b]).color }}>{R.assetOf(room.asset[r.b]).symbol}</span>
              <b>${r.v.toFixed(2)}</b>
            </li>
          ))}
        </ol>

        {reward && (
          <>
            <div className="rw-xp">
              <div className="rw-xp-top">
                <span className="rw-plus">
                  +<CountUp to={reward.xp} /> XP
                </span>
                <span className="rw-lvl">
                  {leveled && <em>Level up!</em>} Lv {lvl.level} · {titleOf(lvl.level)}
                </span>
              </div>
              <div className="rw-bar">
                <i style={{ width: `${fill ? endPct : startPct}%` }} />
              </div>
              <div className="rw-break">
                {reward.breakdown.map((b, i) => (
                  <span key={b.label} style={{ animationDelay: `${300 + i * 90}ms` }}>
                    {b.label} <b>+{b.xp}</b>
                  </span>
                ))}
              </div>
            </div>

            <div className="rw-tiles">
              <div className={`rw-tile sticker t-${reward.sticker.tier}`}>
                <small>{reward.sticker.isNew ? 'New sticker' : 'Sticker'}</small>
                <b>{reward.sticker.symbol}</b>
                <span>{R.TIER_LABEL[reward.sticker.tier]}</span>
              </div>
              <div className="rw-tile">
                <small>Streak</small>
                <b><Glyph v="🔥" /> {reward.streak}</b>
                <span>{reward.streak === 1 ? 'day' : 'days'}</span>
              </div>
              {quest && (
                <div className="rw-tile quest">
                  <small>{quest.done ? 'Quest done' : 'Quest'}</small>
                  <b>
                    <Glyph v={quest.def.icon} /> {Math.min(quest.after, quest.def.target)}/{quest.def.target}
                  </b>
                  <span>{quest.def.title}</span>
                  <div className="rw-qbar">
                    <i style={{ width: `${(Math.min(quest.after, quest.def.target) / quest.def.target) * 100}%` }} />
                  </div>
                </div>
              )}
            </div>
            {reward.badges.length > 0 && (
              <div className="rw-badges">
                {reward.badges.map((b) => (
                  <span key={b.id}>
                    <Glyph v={b.icon} /> {b.title}
                  </span>
                ))}
              </div>
            )}
          </>
        )}

        {children}
        <div className="rw-actions">
          <button className="cta cta-open rw-again" onClick={onAgain}>
            Play again <kbd>↵</kbd>
          </button>
          <Link className="btn-ghost" to="/app">
            Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
