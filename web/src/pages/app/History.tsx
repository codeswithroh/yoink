import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as R from '../../game/rules';
import { useProgress } from '../../game/progress';
import { BarChart, Coin, Empty, Heat, Radar, fmtUsd } from './ui';
import { STYLE_AXES, perDay, playstyle, summary } from './data';
import { Glyph } from './Glyph';

const STYLE_NAME = ['The Thief', 'The Closer', 'The Degen', 'The Untouchable', 'The Socialite'];

export default function History() {
  const games = useProgress((s) => s.games);
  const [mode, setMode] = useState<'all' | 'practice' | 'chain'>('all');
  const [wonOnly, setWonOnly] = useState(false);
  const nav = useNavigate();
  if (!games.length)
    return (
      <div className="a-grid">
        <div className="ac span-12">
          <Empty icon="🕰️" title="Nothing here yet" text="Each table you finish is saved with the gift you kept, your rank, yoinks and XP." action={<button className="a-btn red" onClick={() => nav('/play?players=5')}>Play your first table</button>} />
        </div>
      </div>
    );
  const list = games.filter((g) => (mode === 'all' || g.mode === mode) && (!wonOnly || g.won)).reverse();
  const s = summary(games);
  const style = playstyle(games);
  const top = style.indexOf(Math.max(...style));
  const last = games.slice(-14);
  return (
    <div className="a-grid">
      <div className="ac span-8">
        <div className="ac-h">
          <b>Gift value at the bell</b>
          <span className="muted small">last {last.length} tables · seat costs $5</span>
        </div>
        <BarChart data={last.map((g) => g.usd)} labels={last.map((g) => g.symbol)} h={210} format={(v) => `$${v.toFixed(1)}`} color="#f3b8c1" />
      </div>
      <div className="ac span-4 style-card">
        <div className="ac-h">
          <b>Your playstyle</b>
          <span className="chip red-soft">{STYLE_NAME[top]}</span>
        </div>
        <Radar axes={STYLE_AXES} values={style} size={230} />
      </div>
      <div className="ac span-4">
        <div className="ac-h">
          <b>Totals</b>
        </div>
        <div className="kv">
          <div>
            <small>Tables</small>
            <b>{s.n}</b>
          </div>
          <div>
            <small>Won</small>
            <b>{s.wins}</b>
          </div>
          <div>
            <small>Average gift</small>
            <b>{fmtUsd(s.avg)}</b>
          </div>
          <div>
            <small>XP earned</small>
            <b>{s.xp}</b>
          </div>
        </div>
      </div>
      <div className="ac span-8">
        <div className="ac-h">
          <b>Activity</b>
          <span className="muted small">games per day, last 20 weeks</span>
        </div>
        <Heat days={perDay(games)} weeks={20} />
      </div>
      <div className="ac span-12">
        <div className="ac-h">
          <b>All tables</b>
          <div className="filters">
            <div className="seg sm">
              {(['all', 'practice', 'chain'] as const).map((m) => (
                <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                  {m === 'all' ? 'All' : m === 'chain' ? 'On chain' : 'Practice'}
                </button>
              ))}
            </div>
            <label className="toggle sm">
              <input type="checkbox" checked={wonOnly} onChange={(e) => setWonOnly(e.target.checked)} />
              <i />
              Wins only
            </label>
          </div>
        </div>
        <div className="tbl-wrap">
          <table className="a-tbl">
            <thead>
              <tr>
                <th>When</th>
                <th>Gift</th>
                <th>Value</th>
                <th>Rarity</th>
                <th>Rank</th>
                <th>Yoinks</th>
                <th>Mode</th>
                <th>XP</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, 60).map((g) => (
                <tr key={g.t}>
                  <td>{new Date(g.t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>
                    <span className="cell-coin">
                      <Coin symbol={g.symbol} size={24} /> {g.symbol}
                    </span>
                  </td>
                  <td>
                    <b className={g.usd >= 5 ? 'up' : 'down'}>{fmtUsd(g.usd)}</b>
                  </td>
                  <td>
                    <span className="chip xs" style={{ background: `${R.TIER_COLOR[g.tier]}22`, color: R.TIER_COLOR[g.tier] }}>
                      {R.TIER_LABEL[g.tier]}
                    </span>
                  </td>
                  <td>{g.won ? <span className="chip gold-soft xs"><Glyph v="🏆" /> 1st</span> : `${g.rank} of ${g.players}`}</td>
                  <td>
                    {g.yoinks} made · {g.yoinked} lost
                  </td>
                  <td>
                    <span className={`chip xs ${g.mode === 'chain' ? 'green-soft' : 'soft'}`}>{g.mode === 'chain' ? 'chain' : 'practice'}</span>
                  </td>
                  <td>+{g.xp}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && <p className="muted small" style={{ padding: 16 }}>No tables match these filters.</p>}
        </div>
      </div>
    </div>
  );
}
