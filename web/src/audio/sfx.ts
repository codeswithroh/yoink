// YOINK procedural audio. Web Audio API only, zero asset files, no dependencies.
// Call initAudio() from the first pointerdown/keydown (browsers block audio before a gesture).
// Key: everything sits in D major so stingers always agree with the music.

export type Tier = 'dud' | 'common' | 'rare' | 'grail';
export type MusicMode = 'lobby' | 'game' | 'off';
export type Emote = 'laugh' | 'shock' | 'fire' | 'clap';

let ctx: AudioContext | null = null;
let master!: GainNode;
let sfxBus!: GainNode;
let uiBus!: GainNode;
let musicBus!: GainNode;
let musicDuck!: GainNode;
let verbSend!: GainNode;
let noiseBuf!: AudioBuffer;
let muted = readMuted();

const dB = (d: number): number => Math.pow(10, d / 20);
const mtof = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** Random pitch ratio within +-cents. Stops repeated sounds from sounding like a machine gun. */
const jit = (cents = 30): number => Math.pow(2, rnd(-cents, cents) / 1200);
/** Random gain multiplier within +-db. */
const gj = (db = 1.5): number => dB(rnd(-db, db));
const PENTA = [0, 2, 4, 7, 9]; // D major pentatonic offsets: never clashes

function readMuted(): boolean {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem('yoink.muted') === '1'; } catch { return false; }
}

function ready(): AudioContext | null {
  if (!ctx) return null;
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

const lastPlayed: Record<string, number> = {};
/** Per-sound cooldown so spam (hover sweeps, fast ticks) never stacks into mush. */
function gate(key: string, ms: number): boolean {
  const t = performance.now();
  if (t - (lastPlayed[key] ?? -1e9) < ms) return false;
  lastPlayed[key] = t;
  return true;
}

export function initAudio(): void {
  if (ctx) { void ctx.resume(); return; }
  const w = window as unknown as { webkitAudioContext?: typeof AudioContext };
  const Ctor = window.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return;
  const c = new Ctor({ latencyHint: 'interactive' });
  ctx = c;

  const comp = c.createDynamicsCompressor(); // bus glue + safety limiter
  comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 4;
  comp.attack.value = 0.003; comp.release.value = 0.15;
  comp.connect(c.destination);

  master = c.createGain(); master.gain.value = muted ? 0 : dB(-3); master.connect(comp);
  sfxBus = c.createGain(); sfxBus.gain.value = dB(-4); sfxBus.connect(master);
  uiBus = c.createGain(); uiBus.gain.value = dB(-10); uiBus.connect(master);
  musicDuck = c.createGain(); musicDuck.gain.value = 1; musicDuck.connect(master);
  musicBus = c.createGain(); musicBus.gain.value = dB(-14); musicBus.connect(musicDuck);

  // White noise buffer shared by every noise voice.
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  // Small synthetic room: decaying stereo noise impulse.
  const ir = c.createBuffer(2, Math.floor(c.sampleRate * 1.6), c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const b = ir.getChannelData(ch);
    for (let i = 0; i < b.length; i++) b[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / b.length, 3);
  }
  const verb = c.createConvolver(); verb.buffer = ir;
  const verbOut = c.createGain(); verbOut.gain.value = dB(-8);
  verbSend = c.createGain(); verbSend.gain.value = 1;
  verbSend.connect(verb); verb.connect(verbOut); verbOut.connect(master);
}

export function setMuted(m: boolean): void {
  muted = m;
  try { localStorage.setItem('yoink.muted', m ? '1' : '0'); } catch { /* private mode */ }
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.cancelScheduledValues(t);
  master.gain.setTargetAtTime(m ? 0 : dB(-3), t, 0.05);
}
export const isMuted = (): boolean => muted;

// ---------------------------------------------------------------- voices

interface VoiceOpts {
  type?: OscillatorType; gain?: number; attack?: number; hold?: number;
  glide?: number; filter?: number; q?: number; bus?: AudioNode; verb?: number;
  vibrato?: number; pan?: number; detune?: number;
}

function out(c: AudioContext, g: GainNode, o: VoiceOpts): void {
  let node: AudioNode = g;
  if (o.pan) { const p = c.createStereoPanner(); p.pan.value = o.pan; g.connect(p); node = p; }
  node.connect(o.bus ?? sfxBus);
  if (o.verb) { const s = c.createGain(); s.gain.value = o.verb; node.connect(s); s.connect(verbSend); }
}

function env(g: GainNode, t: number, dur: number, o: VoiceOpts): void {
  const a = o.attack ?? 0.004, h = o.hold ?? 0, peak = (o.gain ?? 0.3) * gj(1);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + h);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + h + 0.01));
}

/** One oscillator note with envelope, optional pitch glide, filter, vibrato. */
function tone(freq: number, t: number, dur: number, o: VoiceOpts = {}): void {
  const c = ctx!;
  const osc = c.createOscillator(); const g = c.createGain();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t);
  if (o.glide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.glide), t + dur);
  if (o.detune) osc.detune.value = o.detune;
  if (o.vibrato) {
    const lfo = c.createOscillator(); const lg = c.createGain();
    lfo.frequency.value = 6; lg.gain.value = freq * o.vibrato;
    lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + dur + 0.05);
  }
  let src: AudioNode = osc;
  if (o.filter) {
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.filter; f.Q.value = o.q ?? 0.7;
    osc.connect(f); src = f;
  }
  src.connect(g); env(g, t, dur, o); out(c, g, o);
  osc.start(t); osc.stop(t + dur + 0.05);
}

/** Filtered noise burst; `sweep` moves the band centre over the duration. */
function noise(t: number, dur: number, freq: number, o: VoiceOpts & { sweep?: number; ftype?: BiquadFilterType } = {}): void {
  const c = ctx!;
  const s = c.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = c.createBiquadFilter(); f.type = o.ftype ?? 'bandpass'; f.Q.value = o.q ?? 1.2;
  f.frequency.setValueAtTime(freq, t);
  if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + dur);
  const g = c.createGain();
  s.connect(f); f.connect(g); env(g, t, dur, o); out(c, g, o);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}

/** Bell: fundamental plus inharmonic partials (2.76x, 5.4x) like a struck bar. */
function bell(freq: number, t: number, gain = 0.15, o: VoiceOpts = {}): void {
  tone(freq, t, 0.9, { ...o, gain, verb: o.verb ?? 0.35 });
  tone(freq * 2.76, t, 0.35, { ...o, gain: gain * 0.35 });
  tone(freq * 5.4, t, 0.12, { ...o, gain: gain * 0.15 });
}

function duck(db: number, hold: number): void {
  if (!ctx) return;
  const g = musicDuck.gain, t = ctx.currentTime;
  g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(dB(-db), t + 0.04);
  g.setValueAtTime(dB(-db), t + 0.04 + hold);
  g.linearRampToValueAtTime(1, t + hold + 0.7);
}

// ---------------------------------------------------------------- UI

/** Hover over a box. Pass the box index: each box gets its own pentatonic note, so sweeping across the row plays a little run. */
export function playHover(index = 0): void {
  const c = ready(); if (!c || !gate('hover', 45)) return;
  const m = 74 + PENTA[index % 5] + 12 * (Math.floor(index / 5) % 2);
  tone(mtof(m) * jit(8), c.currentTime, 0.12, { type: 'triangle', gain: 0.07, bus: uiBus, pan: rnd(-0.2, 0.2) });
}

export function playClick(): void {
  const c = ready(); if (!c || !gate('click', 30)) return;
  const t = c.currentTime;
  noise(t, 0.012, 4000 * jit(80), { gain: 0.25, q: 2, bus: uiBus });
  tone(1400 * jit(60), t, 0.04, { gain: 0.08, bus: uiBus });
}

/** Choose a box: soft thump + rising fifth (D5 -> A5). */
export function playPick(): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  tone(160, t, 0.12, { glide: 60, gain: 0.35 });
  tone(mtof(74), t, 0.12, { type: 'triangle', gain: 0.12 });
  tone(mtof(81), t + 0.07, 0.22, { type: 'triangle', gain: 0.14, verb: 0.2 });
}

// ---------------------------------------------------------------- opening a gift

/** Box rattle. intensity 0..1 scales loudness and number of hits. */
export function playShake(intensity = 0.6): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime, hits = 3 + Math.round(intensity * 3);
  for (let i = 0; i < hits; i++) {
    const tt = t + i * rnd(0.025, 0.045);
    noise(tt, 0.05, rnd(700, 1400), { gain: 0.18 * (0.5 + intensity), q: 3, pan: rnd(-0.3, 0.3) });
  }
  tone(220 * jit(50), t, 0.08, { type: 'triangle', gain: 0.12 * (0.5 + intensity), glide: 140 }); // cardboard knock
}

/** Ribbon pull: accelerating zip clicks over a rising whistle (~380 ms). */
export function playRibbon(): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  let tt = 0;
  for (let i = 0; i < 16; i++) { noise(t + tt, 0.015, 2500 + i * 180, { gain: 0.12, q: 4 }); tt += 0.035 - i * 0.0017; }
  tone(300, t, 0.38, { glide: 900, gain: 0.05, type: 'triangle' });
}

/** Lid pop: cork-style pitch drop plus an air puff. */
export function playLidPop(): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  tone(900 * jit(40), t, 0.06, { glide: 180, gain: 0.4 });
  noise(t, 0.18, 1800, { sweep: 600, gain: 0.2, q: 0.8 });
}

/**
 * Riser that runs while the lid strains. Identical for every tier for the first 75%,
 * then tells on itself in the last ~250 ms (Genshin meteor-colour logic):
 * grail keeps climbing into shimmer, dud deflates. That late tell is the near-miss beat.
 */
export function playRiser(dur: number, tier: Tier): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime, split = dur * 0.75;
  noise(t, dur, 400, { sweep: tier === 'dud' ? 900 : 5000, gain: 0.12, attack: dur * 0.6, q: 2 });
  tone(mtof(62), t, split, { glide: mtof(74), gain: 0.06, attack: split * 0.8, type: 'sawtooth', filter: 1800 });
  const endF = tier === 'dud' ? mtof(66) : tier === 'grail' ? mtof(93) : mtof(81);
  tone(mtof(74), t + split, dur - split + 0.05, { glide: endF, gain: 0.07, type: 'sawtooth', filter: 2400 });
  if (tier === 'grail') for (let i = 0; i < 8; i++) tone(mtof(93 + PENTA[i % 5]), t + split + i * 0.03, 0.15, { gain: 0.03 });
}

/** The payoff. Bigger tier = more layers, longer tail, louder ducking. */
export function playReveal(tier: Tier): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  if (tier === 'dud') {
    // Near miss then sad trombone: two rising notes that give up. Funny, not punishing.
    tone(mtof(62), t, 0.12, { type: 'triangle', gain: 0.12 });
    tone(mtof(66), t + 0.1, 0.12, { type: 'triangle', gain: 0.12 });
    [57, 56, 55].forEach((m, i) =>
      tone(mtof(m), t + 0.3 + i * 0.22, 0.24, { type: 'sawtooth', gain: 0.14, filter: 900 }));
    tone(mtof(54), t + 0.96, 0.7, { type: 'sawtooth', gain: 0.14, filter: 800, vibrato: 0.02, hold: 0.3 });
    duck(3, 1.2);
    return;
  }
  // Common: quick major arpeggio + sparkle.
  const arp = tier === 'common' ? [74, 78, 81] : [74, 78, 81, 86];
  const gap = tier === 'grail' ? 0.07 : 0.06;
  arp.forEach((m, i) => bell(mtof(m), t + i * gap, 0.14));
  noise(t, 0.4, 6000, { sweep: 9000, gain: 0.05, ftype: 'highpass' });
  if (tier === 'common') { duck(3, 0.6); return; }
  // Rare: held Dmaj9 shimmer under the arpeggio.
  const end = t + arp.length * gap;
  [62, 66, 69, 73, 76].forEach((m) =>
    tone(mtof(m + 12), end, 1.6, { type: 'triangle', gain: 0.045, attack: 0.05, hold: 0.4, vibrato: 0.004, verb: 0.5 }));
  if (tier === 'rare') { duck(6, 1.2); return; }
  // Grail: sub boom, crash, brass hit, coin shower.
  tone(120, t, 0.9, { glide: 38, gain: 0.6 });
  noise(t, 1.4, 5000, { ftype: 'highpass', gain: 0.18, verb: 0.6 });
  [50, 57, 62, 66].forEach((m) =>
    tone(mtof(m), end, 1.2, { type: 'sawtooth', gain: 0.07, filter: 2200, attack: 0.02, hold: 0.25, verb: 0.4 }));
  for (let i = 0; i < 22; i++) {
    const m = 86 + PENTA[Math.floor(Math.random() * 5)] + (Math.random() < 0.4 ? 12 : 0);
    tone(mtof(m), end + 0.1 + Math.random() * 1.3, 0.12, { type: 'square', gain: 0.03, filter: 6000, pan: rnd(-0.8, 0.8) });
  }
  duck(10, 2.2);
}

/**
 * Full open sequence. Returns the ms offset when the lid pops, so the 3D animation can sync
 * its reveal frame to it. Timeline: shakes 0/240/480 ms, ribbon 700 ms, riser, pop, reveal.
 */
export function playOpen(tier: Tier): number {
  if (!ready()) return 0;
  const at = (ms: number, fn: () => void): void => { setTimeout(fn, ms); };
  at(0, () => playShake(0.4)); at(240, () => playShake(0.6)); at(480, () => playShake(0.9));
  at(700, playRibbon);
  const riser = 900;
  at(1080, () => playRiser(riser / 1000, tier));
  const pop = 1080 + riser;
  at(pop, playLidPop);
  at(pop + 40, () => playReveal(tier));
  return pop;
}

// ---------------------------------------------------------------- live value

let streak = 0, lastTick = 0;
/** Gift value moved. Consecutive ups climb the pentatonic scale (Balatro-style); any down resets it. */
export function valueTick(dir: 'up' | 'down'): void {
  const c = ready(); if (!c || !gate('tick', 80)) return;
  const t = c.currentTime;
  if (t - lastTick > 0.9) streak = 0;
  lastTick = t;
  if (dir === 'up') {
    const m = Math.min(98, 79 + PENTA[streak % 5] + 12 * Math.floor(streak / 5));
    tone(mtof(m), t, 0.08, { type: 'triangle', gain: 0.07, bus: uiBus });
    streak++;
  } else {
    streak = 0;
    tone(mtof(67) * jit(15), t, 0.11, { type: 'triangle', gain: 0.06, glide: mtof(63), bus: uiBus });
  }
}

// ---------------------------------------------------------------- steals

/** The yoink: whoosh + slide whistle + pop + cheeky "ta-da". pan -1..1 = where the thief sits. */
export function playYoink(pan = 0): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  noise(t, 0.28, 400, { sweep: 4500, gain: 0.3, q: 1.5, pan, attack: 0.12 });
  tone(500 * jit(30), t, 0.24, { glide: 1700, gain: 0.12, vibrato: 0.01, pan });
  tone(1300, t + 0.25, 0.06, { glide: 300, gain: 0.3 });
  tone(mtof(79), t + 0.3, 0.1, { type: 'square', gain: 0.07, filter: 3000 });
  tone(mtof(86), t + 0.4, 0.3, { type: 'square', gain: 0.08, filter: 3000, verb: 0.3 });
  duck(5, 0.6);
}

/** Played only for the player who got robbed: "dun dun DUNN" minor-third stab. */
export function playVictim(): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  const stab = (m: number, at: number, len: number): void => {
    tone(mtof(m), at, len, { type: 'sawtooth', gain: 0.12, filter: 1200, verb: 0.4, hold: len * 0.4 });
    tone(mtof(m - 12), at, len, { type: 'sawtooth', gain: 0.1, filter: 700, hold: len * 0.4 });
  };
  stab(50, t, 0.16); stab(50, t + 0.2, 0.16); stab(53, t + 0.42, 0.9);
  tone(90, t + 0.42, 0.5, { glide: 45, gain: 0.4 });
  duck(7, 1.1);
}

/** Gift locked after its 2nd yoink: metallic clank + latch click. */
export function playLock(): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  [523, 1187, 1849, 2631].forEach((f, i) =>
    tone(f * jit(10), t, 0.35 - i * 0.06, { type: 'square', gain: 0.04, filter: 5000 }));
  tone(140, t, 0.15, { glide: 70, gain: 0.35 });
  noise(t + 0.12, 0.02, 3500, { gain: 0.3, q: 3 });
}

// ---------------------------------------------------------------- turns and clock

/** Your turn: bright rising fifth on bells. Someone else's: one soft marimba note. */
export function playTurnStart(isMine: boolean): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  if (isMine) { bell(mtof(81), t, 0.16); bell(mtof(88), t + 0.11, 0.18); duck(4, 0.5); }
  else tone(mtof(74), t, 0.25, { type: 'sine', gain: 0.08, bus: uiBus });
}

/**
 * Call once per second with seconds left on the 15 s clock.
 * >5: quiet clock tick. 5..1: louder, pitch climbs a semitone per second.
 * <=3: adds a heartbeat and a half-second off-tick, so the clock feels like it speeds up.
 * 0: timeout buzzer.
 */
export function countdownTick(secondsLeft: number): void {
  const c = ready(); if (!c) return;
  if (secondsLeft <= 0) { playTimeout(); return; }
  const t = c.currentTime;
  if (secondsLeft > 5) {
    noise(t, 0.02, (secondsLeft % 2 ? 2600 : 2100) * jit(10), { gain: 0.1, q: 6, bus: uiBus });
    return;
  }
  const m = 81 + (5 - secondsLeft);
  tone(mtof(m), t, 0.09, { type: 'square', gain: 0.06, filter: 4000 });
  noise(t, 0.03, 1800, { gain: 0.22, q: 5 });
  if (secondsLeft <= 3) {
    tone(70, t, 0.12, { glide: 45, gain: 0.35 }); tone(65, t + 0.16, 0.1, { glide: 42, gain: 0.25 });
    tone(mtof(m), t + 0.5, 0.06, { type: 'square', gain: 0.035, filter: 3000 });
  }
}

export function playTimeout(): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  tone(110, t, 0.5, { type: 'sawtooth', gain: 0.12, filter: 900, hold: 0.3 });
  tone(116.5, t, 0.5, { type: 'sawtooth', gain: 0.12, filter: 900, hold: 0.3 });
  duck(6, 0.6);
}

// ---------------------------------------------------------------- end + emotes

/** Final fanfare. won=true gets the full brass cadence and coin shower. */
export function playGameEnd(won: boolean): void {
  const c = ready(); if (!c) return;
  const t = c.currentTime;
  duck(30, 3.5);
  const chords = won ? [[62, 66, 69], [67, 71, 74], [69, 73, 76], [74, 78, 81, 86]] : [[62, 66, 69], [67, 71, 74], [62, 66, 69]];
  chords.forEach((ch, i) => {
    const at = t + i * 0.28, last = i === chords.length - 1;
    ch.forEach((m) => tone(mtof(m), at, last ? 1.8 : 0.26,
      { type: 'sawtooth', gain: 0.06, filter: 2600, attack: 0.015, hold: last ? 0.6 : 0.1, verb: 0.4, vibrato: last ? 0.004 : 0 }));
    tone(mtof(ch[0] - 24), at, 0.4, { glide: mtof(ch[0] - 26), gain: 0.3 }); // timpani-ish
  });
  if (won) {
    const end = t + (chords.length - 1) * 0.28;
    noise(end, 2, 900, { gain: 0.12, attack: 0.3, q: 0.5, verb: 0.5 }); // crowd-like swell
    for (let i = 0; i < 30; i++)
      tone(mtof(86 + PENTA[i % 5] + (i % 3 === 0 ? 12 : 0)), end + Math.random() * 1.8, 0.12,
        { type: 'square', gain: 0.025, filter: 6000, pan: rnd(-0.9, 0.9) });
  }
}

export function playEmote(kind: Emote, pan = 0): void {
  const c = ready(); if (!c || !gate('emote-' + kind, 250)) return;
  const t = c.currentTime;
  if (kind === 'laugh') {
    for (let i = 0; i < 4; i++) tone(mtof(76 - i * 2) * jit(20), t + i * 0.09, 0.07, { type: 'square', gain: 0.06, filter: 1400, q: 4, pan });
  } else if (kind === 'shock') {
    tone(400, t, 0.18, { glide: 1400, gain: 0.1, pan }); noise(t, 0.25, 1200, { gain: 0.1, attack: 0.05, pan });
  } else if (kind === 'fire') {
    for (let i = 0; i < 10; i++) noise(t + Math.random() * 0.4, 0.02, rnd(1500, 5000), { gain: 0.15, q: 3, pan });
    noise(t, 0.45, 300, { sweep: 1200, gain: 0.12, ftype: 'lowpass', pan });
  } else {
    for (let i = 0; i < 6; i++) noise(t + i * rnd(0.06, 0.1), 0.03, 1500 * jit(200), { gain: 0.25, q: 1.5, pan: pan + rnd(-0.3, 0.3) });
  }
}

// ---------------------------------------------------------------- music

let mode: MusicMode = 'off';
let intensity = 0; // 0 calm, 1 mid-game, 2 final 2 turns
let step = 0, nextTime = 0;
let timer: ReturnType<typeof setInterval> | undefined;

// Lobby: Dmaj7 Bm7 Gmaj7 A7 (I vi IV V), 92 BPM, music box + sleigh bells.
const LOBBY = [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 67]];
// Game: Bm G D A (vi IV I V), 124 BPM, plucks + bass + kick, layers by intensity.
const GAME = [[71, 74, 78], [67, 71, 74], [74, 78, 81], [69, 73, 76]];
const GAME_BASS = [47, 43, 50, 45];

function bpm(): number { return mode === 'lobby' ? 92 : 124 + (intensity === 2 ? 8 : 0); }

function lobbyStep(s: number, t: number): void {
  const bar = Math.floor(s / 16) % 4, i = s % 16, ch = LOBBY[bar], o = { bus: musicBus };
  if (i === 0) {
    const len = (60 / bpm()) * 4 * 0.95;
    ch.forEach((m) => tone(mtof(m), t, len, { ...o, type: 'triangle', gain: 0.05, attack: 0.3, hold: len * 0.5, filter: 1400 }));
    tone(mtof(ch[0] - 24), t, len * 0.5, { ...o, type: 'triangle', gain: 0.12 });
  }
  if (i === 0 || i === 8) tone(110, t, 0.18, { ...o, glide: 45, gain: 0.18 });
  if ([0, 3, 6, 8, 10, 12, 14].includes(i) && Math.random() < 0.85) {
    const m = ch[(i / 2 + bar) % ch.length | 0] + 12;
    tone(mtof(m), t, 0.5, { ...o, gain: 0.06, verb: 0.4 }); tone(mtof(m) * 2.76, t, 0.15, { ...o, gain: 0.012 });
  }
  if (i % 2 === 0) noise(t, i % 8 === 4 ? 0.12 : 0.05, 8000, { ...o, ftype: 'highpass', gain: i % 8 === 4 ? 0.07 : 0.03 });
}

function gameStep(s: number, t: number): void {
  const bar = Math.floor(s / 16) % 4, i = s % 16, ch = GAME[bar], o = { bus: musicBus };
  if (i % 4 === 0) tone(130, t, 0.16, { ...o, glide: 45, gain: 0.25 });
  if (i % 2 === 0) tone(mtof(GAME_BASS[bar] + (i % 4 === 2 ? 12 : 0)), t, 0.14, { ...o, type: 'square', gain: 0.07, filter: 500 });
  if (i % 4 === 2 || (intensity >= 1 && i % 2 === 1)) noise(t, 0.03, 9000, { ...o, ftype: 'highpass', gain: 0.04 });
  if (intensity >= 1 && (i === 4 || i === 12)) noise(t, 0.12, 1800, { ...o, gain: 0.12, q: 0.8 });
  const pluckEvery = intensity === 2 ? 1 : 4;
  if (i % pluckEvery === (pluckEvery === 4 ? 2 : 0))
    tone(mtof(ch[(s / pluckEvery | 0) % ch.length]), t, 0.12, { ...o, type: 'triangle', gain: 0.05, filter: 3000 });
  if (intensity === 2 && s % 64 === 48) noise(t, (60 / bpm()) * 4, 300, { ...o, sweep: 6000, gain: 0.06, attack: 1.5 });
}

function schedule(): void {
  if (!ctx || mode === 'off') return;
  while (nextTime < ctx.currentTime + 0.12) {
    (mode === 'lobby' ? lobbyStep : gameStep)(step, nextTime);
    nextTime += 60 / bpm() / 4;
    step++;
  }
}

/** Start or switch the music loop. 'off' fades out over 0.8 s. */
export function startMusic(m: MusicMode): void {
  const c = ready(); if (!c || m === mode) return;
  if (timer) clearInterval(timer);
  timer = undefined;
  const t = c.currentTime;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setValueAtTime(musicBus.gain.value, t);
  mode = m;
  if (m === 'off') { musicBus.gain.linearRampToValueAtTime(0.0001, t + 0.8); return; }
  musicBus.gain.linearRampToValueAtTime(dB(-14), t + 0.8);
  step = 0; nextTime = t + 0.1;
  timer = setInterval(schedule, 25);
}

/** 0 = calm, 1 = after first yoink (snare + 16th hats), 2 = last two turns (+8 BPM, 16th plucks, risers). */
export function setMusicIntensity(level: 0 | 1 | 2): void { intensity = level; }
