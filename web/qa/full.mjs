// Full-page screenshot. usage: node qa/full.mjs <url> <out.png> [width]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HOME + '/.claude/skills/gstack/node_modules/playwright');
const [url, out, w = '1280'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: +w, height: 900 }, isMobile: +w < 700 });
await p.goto(url, { waitUntil: 'networkidle' });
await p.waitForTimeout(1500);
await p.screenshot({ path: out, fullPage: true });
await b.close();
