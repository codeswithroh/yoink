// QA harness: drive the app in headless Chromium on the Mac's GPU (Metal) and save screenshots.
// usage: node qa/shoot.mjs <url> <out-prefix> [width] [height] [actions-json]
import { createRequire } from 'module';
const require = createRequire(import.meta.url.replace('/web/qa/', '/web/'));
const { chromium } = require(process.env.HOME + '/.claude/skills/gstack/node_modules/playwright');
const [url, out, w = '1280', h = '800', actionsJson = '[]'] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, isMobile: +w < 700, hasTouch: +w < 700 });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));
await page.goto(url, { waitUntil: 'networkidle' });
console.log('webgl', await page.evaluate(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); return g ? g.getParameter(g.RENDERER) : 'none'; }));
let n = 0;
for (const a of JSON.parse(actionsJson)) {
  if (a.wait) await page.waitForTimeout(a.wait);
  if (a.click) await page.click(a.click, { timeout: 5000 }).catch((e) => errors.push('click ' + a.click + ': ' + e.message.split('\n')[0]));
  if (a.eval) console.log('eval', String(JSON.stringify(await page.evaluate(a.eval))).slice(0, 400));
  if (a.shot) { await page.screenshot({ path: `${out}-${a.shot}.png`, fullPage: !!a.full }); n++; }
  if (a.hover) await page.mouse.move(a.hover[0], a.hover[1], { steps: 8 });
  if (a.tap) await page.mouse.click(a.tap[0], a.tap[1]);
  if (a.scroll) { await page.mouse.wheel(0, a.scroll); }
  if (a.mouse) { await page.mouse.move(a.mouse[0], a.mouse[1]); await page.mouse.down(); await page.mouse.move(a.mouse[2], a.mouse[3], { steps: 12 }); await page.mouse.up(); }
}
if (!n) await page.screenshot({ path: `${out}.png` });
console.log('errors', JSON.stringify(errors.slice(0, 12)));
await browser.close();
