// Renders the game's own synth audio (music bed + SFX) for the demo video by tapping ctx.destination.
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.HOME + '/.claude/skills/gstack/node_modules/playwright');
const out = '.shots/video';
const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage();
await p.addInitScript(() => {
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest instanceof AudioDestinationNode) {
      const c = this.context;
      if (!c.__tap) { c.__tap = c.createMediaStreamDestination(); }
      orig.call(this, c.__tap);
    }
    return orig.call(this, dest, ...rest);
  };
});
await p.goto('http://localhost:5174/', { waitUntil: 'networkidle' });
const clip = async (name, ms, code) => {
  const b64 = await p.evaluate(async ({ ms, code }) => {
    const S = await import('/src/audio/sfx.ts');
    S.initAudio(); S.setMuted(false);
    await new Promise((r) => setTimeout(r, 300));
    const ctx = [...Object.values(S)].length && window.__ctxGuess;
    const tap = (await new Promise((r) => { const t = setInterval(() => { const c = window.__lastCtx; if (c) { clearInterval(t); r(c.__tap); } }, 20); }));
    const rec = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
    const chunks = []; rec.ondataavailable = (e) => chunks.push(e.data); rec.start();
    new Function('S', code)(S);
    await new Promise((r) => setTimeout(r, ms));
    rec.stop(); await new Promise((r) => (rec.onstop = r));
    const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  }, { ms, code });
  writeFileSync(`${out}/${name}.webm`, Buffer.from(b64, 'base64'));
  console.log(name);
};
await p.addInitScript(() => {});
await p.evaluate(() => { const C = window.AudioContext; window.AudioContext = class extends C { constructor(...a) { super(...a); window.__lastCtx = this; } }; });
await clip('yoink', 2500, "S.playYoink(0)");
await clip('open', 4000, "S.playOpen('grail')");
await clip('end', 4000, "S.playGameEnd(true)");
await clip('turn', 1500, "S.playTurnStart(true)");
await clip('music', 78000, "S.startMusic('game'); setTimeout(() => S.setMusicIntensity(1), 40000); setTimeout(() => S.setMusicIntensity(2), 58000)");
await b.close();
