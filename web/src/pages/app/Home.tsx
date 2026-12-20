import { Link, useNavigate } from 'react-router-dom';
import * as R from '../../game/rules';
import { useGame } from '../../game/store';
import { levelOf, liveStreak, questsFor, titleOf, useProgress, league, TIERS } from '../../game/progress';
import { useChainRooms } from '../../chain/useRooms';
import { Avatar, Coin, CountUp, Empty, Ring, Skel, Spark, ago, fmtUsd } from './ui';
import { delta, summary, weekDots } from './data';
import { useEffect, useState } from 'react';
import * as Daily from '../../game/daily';
import { Glyph } from './Glyph';

function DailyBand() {
  const nav = useNavigate();
  const day = Daily.today();
  const run = Daily.myRun(day);
  const streak = Daily.dailyStreak();
  const [board, setBoard] = useState<Daily.Board | null>(null);
  const [off, setOff] = useState(false);
  const [ms, setMs] = useState(Daily.msToNext());
  useEffect(() => {
    void Daily.fetchBoard(day).then((b) => (b ? setBoard(b) : setOff(true)));
    const id = setInterval(() => setMs(Daily.msToNext()), 1000);
    return () => clearInterval(id);
  }, [day]);
  const h = Math.floor(ms / 36e5);
  const m = Math.floor((ms % 36e5) / 6e4);
  return (
    <div className="ac span-12 daily-band">
      <div className="db-main">
        <span className="db-kicker">Daily Deal #{Daily.dealNo(day)} · resets in {h}h {String(m).padStart(2, '0')}m</span>
        <h2>Same five boxes for everyone today.</h2>
        <p>One official run. Your score is posted to Solana and ranked against every player.</p>
        <div className="db-actions">
          <button className="a-btn gold" onClick={() => nav('/play?daily=1')}>
            {run ? 'Replay today’s deal' : 'Play today’s deal →'}
          </button>
          {run && (
            <span className="db-run">
              Your run <b>${run.usd.toFixed(2)}</b>
              {run.rank ? ` · #${run.rank} of ${board?.total ?? run.total}` : ''}
            </span>
          )}
        </div>
      </div>
      <div className="db-board">
        <div className="db-board-h">
          <b>Today’s board</b>
          <span>{board ? `${board.total} played` : off ? '' : '…'}</span>
        </div>
        {board && board.rows.length > 0 ? (
          <ol>
            {board.rows.slice(0, 5).map((r, i) => (
              <li key={r.sig}>
                <span>{i + 1}</span>
                <em>{r.name}</em>
                <b>${(r.cents / 100).toFixed(2)}</b>
              </li>
            ))}
          </ol>
        ) : (
          <div className="db-empty">{board ? 'Nobody yet. First run takes #1.' : off ? 'Board is offline right now. Runs still count locally.' : 'Loading the board…'}</div>
        )}
      </div>
      <div className="db-streak">
        <b>{streak}</b>
        <small>day streak <Glyph v="🔥" /></small>
      </div>
    </div>
  );
}

function UpNext() {
  const rooms = useChainRooms();
  const nav = useNavigate();
  if (rooms.phase !== 'ready')
    return (
      <div className="ac span-8 hero-card">
        <div className="hc-top">
          <Skel w={190} h={28} r={99} style={{ opacity: 0.5 }} />
          <Skel w={110} h={28} r={99} style={{ opacity: 0.5 }} />
        </div>
        <Skel w="58%" h={40} style={{ marginTop: 26, opacity: 0.5 }} />
        <Skel w="36%" h={16} style={{ marginTop: 14, opacity: 0.5 }} />
        {rooms.phase === 'error' && <p className="hc-err">Could not reach the rollup. Practice still works.</p>}
      </div>
    );
  const now = Date.now();
  const list = rooms.rooms.map((r, i) => ({ r, i })).filter((x) => x.r);
  const live = list.find((x) => x.r!.status === 'live' || x.r!.status === 'drawing');
  const lobby = list.filter((x) => x.r!.status === 'lobby' && x.r!.seatCount < 8).sort((a, b) => b.r!.seatCount - a.r!.seatCount)[0];
  const pick = lobby ?? live ?? list[0];
  const r = pick?.r;
  const seated = r && r.status !== 'ended' ? r.seatCount : 0;
  const secs = r && r.status === 'lobby' && r.lobbyDeadline > now ? Math.ceil((r.lobbyDeadline - now) / 1000) : 0;
  const state = !r ? 'quiet' : r.status === 'lobby' ? (seated ? 'filling' : 'open') : r.status === 'ended' ? 'quiet' : 'live';
  const title = state === 'filling' ? `Table ${pick!.i} is filling up` : state === 'live' ? `Table ${pick!.i} is mid-game` : 'Every table is open. Start one.';
  return (
    <div className="ac span-8 hero-card">
      <div className="hc-top">
        <span className="hc-chip">
          <i className={`live-dot ${state}`} />
          {state === 'live' ? 'Live now' : state === 'filling' ? (secs ? `Starts in ${secs}s` : 'Waiting for players') : 'Up next'}
        </span>
        <span className="hc-chip ghost" data-tip="Boxes are sealed inside MagicBlock's TEE rollup">
          <Glyph v="🔒" /> TEE sealed · devnet
        </span>
      </div>
      <h2>{title}</h2>
      <div className="hc-meta">
        <span><Glyph v="🎁" /> $5 of sealed gifts per seat</span>
        <span><Glyph v="⏱" /> 15 s turns</span>
        <span><Glyph v="👥" /> {seated}/8 seated</span>
      </div>
      <div className="hc-bottom">
        <div className="hc-seats">
          {Array.from({ length: 8 }, (_, k) =>
            k < seated ? (
              <span key={k} data-tip={r!.names[k] || `Seat ${k + 1}`}>
                <Avatar i={r!.avatars[k] ?? k} size={40} />
              </span>
            ) : (
              <span key={k} className="seat-empty" data-tip="Open seat">
                +
              </span>
            ),
          )}
        </div>
        <div className="hc-btns">
          {state === 'live' && (
            <button className="a-btn glass" onClick={() => nav(`/play?room=${pick!.i}`)} data-tip="Watch without taking a seat">
              <Glyph v="👀" /> Watch
            </button>
          )}
          <button className="a-btn gold" onClick={() => nav('/play?room=auto')} data-tip="Take a seat at the best open table">
            Sit down →
          </button>
        </div>
      </div>
      <div className="css-gift hc-gift" aria-hidden>
        <i className="cg-bow" />
        <i className="cg-lid" />
        <i className="cg-box" />
      </div>
    </div>
  );
}

function LevelCard() {
  const p = useProgress();
  const lv = levelOf(p.xp);
  const streak = liveStreak(p.streak);
  const dots = weekDots(p.games);
  return (
    <div className="ac span-4 level-card">
      <div className="ac-h">
        <b>Your level</b>
        <span className="chip soft" data-tip="Titles change every level or two">
          {titleOf(lv.level)}
        </span>
      </div>
      <div className="lvl-row">
        <Ring value={lv.into / lv.need} size={112} stroke={11}>
          <small>LEVEL</small>
          <b>{lv.level}</b>
        </Ring>
        <div className="lvl-copy">
          <b>
            <CountUp value={lv.into} /> <span>/ {lv.need} XP</span>
          </b>
          <p>{lv.need - lv.into} XP to level {lv.level + 1}. One game is about 70 XP.</p>
        </div>
      </div>
      <div className="week-dots" data-tip={streak ? `Streak: ${streak} day${streak > 1 ? 's' : ''}` : 'Play today to start a streak'}>
        {dots.map((d, i) => (
          <span key={i} className={`${d.played ? 'on' : ''}${d.today ? ' today' : ''}${d.future ? ' future' : ''}`}>
            <i>{d.played ? <Glyph v="🔥" /> : ''}</i>
            {d.label}
          </span>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, fmt, d, icon, spark, color, tip }: { label: string; value: number; fmt?: (v: number) => string; d: number | null; icon: string; spark: number[]; color: string; tip: string }) {
  return (
    <div className="ac span-3 stat-card" data-tip={tip}>
      <div className="sc-top">
        <span className="sc-ic"><Glyph v={icon} /></span>
        {d !== null && <span className={`delta ${d >= 0 ? 'up' : 'down'}`}>{`${d >= 0 ? '+' : ''}${Math.round(d * 100)}%`}</span>}
      </div>
      <b className="sc-num">
        <CountUp value={value} format={fmt} />
      </b>
      <span className="sc-lab">{label}</span>
      <div className="sc-spark">
        <Spark data={spark.length > 1 ? spark : [0, 0]} color={color} h={34} />
      </div>
    </div>
  );
}

function Quests() {
  const q = useProgress((s) => s.quests);
  const claim = useProgress((s) => s.claimQuest);
  const list = questsFor(q.day);
  const done = list.filter((d) => q.claimed.includes(d.id)).length;
  return (
    <div className="ac span-5">
      <div className="ac-h">
        <b>Today’s quests</b>
        <span className="chip red-soft">{done}/3 done</span>
      </div>
      <ul className="quest-list">
        {list.map((d) => {
          const v = q.progress[d.id] ?? 0;
          const ready = v >= d.target && !q.claimed.includes(d.id);
          const claimed = q.claimed.includes(d.id);
          return (
            <li key={d.id} className={claimed ? 'claimed' : ready ? 'ready' : ''}>
              <span className="q-check"><Glyph v={claimed ? '✓' : d.icon} /></span>
              <div className="q-body">
                <span>{d.title}</span>
                <i className="q-bar">
                  <i style={{ width: `${(v / d.target) * 100}%` }} />
                </i>
              </div>
              {ready ? (
                <button className="a-btn red sm pop" onClick={() => claim(d.id)} data-tip={`Add ${d.xp} XP`}>
                  Claim
                </button>
              ) : (
                <span className="q-xp" data-tip={`${v} of ${d.target}`}>
                  {claimed ? 'claimed' : `+${d.xp} XP`}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <Link to="/app/quests" className="ac-link">
        All quests and badges →
      </Link>
    </div>
  );
}

function Movers() {
  const prices = useGame((s) => s.prices);
  const history = useGame((s) => s.history);
  const src = useGame((s) => s.priceSource);
  const rows = R.ASSETS.map((a, i) => ({ a, i, ch: prices[i] / history[i][Math.max(0, history[i].length - 60)] - 1 }))
    .sort((x, y) => Math.abs(y.ch) - Math.abs(x.ch))
    .slice(0, 4);
  return (
    <div className="ac span-4">
      <div className="ac-h">
        <b>Movers</b>
        <span className={`chip ${src === 'oracle' ? 'green-soft' : 'soft'}`} data-tip={src === 'oracle' ? 'Prices from MagicBlock’s oracle on the rollup' : 'Oracle not reached yet; simulated walk'}>
          {src === 'oracle' ? '● live oracle' : 'simulated'}
        </span>
      </div>
      <ul className="movers-list">
        {rows.map(({ a, i, ch }) => (
          <li key={a.symbol}>
            <Coin symbol={a.symbol} size={32} />
            <div>
              <b>{a.symbol}</b>
              <small>{a.degen ? 'degen' : 'blue chip'}</small>
            </div>
            <div className="mv-spark">
              <Spark data={history[i].slice(-60)} color={ch >= 0 ? '#1f9d63' : '#e0233c'} h={30} />
            </div>
            <span className={`delta ${ch >= 0 ? 'up' : 'down'}`}>
              {ch >= 0 ? '+' : ''}
              {(ch * 100).toFixed(2)}%
            </span>
          </li>
        ))}
      </ul>
      <Link to="/app/market" className="ac-link">
        Full market →
      </Link>
    </div>
  );
}

function LeagueMini() {
  const p = useProgress();
  const name = useGame((s) => s.name);
  const rows = league(p, name, p.avatar);
  const me = rows.findIndex((r) => r.me);
  return (
    <div className="ac span-3">
      <div className="ac-h">
        <b>League</b>
        <span className="chip soft">#{me + 1}</span>
      </div>
      <ol className="league-mini">
        {rows.slice(0, 4).map((r, i) => (
          <li key={r.name} className={r.me ? 'me' : ''}>
            <span className="lm-rank">{i < 3 ? <Glyph v={['🥇', '🥈', '🥉'][i]} /> : i + 1}</span>
            <Avatar i={r.avatar} size={28} />
            <span className="lm-name">{r.me ? 'You' : r.name}</span>
            <b>{r.xp}</b>
          </li>
        ))}
        {me >= 4 && (
          <li className="me">
            <span className="lm-rank">{me + 1}</span>
            <Avatar i={p.avatar} size={28} />
            <span className="lm-name">You</span>
            <b>{rows[me].xp}</b>
          </li>
        )}
      </ol>
      <Link to="/app/league" className="ac-link">
        Standings →
      </Link>
    </div>
  );
}

function Recent() {
  const games = useProgress((s) => s.games);
  const nav = useNavigate();
  const list = games.slice(-5).reverse();
  return (
    <div className="ac span-8">
      <div className="ac-h">
        <b>Recent tables</b>
        <Link to="/app/history" className="chip soft">
          View all
        </Link>
      </div>
      {list.length === 0 ? (
        <Empty icon="🎄" title="No tables yet" text="Finish a game and it shows up here with what you kept and the XP you earned." action={<button className="a-btn red" onClick={() => nav('/play?players=5')}>Play a practice game</button>} />
      ) : (
        <ul className="sched">
          {list.map((g, k) => (
            <li key={g.t} className={k === 0 ? 'hl' : ''}>
              <div className="sc-time">
                <b>{new Date(g.t).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</b>
                <small>{ago(g.t)}</small>
              </div>
              <i className="sc-bar" style={{ background: R.TIER_COLOR[g.tier] }} />
              <div className="sc-main">
                <b>
                  {g.won ? 'Won with ' : 'Kept '}
                  {g.symbol} · {fmtUsd(g.usd)}
                </b>
                <small>
                  {g.mode === 'chain' ? 'On chain' : 'Practice'} · {g.players} players · {g.yoinks} yoink{g.yoinks === 1 ? '' : 's'}
                </small>
              </div>
              <Coin symbol={g.symbol} size={30} />
              <span className="chip" style={{ background: `${R.TIER_COLOR[g.tier]}22`, color: R.TIER_COLOR[g.tier] }}>
                {R.TIER_LABEL[g.tier]}
              </span>
              <span className="chip soft">+{g.xp} XP</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AlbumMini() {
  const album = useProgress((s) => s.album);
  const have = R.ASSETS.reduce((a, x) => a + (album[x.symbol]?.length ?? 0), 0);
  const total = R.ASSETS.length * TIERS.length;
  return (
    <div className="ac span-4 album-mini">
      <div className="ac-h">
        <b>Sticker album</b>
        <span className="chip soft">
          {have}/{total}
        </span>
      </div>
      <div className="am-grid">
        {R.ASSETS.map((a) => (
          <div key={a.symbol} className="am-col" data-tip={`${a.symbol}: ${(album[a.symbol] ?? []).map((t) => R.TIER_LABEL[t]).join(', ') || 'none yet'}`}>
            {TIERS.map((t) => (
              <i key={t} className={(album[a.symbol] ?? []).includes(t) ? 'on' : ''} style={{ ['--c' as string]: t === 'grail' ? '#f4c25b' : a.color }} />
            ))}
            <small>{a.symbol}</small>
          </div>
        ))}
      </div>
      <Link to="/app/album" className="ac-link">
        Open album →
      </Link>
    </div>
  );
}

export default function Home() {
  const games = useProgress((s) => s.games);
  const all = summary(games);
  const last = games.slice(-12);
  return (
    <div className="a-grid">
      <UpNext />
      <LevelCard />
      <DailyBand />
      <Stat label="Tables finished" value={all.n} d={delta(games, (s) => s.n)} icon="🎁" spark={last.map((_, i) => i + 1)} color="#e0233c" tip="All games you finished, practice and chain" />
      <Stat label="Win rate" value={all.winRate * 100} fmt={(v) => `${Math.round(v)}%`} d={delta(games, (s) => s.winRate)} icon="🏆" spark={last.map((g, i) => last.slice(0, i + 1).filter((x) => x.won).length / (i + 1))} color="#1f9d63" tip="How often you held the best gift at the bell" />
      <Stat label="Best gift" value={all.best} fmt={(v) => fmtUsd(v)} d={delta(games, (s) => s.best)} icon="💎" spark={last.map((g) => g.usd)} color="#7b3fe4" tip="Highest value you ever kept" />
      <Stat label="Yoinks made" value={all.yoinks} d={delta(games, (s) => s.yoinks)} icon="🫳" spark={last.map((g) => g.yoinks)} color="#f08a24" tip="Gifts you took from other players" />
      <Quests />
      <Movers />
      <LeagueMini />
      <Recent />
      <AlbumMini />
    </div>
  );
}
