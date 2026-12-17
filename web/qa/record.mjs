// Records a scripted practice game for the demo video. usage: node qa/record.mjs <outdir>
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HOME + '/.claude/skills/gstack/node_modules/playwright');
const out = process.argv[2] || '.shots/rec';
const CHAIN = process.argv[3] === 'chain';
const W = 1280, H = 720;
const b = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: out, size: { width: W, height: H } } });
const p = await ctx.newPage();
const t0 = Date.now();
const mark = (m) => console.log(((Date.now() - t0) / 1000).toFixed(1), m);
p.on('pageerror', (e) => console.log('pageerror', e.message));
if (!CHAIN) {
await p.goto(`http://localhost:${process.env.PORT || 5174}/`, { waitUntil: 'networkidle' });
mark('landing');
await p.waitForTimeout(3500);
await p.mouse.wheel(0, 700); await p.waitForTimeout(2500);
await p.mouse.wheel(0, 700); await p.waitForTimeout(2500);
}
await p.goto(CHAIN ? `http://localhost:${process.env.PORT || 5174}/play?room=auto` : `http://localhost:${process.env.PORT || 5174}/play?players=5`, { waitUntil: 'networkidle' });
mark('gate');
await p.waitForTimeout(2500);
await p.click('.gate');
mark('sat');
if (CHAIN) {
  await p.waitForFunction(() => window.__yoink.getState().chain?.phase === 'seated', null, { timeout: 30000 });
  for (let i = 0; i < 3; i++) { await p.waitForTimeout(1800); await p.evaluate(() => window.__yoink.getState().addBot()); }
  mark('bots added');
}
const S = () => p.evaluate(() => { const s = window.__yoink.getState(); const r = s.room; return { status: r.status, actor: r.actor, me: s.me, beat: !!s.beat, seats: r.seatCount, owner: r.owner, value: r.owner.map((_, b) => 0) }; });
let acted = 0;
for (let i = 0; i < 600; i++) {
  const s = await S();
  if (s.status === 'ended') break;
  if (s.status === 'live' && s.actor === s.me && !s.beat) {
    await p.waitForTimeout(1600);
    // First turn: open a box. Later turns: yoink the most valuable gift we legally can, else open.
    const choice = await p.evaluate(() => {
      const st = window.__yoink.getState();
      const m = window.__R.botMove(st.room, st.me, st.prices);
      return m.box ?? m.b;
    });
    mark(`act ${choice}`);
    await p.evaluate((b) => window.__yoink.getState().select(b), choice);
    await p.waitForTimeout(900);
    await p.evaluate((b) => window.__yoink.getState().act(b), choice);
    acted++;
    await p.waitForTimeout(2500);
  }
  await p.waitForTimeout(300);
}
mark('ended');
await p.waitForTimeout(7000);
if (CHAIN) {
  await p.waitForSelector('.claim button', { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1500);
  await p.click('.claim button').catch((e) => console.log('no claim button', e.message));
  mark('claim');
  await p.waitForSelector('.claimed', { timeout: 40000 }).catch(() => console.log('claim not confirmed'));
  mark('claimed');
  await p.waitForTimeout(4000);
}
mark('done');
await ctx.close();
await b.close();
