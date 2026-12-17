import { Link } from 'react-router-dom';

const STEPS = [
  { n: '1', t: 'Sit down', d: 'Up to 8 seats. Each seat puts $5 of value in the pot, split across sealed boxes.' },
  { n: '2', t: 'Open or yoink', d: 'On your turn, open a sealed box or take someone’s gift. The person you rob goes next.' },
  { n: '3', t: 'Watch it move', d: 'Every gift is a token priced live. A $4 BONK can pass a $6 SOL before the last box opens.' },
  { n: '4', t: 'Keep what you hold', d: 'When the last box opens, each player mints the gift they ended up with.' },
];

const FACTS = [
  { k: '15 s', v: 'shot clock per turn' },
  { k: '2', v: 'yoinks and a gift locks' },
  { k: '0', v: 'wallets that can read a sealed box' },
  { k: '8', v: 'live price feeds' },
];

export default function Landing() {
  return (
    <div className="landing">
      <header className="l-nav">
        <span className="logo">YOINK</span>
        <nav>
          <a href="#how">How it works</a>
          <a href="#fair">Why it's fair</a>
          <Link className="btn-primary sm" to="/app">
            Open app
          </Link>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">Gift swap · on Solana · MagicBlock</div>
          <h1>
            The gift swap
            <br />
            where every gift
            <br />
            <span className="hl">is a live market.</span>
          </h1>
          <p>
            Open a sealed box or yoink a gift from a friend. Each gift is a crypto token priced every second, so the
            best steal changes while you play.
          </p>
          <div className="hero-cta">
            <Link className="btn-primary" to="/play?room=auto">
              Play now, no wallet
            </Link>
            <Link className="btn-ghost" to="/app">
              Dashboard
            </Link>
          </div>
          <div className="facts">
            {FACTS.map((f) => (
              <div key={f.v}>
                <b>{f.k}</b>
                <span>{f.v}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="hero-art" aria-hidden>
          <div className="gift g1">
            <i />
          </div>
          <div className="gift g2">
            <i />
          </div>
          <div className="gift g3">
            <i />
          </div>
          <div className="coin c1">SOL</div>
          <div className="coin c2">BONK</div>
          <div className="stamp">YOINKED!</div>
        </div>
      </section>

      <section id="how" className="l-section">
        <h2>How a round goes</h2>
        <div className="steps">
          {STEPS.map((s) => (
            <div className="step" key={s.n}>
              <span>{s.n}</span>
              <b>{s.t}</b>
              <p>{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="fair" className="l-section fair">
        <h2>Nobody can peek. Not even us.</h2>
        <div className="fair-grid">
          <div>
            <b>Sealed inside a TEE</b>
            <p>Box contents live on MagicBlock's Private Ephemeral Rollup behind a permission with zero members. No wallet can read them.</p>
          </div>
          <div>
            <b>Filled by VRF</b>
            <p>MagicBlock VRF picks which token lands in which box and who goes first. Only its signer can deliver the result.</p>
          </div>
          <div>
            <b>Committed up front</b>
            <p>A hash of every box is posted before the first one opens. At the end the randomness is published and your browser re-checks all of them.</p>
          </div>
          <div>
            <b>Pick, then unwrap</b>
            <p>Choosing a box is final. Its contents come out one slot later, so a simulated transaction can't sneak a look.</p>
          </div>
        </div>
      </section>

      <section className="l-cta">
        <h2>Five seats are waiting.</h2>
        <Link className="btn-primary" to="/play?players=5">
          Sit down
        </Link>
      </section>
      <footer className="l-foot">Built for Solana Blitz v11 · devnet play money · prices from MagicBlock's oracle</footer>
    </div>
  );
}
