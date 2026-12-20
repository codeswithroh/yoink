import { useGame } from '../../game/store';
import { PROGRAM_ID } from '../../chain/config';
import { Glyph } from './Glyph';

const STEPS = [
  { icon: '🎲', t: 'VRF picks the boxes', d: 'MagicBlock VRF returns randomness. Nobody, us included, chooses which token goes in which box.', tag: 'deal' },
  { icon: '#️⃣', t: 'A hash is posted', d: 'sha256 of every box is written on chain before the first box opens.', tag: 'commit' },
  { icon: '🔒', t: 'Boxes stay sealed', d: 'The room lives in a TEE rollup with a permission that has zero members. No wallet can read it.', tag: 'seal' },
  { icon: '⏭️', t: 'Pick, then unwrap', d: 'You pick in one transaction; the box opens in a later one. A simulated transaction can’t peek.', tag: 'pick' },
  { icon: '✅', t: 'Your browser checks', d: 'At the end the randomness is published. Your browser re-derives every box and compares to the hash.', tag: 'verify' },
];

export default function Fairness() {
  const v = useGame((s) => s.verify);
  return (
    <div className="a-grid">
      <div className="ac span-7">
        <div className="ac-h">
          <b>How a box stays sealed</b>
          <span className="chip green-soft">checked every game</span>
        </div>
        <ol className="fair-line">
          {STEPS.map((s, i) => (
            <li key={s.t} style={{ animationDelay: `${i * 80}ms` }}>
              <span className="fl-ic"><Glyph v={s.icon} /></span>
              <div>
                <b>{s.t}</b>
                <p>{s.d}</p>
              </div>
              <span className="chip soft xs">{s.tag}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="span-5 col">
        <div className={`ac proof ${v ? (v.ok ? 'ok' : 'bad') : ''}`}>
          <div className="ac-h">
            <b>Last game’s proof</b>
            {v && <span className={`chip ${v.ok ? 'green-soft' : 'red-soft'}`}>{v.ok ? '✓ matches' : '✗ mismatch'}</span>}
          </div>
          {v ? (
            <>
              <label>Commitment (posted before box 1)</label>
              <code>{v.commitment}</code>
              <label>Randomness (published at the end)</label>
              <code>{v.randomness}</code>
              <p className="muted small">sha256(randomness, assets, values, nonce, room) equals the commitment, so the boxes were fixed before anyone opened one.</p>
            </>
          ) : (
            <p className="muted">Finish a game in this tab and its proof appears here.</p>
          )}
        </div>
        <div className="ac">
          <div className="ac-h">
            <b>On chain</b>
          </div>
          <a className="link-row" href={`https://explorer.solana.com/address/${PROGRAM_ID.toBase58()}?cluster=devnet`} target="_blank" rel="noreferrer">
            <span>Yoink program</span>
            <code>
              {PROGRAM_ID.toBase58().slice(0, 6)}…{PROGRAM_ID.toBase58().slice(-4)}
            </code>
            ↗
          </a>
          <a className="link-row" href="https://docs.magicblock.gg" target="_blank" rel="noreferrer">
            <span>MagicBlock docs</span>
            <code>TEE · VRF · oracle</code>↗
          </a>
        </div>
      </div>
    </div>
  );
}
