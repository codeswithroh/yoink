import { useEffect, useState } from 'react';
import { BADGES, LEVEL_TITLES, levelOf, questsFor, useProgress, xpForLevel } from '../../game/progress';
import { Ring } from './ui';
import { Glyph } from './Glyph';

function untilMidnight() {
  const d = new Date();
  d.setHours(24, 0, 0, 0);
  const s = Math.max(0, (d.getTime() - Date.now()) / 1000);
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
}

export default function Quests() {
  const p = useProgress();
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(id);
  }, []);
  const list = questsFor(p.quests.day);
  const lv = levelOf(p.xp);
  const got = Object.keys(p.badges).length;
  return (
    <div className="a-grid">
      <div className="ac span-12 quest-head">
        <div>
          <span className="chip glass">New quests in {untilMidnight()}</span>
          <h2>Three quests a day. Each one is a game’s worth of XP.</h2>
        </div>
        <div className="qh-stats">
          <div>
            <b>{p.quests.claimed.length}/3</b>
            <small>claimed today</small>
          </div>
          <div>
            <b>{got}</b>
            <small>badges</small>
          </div>
        </div>
      </div>

      {list.map((d) => {
        const v = p.quests.progress[d.id] ?? 0;
        const claimed = p.quests.claimed.includes(d.id);
        const ready = v >= d.target && !claimed;
        return (
          <div key={d.id} className={`ac span-4 quest-card${ready ? ' ready' : ''}${claimed ? ' claimed' : ''}`}>
            <Ring value={v / d.target} size={96} stroke={9} color={claimed ? '#1f9d63' : 'var(--a-red)'}>
              <span className="qc-ic"><Glyph v={claimed ? '✓' : d.icon} /></span>
            </Ring>
            <b>{d.title}</b>
            <small>
              {v}/{d.target} · +{d.xp} XP
            </small>
            {ready ? (
              <button className="a-btn red pop" onClick={() => p.claimQuest(d.id)}>
                Claim {d.xp} XP
              </button>
            ) : (
              <span className={`chip ${claimed ? 'green-soft' : 'soft'}`}>{claimed ? 'Claimed' : 'In progress'}</span>
            )}
          </div>
        );
      })}

      <div className="ac span-7">
        <div className="ac-h">
          <b>Badges</b>
          <span className="chip soft">
            {got}/{BADGES.length}
          </span>
        </div>
        <div className="badges">
          {BADGES.map((b) => {
            const on = !!p.badges[b.id];
            return (
              <div key={b.id} className={`badge${on ? ' on' : ''}`} data-tip={on ? `Unlocked ${new Date(p.badges[b.id]).toLocaleDateString()}` : `How: ${b.hint}`}>
                <span><Glyph v={b.icon} /></span>
                <b>{b.title}</b>
                <small>{b.hint}</small>
              </div>
            );
          })}
        </div>
      </div>

      <div className="ac span-5">
        <div className="ac-h">
          <b>Level road</b>
          <span className="chip soft">{p.xp} XP total</span>
        </div>
        <ol className="road">
          {LEVEL_TITLES.map((t, i) => {
            const l = i + 1;
            const state = l < lv.level ? 'done' : l === lv.level ? 'cur' : '';
            return (
              <li key={i} className={state}>
                <i>{l}</i>
                <div>
                  <b>{t}</b>
                  <small>{l === 1 ? 'start' : `${Array.from({ length: l - 1 }, (_, k) => xpForLevel(k + 1)).reduce((a, b) => a + b, 0)} XP`}</small>
                </div>
                {state === 'cur' && (
                  <span className="road-bar">
                    <i style={{ width: `${(lv.into / lv.need) * 100}%` }} />
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
