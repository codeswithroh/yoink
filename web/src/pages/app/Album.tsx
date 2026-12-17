import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as R from '../../game/rules';
import { TIERS, useProgress } from '../../game/progress';
import { Coin, Donut } from './ui';
import { boxOdds } from './data';

export default function Album() {
  const album = useProgress((s) => s.album);
  const games = useProgress((s) => s.games);
  const [tier, setTier] = useState<R.Tier | 'all'>('all');
  const nav = useNavigate();
  const have = R.ASSETS.reduce((a, x) => a + (album[x.symbol]?.length ?? 0), 0);
  const total = R.ASSETS.length * TIERS.length;
  const odds = boxOdds();
  const count = (sym: string, t: R.Tier) => games.filter((g) => g.symbol === sym && g.tier === t).length;
  return (
    <div className="a-grid">
      <div className="ac span-4 album-side">
        <div className="ac-h">
          <b>Completion</b>
        </div>
        <Donut parts={TIERS.map((t) => ({ v: R.ASSETS.filter((a) => album[a.symbol]?.includes(t)).length, color: R.TIER_COLOR[t], label: R.TIER_LABEL[t] }))} size={170}>
          <b>{Math.round((have / total) * 100)}%</b>
          <small>
            {have} of {total}
          </small>
        </Donut>
        <ul className="odds">
          {TIERS.map((t) => (
            <li key={t} data-tip={`About ${Math.round(odds.tier[t] * 100)}% of boxes are ${R.TIER_LABEL[t]}`}>
              <i style={{ background: R.TIER_COLOR[t] }} />
              <span>{R.TIER_LABEL[t]}</span>
              <small>{t === 'dud' ? 'under $3.50' : t === 'common' ? '$3.50–$7' : t === 'rare' ? '$7–$12' : '$12+'}</small>
              <b>{Math.round(odds.tier[t] * 100)}%</b>
            </li>
          ))}
        </ul>
        <p className="muted small">Odds come from running the real deal function 400 times. Prices move during a game, so a gift can change rarity before the bell.</p>
      </div>
      <div className="ac span-8">
        <div className="ac-h">
          <b>Stickers</b>
          <div className="seg sm">
            {(['all', ...TIERS] as const).map((t) => (
              <button key={t} className={tier === t ? 'on' : ''} onClick={() => setTier(t)}>
                {t === 'all' ? 'All' : R.TIER_LABEL[t]}
              </button>
            ))}
          </div>
        </div>
        <div className="stickers">
          {R.ASSETS.flatMap((a) =>
            TIERS.filter((t) => tier === 'all' || t === tier).map((t) => {
              const on = album[a.symbol]?.includes(t);
              const n = count(a.symbol, t);
              return (
                <div key={a.symbol + t} className={`sticker ${t}${on ? ' on' : ''}`} style={{ ['--c' as string]: a.color, ['--t' as string]: R.TIER_COLOR[t] }} data-tip={on ? `Kept ${n}×` : `Finish a game holding a ${R.TIER_LABEL[t]} ${a.symbol}`}>
                  <Coin symbol={a.symbol} size={46} />
                  <b>{a.symbol}</b>
                  <small>{R.TIER_LABEL[t]}</small>
                  {on && n > 1 && <i className="stk-n">×{n}</i>}
                </div>
              );
            }),
          )}
        </div>
        {have === 0 && (
          <div className="album-cta">
            <span>Every gift you hold at the final bell becomes a sticker.</span>
            <button className="a-btn red sm" onClick={() => nav('/play?players=5')}>
              Get your first
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
