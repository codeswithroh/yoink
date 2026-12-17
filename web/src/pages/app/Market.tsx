import { useState } from 'react';
import * as R from '../../game/rules';
import { useGame } from '../../game/store';
import { Coin, Donut, LineChart, Skel, Spark, fmtPrice } from './ui';
import { boxOdds } from './data';

export default function Market() {
  const prices = useGame((s) => s.prices);
  const history = useGame((s) => s.history);
  const src = useGame((s) => s.priceSource);
  const [sel, setSel] = useState(0);
  const odds = boxOdds();
  const a = R.ASSETS[sel];
  const h = history[sel];
  const ch = prices[sel] / h[0] - 1;
  const loading = !prices[sel];
  return (
    <div className="a-grid">
      <div className="ac span-8 mkt-main">
        <div className="ac-h">
          <div className="mkt-title">
            <Coin symbol={a.symbol} size={44} />
            <div>
              <b>{a.name}</b>
              <small>
                {a.symbol} · {a.degen ? 'degen: swings about 3× more than SOL' : 'blue chip'}
              </small>
            </div>
          </div>
          <span className={`chip ${src === 'oracle' ? 'green-soft' : 'soft'}`} data-tip={src === 'oracle' ? 'Read from MagicBlock’s price oracle every 2 s' : 'Simulated until the oracle answers'}>
            {src === 'oracle' ? '● live oracle' : 'simulated'}
          </span>
        </div>
        <div className="mkt-price">
          {loading ? <Skel w={220} h={48} /> : <b>{fmtPrice(prices[sel])}</b>}
          <span className={`delta ${ch >= 0 ? 'up' : 'down'}`}>
            {ch >= 0 ? '▲' : '▼'} {Math.abs(ch * 100).toFixed(2)}%
          </span>
          <small>last {Math.round((h.length * 2) / 60)} min</small>
        </div>
        <LineChart data={h} color={ch >= 0 ? '#1f9d63' : '#e0233c'} h={240} format={fmtPrice} />
      </div>
      <div className="ac span-4">
        <div className="ac-h">
          <b>What’s in a box</b>
          <span className="chip soft">by token</span>
        </div>
        <Donut parts={R.ASSETS.map((x, i) => ({ v: odds.asset[i], color: x.color, label: x.symbol }))} size={170}>
          <b>8</b>
          <small>tokens</small>
        </Donut>
        <p className="muted small" style={{ marginTop: 14 }}>
          Every token is equally likely. The deal sets the dollar value; the token only decides how much it moves while you hold it.
        </p>
      </div>
      <div className="ac span-12">
        <div className="ac-h">
          <b>All tokens</b>
          <span className="muted small">Tap one to chart it</span>
        </div>
        <div className="mkt-grid">
          {R.ASSETS.map((x, i) => {
            const c = prices[i] / history[i][0] - 1;
            return (
              <button key={x.symbol} className={`mkt-card${i === sel ? ' on' : ''}`} onClick={() => setSel(i)}>
                <div className="mk-top">
                  <Coin symbol={x.symbol} size={30} />
                  <b>{x.symbol}</b>
                  {x.degen && <span className="chip gold-soft xs">degen</span>}
                </div>
                <span className="mk-price">{prices[i] ? fmtPrice(prices[i]) : <Skel w={80} h={18} />}</span>
                <Spark data={history[i]} color={c >= 0 ? '#1f9d63' : '#e0233c'} h={38} />
                <span className={`delta ${c >= 0 ? 'up' : 'down'}`}>
                  {c >= 0 ? '+' : ''}
                  {(c * 100).toFixed(2)}%
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
