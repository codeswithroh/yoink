import { useGame } from '../../game/store';
import { league, useProgress, weekEndsIn } from '../../game/progress';
import { Avatar, BarChart } from './ui';
import { Glyph } from './Glyph';

export default function League() {
  const p = useProgress();
  const name = useGame((s) => s.name);
  const rows = league(p, name, p.avatar);
  const meIdx = rows.findIndex((r) => r.me);
  const me = rows[meIdx];
  const max = Math.max(1, ...rows.map((r) => r.xp));
  const left = weekEndsIn();
  const above = meIdx > 0 ? rows[meIdx - 1] : null;
  const podium = [rows[1], rows[0], rows[2]];
  return (
    <div className="a-grid">
      <div className="ac span-7 podium-card">
        <div className="ac-h">
          <b>This week</b>
          <span className="chip glass">
            ends in {Math.floor(left / 864e5)}d {Math.floor((left % 864e5) / 36e5)}h
          </span>
        </div>
        <div className="podium">
          {podium.map((r, i) => (
            <div key={r.name} className={`pod p${[2, 1, 3][i]}${r.me ? ' me' : ''}`}>
              <Avatar i={r.avatar} size={[56, 72, 52][i]} />
              <b>{r.me ? 'You' : r.name}</b>
              <small>{r.xp} XP</small>
              <div className="pod-block">{[2, 1, 3][i]}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="ac span-5">
        <div className="ac-h">
          <b>Your week</b>
          <span className="chip red-soft">#{meIdx + 1} of {rows.length}</span>
        </div>
        <BarChart data={me.daily} labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} h={170} format={(v) => `${Math.round(v)}`} />
        <p className="muted small league-note">{above ? `${above.xp - me.xp + 1} XP to pass ${above.name}. About ${Math.ceil((above.xp - me.xp + 1) / 70)} game${above.xp - me.xp + 1 > 70 ? 's' : ''}.` : 'You’re top of the table. Hold it till Sunday.'}</p>
      </div>
      <div className="ac span-12">
        <div className="ac-h">
          <b>Standings</b>
          <span className="muted small">You against the table regulars (bots). XP from practice and chain games counts.</span>
        </div>
        <ol className="standings">
          {rows.map((r, i) => (
            <li key={r.name} className={r.me ? 'me' : ''} style={{ animationDelay: `${i * 35}ms` }}>
              <span className="st-rank">{i < 3 ? <Glyph v={['🥇', '🥈', '🥉'][i]} /> : i + 1}</span>
              <Avatar i={r.avatar} size={34} />
              <b className="st-name">{r.me ? `${name || 'You'} (you)` : r.name}</b>
              <span className="st-bar">
                <i style={{ width: `${(r.xp / max) * 100}%` }} />
              </span>
              <span className="st-days">
                {r.daily.map((d, k) => (
                  <i key={k} style={{ height: `${Math.min(100, (d / 400) * 100)}%` }} />
                ))}
              </span>
              <b className="st-xp">{r.xp} XP</b>
              {i < 3 && <span className="chip gold-soft">promotes</span>}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
