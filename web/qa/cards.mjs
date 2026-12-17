// Renders caption overlays and title cards for the demo video.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HOME + '/.claude/skills/gstack/node_modules/playwright');
const out = '.shots/video';
const caps = {
  c1: ['No wallet, no install', 'A burner wallet is made in your browser. Bots fill empty seats.'],
  c2: ['MagicBlock VRF deals the boxes', 'Which token goes in which box, and who goes first.'],
  c3: ['Sealed in a TEE rollup', 'No wallet can read the boxes. Not even ours.'],
  c4: ['15-second shot clock', 'Run by a Hydra crank. Stall and it opens a box for you.'],
  c5: ['Yoink', 'Steal the best gift. Prices tick live, so timing matters.'],
  c6: ['Provably fair', 'Your browser re-derives every box from the VRF output and checks the commitment.'],
  c7: ['Keep your gift', 'Committed to Solana and minted as SPL tokens. Rent is sponsored.'],
};
const css = `*{margin:0;box-sizing:border-box}body{width:1280px;height:720px;font-family:-apple-system,'SF Pro Display','Inter',sans-serif;background:transparent}
.cap{position:absolute;left:40px;bottom:96px;max-width:620px;padding:16px 22px;border-radius:18px;background:rgba(18,12,9,.86);border:1px solid rgba(255,209,102,.35);box-shadow:0 12px 40px rgba(0,0,0,.5)}
.cap b{display:block;color:#ffd166;font-size:28px;font-weight:900;letter-spacing:-.01em}.cap span{display:block;color:#f3e7d6;font-size:18px;margin-top:4px;line-height:1.35}
.card{width:1280px;height:720px;background:radial-gradient(circle at 50% 40%,#2a1c14,#100b08 70%);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff5e6}
.card h1{font-size:120px;font-weight:900;color:#ffd166;letter-spacing:-.02em}.card p{font-size:32px;margin-top:14px;font-weight:700;max-width:900px;line-height:1.3}.card small{margin-top:28px;font-size:20px;color:#c9b8a2}.url{margin-top:30px;font-size:34px;font-weight:900;color:#fff;background:#6c5ce7;padding:14px 28px;border-radius:16px}`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
for (const [k, [t, s]] of Object.entries(caps)) {
  await p.setContent(`<style>${css}</style><div class="cap"><b>${t}</b><span>${s}</span></div>`);
  await p.screenshot({ path: `${out}/${k}.png`, omitBackground: true });
}
await p.setContent(`<style>${css}</style><div class="card"><h1>YOINK</h1><p>The gift swap where every gift is a live crypto price.</p><small>Solana · MagicBlock Private Ephemeral Rollup · VRF · Hydra cranks</small></div>`);
await p.screenshot({ path: `${out}/title.png` });
await p.setContent(`<style>${css}</style><div class="card"><h1>YOINK</h1><p>Open a box or steal a gift. Keep what you hold.</p><div class="url">yoink-game-847.netlify.app</div><small>Built for Solana Blitz v11 · devnet</small></div>`);
await p.screenshot({ path: `${out}/end.png` });
await b.close();
