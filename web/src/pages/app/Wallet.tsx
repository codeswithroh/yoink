import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as R from '../../game/rules';
import { useGame } from '../../game/store';
import { useMyGifts } from '../../chain/useRooms';
import { Coin, CountUp, Donut, Empty, Skel, fmtUsd } from './ui';
import { Glyph } from './Glyph';

export default function Wallet() {
  const w = useMyGifts();
  const prices = useGame((s) => s.prices);
  const nav = useNavigate();
  const [copied, setCopied] = useState(false);
  const rows = (w?.gifts ?? []).map((g) => {
    const i = R.ASSETS.findIndex((a) => a.symbol === g.symbol);
    return { ...g, i, usd: g.amount * (prices[i] || 0) };
  });
  const total = rows.reduce((a, r) => a + r.usd, 0);
  const copy = () => {
    if (!w) return;
    void navigator.clipboard?.writeText(w.wallet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };
  return (
    <div className="a-grid">
      <div className="ac span-8 wallet-hero">
        <span className="chip glass">Solana devnet · this browser</span>
        <small>Claimed gifts at live prices</small>
        <b className="wh-total">{w ? <CountUp value={total} format={(v) => fmtUsd(v)} /> : <Skel w={200} h={52} style={{ opacity: 0.4 }} />}</b>
        <div className="wh-row">
          {w ? (
            <button className="addr" onClick={copy} data-tip={copied ? 'Copied' : 'Copy address'}>
              {w.wallet.slice(0, 6)}…{w.wallet.slice(-6)} <span><Glyph v={copied ? '✓' : '⧉'} /></span>
            </button>
          ) : (
            <Skel w={180} h={34} r={99} style={{ opacity: 0.4 }} />
          )}
          {w && (
            <a className="a-btn glass sm" href={`https://explorer.solana.com/address/${w.wallet}/tokens?cluster=devnet`} target="_blank" rel="noreferrer" data-tip="Open in Solana Explorer">
              Explorer ↗
            </a>
          )}
        </div>
      </div>
      <div className="ac span-4">
        <div className="ac-h">
          <b>Balances</b>
        </div>
        <div className="kv">
          <div>
            <small>SOL for fees</small>
            <b>{w ? w.sol.toFixed(4) : <Skel w={70} h={22} />}</b>
          </div>
          <div>
            <small>Gift tokens</small>
            <b>{w ? rows.length : <Skel w={40} h={22} />}</b>
          </div>
        </div>
        <p className="muted small" style={{ marginTop: 12 }}>
          A burner key lives in this browser. Claims are paid by our sponsor, so you never need SOL to keep a gift.
        </p>
      </div>
      <div className="ac span-5">
        <div className="ac-h">
          <b>Mix</b>
        </div>
        {!w ? (
          <div className="center">
            <div className="skel-ring big" />
          </div>
        ) : rows.length ? (
          <Donut parts={rows.map((r) => ({ v: r.usd || 0.0001, color: R.ASSETS[r.i].color, label: r.symbol }))} size={180}>
            <b>{rows.length}</b>
            <small>tokens</small>
          </Donut>
        ) : (
          <Empty icon="🧦" title="Empty stocking" text="Claim a gift after an on-chain game and it lands here." />
        )}
      </div>
      <div className="ac span-7">
        <div className="ac-h">
          <b>Gifts you claimed</b>
        </div>
        {!w ? (
          <div className="list-skel">
            {[0, 1, 2].map((i) => (
              <div key={i}>
                <Skel w={34} h={34} r={99} />
                <Skel w="40%" h={14} />
                <Skel w={70} h={14} />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <Empty icon="⛓️" title="No claims yet" text="Play a table on chain, then press Claim on the results screen. The token is minted straight to this wallet." action={<button className="a-btn red" onClick={() => nav('/play?room=auto')}>Quick play on chain</button>} />
        ) : (
          <ul className="gift-list">
            {rows.map((r) => (
              <li key={r.mint}>
                <Coin symbol={r.symbol} size={36} />
                <div>
                  <b>{r.symbol}</b>
                  <small>{r.amount >= 1000 ? r.amount.toLocaleString('en-US', { maximumFractionDigits: 0 }) : r.amount.toPrecision(4)} tokens</small>
                </div>
                <b>{fmtUsd(r.usd)}</b>
                <a href={`https://explorer.solana.com/address/${r.mint}?cluster=devnet`} target="_blank" rel="noreferrer" className="icon-btn sm" data-tip="View mint">
                  ↗
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
