// Canvas-drawn textures: wrapping paper, knit sweaters, faces, wood. Cached, made once per variant.
import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();
function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = 1) {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  cache.set(key, t);
  return t;
}

/** Slight paper grain so flat colours read as printed paper. */
function grain(g: CanvasRenderingContext2D, w: number, h: number, a = 0.05) {
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 255 * a;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

export interface Wrap {
  base: string;
  ink: string;
  ribbon: string;
  pattern: 'stripes' | 'dots' | 'snow' | 'plaid' | 'stars' | 'trees';
}

export const WRAPS: Wrap[] = [
  { base: '#c8102e', ink: '#fff4e4', ribbon: '#f4c25b', pattern: 'snow' },
  { base: '#17482f', ink: '#f4c25b', ribbon: '#c8102e', pattern: 'stars' },
  { base: '#fbf3e4', ink: '#c8102e', ribbon: '#17482f', pattern: 'stripes' },
  { base: '#1f3f8a', ink: '#ffffff', ribbon: '#e8e8f0', pattern: 'dots' },
  { base: '#8a1538', ink: '#f6c66a', ribbon: '#f6c66a', pattern: 'plaid' },
  { base: '#e9dcc4', ink: '#2f7a52', ribbon: '#c8102e', pattern: 'trees' },
  { base: '#5b2a86', ink: '#ffd9f0', ribbon: '#ffd166', pattern: 'dots' },
  { base: '#0f6e6a', ink: '#ffffff', ribbon: '#ff6b6b', pattern: 'stripes' },
];

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

function flake(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save();
  g.translate(x, y);
  g.lineWidth = r * 0.16;
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    g.rotate(Math.PI / 3);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    g.moveTo(0, -r * 0.55);
    g.lineTo(r * 0.25, -r * 0.8);
    g.moveTo(0, -r * 0.55);
    g.lineTo(-r * 0.25, -r * 0.8);
    g.stroke();
  }
  g.restore();
}

export function wrapTexture(i: number) {
  const w = WRAPS[i % WRAPS.length];
  return make(`wrap${i % WRAPS.length}`, 512, 512, (g) => {
    g.fillStyle = w.base;
    g.fillRect(0, 0, 512, 512);
    g.fillStyle = w.ink;
    g.strokeStyle = w.ink;
    if (w.pattern === 'stripes') {
      g.save();
      g.translate(256, 256);
      g.rotate(-Math.PI / 4);
      for (let k = -12; k < 12; k++) g.fillRect(k * 64, -600, 26, 1200);
      g.restore();
    } else if (w.pattern === 'dots') {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        g.beginPath();
        g.arc(x * 64 + (y % 2) * 32 + 16, y * 64 + 32, 11, 0, Math.PI * 2);
        g.fill();
      }
    } else if (w.pattern === 'snow') {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) flake(g, x * 128 + (y % 2) * 64 + 32, y * 128 + 64, 30);
      for (let k = 0; k < 60; k++) {
        g.beginPath();
        g.arc((k * 97) % 512, (k * 151) % 512, 3, 0, Math.PI * 2);
        g.fill();
      }
    } else if (w.pattern === 'stars') {
      for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) star(g, x * 86 + (y % 2) * 43 + 20, y * 86 + 40, y % 3 ? 14 : 22);
    } else if (w.pattern === 'plaid') {
      g.globalAlpha = 0.35;
      for (let k = 0; k < 8; k++) {
        g.fillRect(k * 64, 0, 22, 512);
        g.fillRect(0, k * 64, 512, 22);
      }
      g.globalAlpha = 0.8;
      for (let k = 0; k < 8; k++) {
        g.fillRect(k * 64 + 40, 0, 4, 512);
        g.fillRect(0, k * 64 + 40, 512, 4);
      }
      g.globalAlpha = 1;
    } else {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const cx = x * 128 + (y % 2) * 64 + 40;
        const cy = y * 128 + 30;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx - 26, cy + 60);
        g.lineTo(cx + 26, cy + 60);
        g.closePath();
        g.fill();
        g.fillRect(cx - 5, cy + 60, 10, 12);
      }
    }
    grain(g, 512, 512, 0.06);
  });
}

/** Fabric grooves for satin ribbon. */
export function ribbonTexture() {
  return make('ribbon', 64, 256, (g) => {
    const grad = g.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, '#bbb');
    grad.addColorStop(0.15, '#fff');
    grad.addColorStop(0.5, '#ddd');
    grad.addColorStop(0.85, '#fff');
    grad.addColorStop(1, '#aaa');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 256);
    g.globalAlpha = 0.12;
    for (let x = 0; x < 64; x += 4) {
      g.fillStyle = x % 8 ? '#000' : '#fff';
      g.fillRect(x, 0, 1, 256);
    }
  });
}

/** Knit sweater: base colour with stitched rows and a zigzag band. */
export function knitTexture(color: string, accent: string) {
  return make(`knit${color}${accent}`, 256, 256, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 256);
    g.globalAlpha = 0.18;
    g.fillStyle = '#000';
    for (let y = 0; y < 256; y += 8) for (let x = 0; x < 256; x += 8) {
      g.beginPath();
      g.ellipse(x + 2, y + 4, 2.2, 3.6, 0.5, 0, Math.PI * 2);
      g.ellipse(x + 6, y + 4, 2.2, 3.6, -0.5, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = accent;
    for (const y0 of [96, 136]) {
      for (let x = 0; x < 256; x += 16) {
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x + 8, y0 - 8);
        g.lineTo(x + 16, y0);
        g.lineTo(x + 16, y0 + 6);
        g.lineTo(x + 8, y0 - 2);
        g.lineTo(x, y0 + 6);
        g.fill();
      }
    }
    g.fillStyle = '#fff';
    for (let x = 8; x < 256; x += 32) star(g, x, 116, 5);
  });
}

export type Mood = 'idle' | 'happy' | 'smug' | 'shock' | 'sad' | 'think' | 'blink';

/** Face drawn on the front of the head sphere (u 0.25..0.75 is the front). */
export function faceTexture(skin: string, mood: Mood) {
  return make(`face${skin}${mood}`, 512, 256, (g) => {
    g.fillStyle = skin;
    g.fillRect(0, 0, 512, 256);
    // the sphere's front (−Z) maps to u≈0.75
    const cx = 384;
    const cy = 136;
    g.fillStyle = 'rgba(255,120,140,.35)';
    g.beginPath();
    g.ellipse(cx - 46, cy + 22, 16, 10, 0, 0, Math.PI * 2);
    g.ellipse(cx + 46, cy + 22, 16, 10, 0, 0, Math.PI * 2);
    g.fill();
    const eye = (x: number) => {
      g.fillStyle = '#1b1410';
      if (mood === 'blink' || mood === 'happy') {
        g.lineWidth = 6;
        g.strokeStyle = '#1b1410';
        g.beginPath();
        if (mood === 'happy') g.arc(x, cy + 4, 12, Math.PI * 1.1, Math.PI * 1.9);
        else {
          g.moveTo(x - 12, cy);
          g.lineTo(x + 12, cy);
        }
        g.stroke();
        return;
      }
      const ry = mood === 'shock' ? 17 : mood === 'smug' ? 7 : 14;
      g.beginPath();
      g.ellipse(x, cy, mood === 'shock' ? 14 : 11, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(x + 4, cy - 5, 4, 0, Math.PI * 2);
      g.fill();
    };
    eye(cx - 30);
    eye(cx + 30);
    // brows
    g.strokeStyle = 'rgba(40,25,15,.85)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    const brow = (x: number, dir: number) => {
      g.beginPath();
      if (mood === 'shock') {
        g.moveTo(x - 12, cy - 34);
        g.quadraticCurveTo(x, cy - 44, x + 12, cy - 34);
      } else if (mood === 'sad') {
        g.moveTo(x - 12, cy - 24 - dir * 6);
        g.lineTo(x + 12, cy - 24 + dir * 6);
      } else if (mood === 'smug' || mood === 'think') {
        g.moveTo(x - 12, cy - 24 + dir * 4);
        g.lineTo(x + 12, cy - 24 - dir * 4);
      } else {
        g.moveTo(x - 11, cy - 26);
        g.quadraticCurveTo(x, cy - 31, x + 11, cy - 26);
      }
      g.stroke();
    };
    brow(cx - 30, -1);
    brow(cx + 30, 1);
    // mouth
    g.fillStyle = '#7a2230';
    g.strokeStyle = '#7a2230';
    g.lineWidth = 5;
    g.beginPath();
    if (mood === 'shock') {
      g.ellipse(cx, cy + 40, 10, 13, 0, 0, Math.PI * 2);
      g.fill();
    } else if (mood === 'sad') {
      g.arc(cx, cy + 52, 14, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
    } else if (mood === 'smug') {
      g.moveTo(cx - 14, cy + 36);
      g.quadraticCurveTo(cx + 2, cy + 46, cx + 18, cy + 30);
      g.stroke();
    } else if (mood === 'think') {
      g.moveTo(cx - 8, cy + 40);
      g.lineTo(cx + 10, cy + 38);
      g.stroke();
    } else if (mood === 'happy') {
      g.moveTo(cx - 18, cy + 30);
      g.quadraticCurveTo(cx, cy + 56, cx + 18, cy + 30);
      g.closePath();
      g.fill();
    } else {
      g.moveTo(cx - 13, cy + 34);
      g.quadraticCurveTo(cx, cy + 44, cx + 13, cy + 34);
      g.stroke();
    }
  });
}

export function woodTexture() {
  return make(
    'wood',
    512,
    512,
    (g) => {
      for (let k = 0; k < 8; k++) {
        const l = 34 + ((k * 37) % 9);
        g.fillStyle = `hsl(24, 42%, ${l}%)`;
        g.fillRect(0, k * 64, 512, 64);
        g.globalAlpha = 0.18;
        g.strokeStyle = '#2a1408';
        for (let s = 0; s < 9; s++) {
          g.beginPath();
          const y = k * 64 + 6 + s * 6;
          g.moveTo(0, y);
          for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x / 40 + s + k) * 2);
          g.stroke();
        }
        g.globalAlpha = 0.5;
        g.fillStyle = '#1c0d05';
        g.fillRect(0, k * 64, 512, 2);
        g.fillRect(((k * 173) % 400) + 40, k * 64, 2, 64);
        g.globalAlpha = 1;
      }
    },
    6,
  );
}

export function feltTexture() {
  return make('felt', 256, 256, (g) => {
    g.fillStyle = '#1d5c45';
    g.fillRect(0, 0, 256, 256);
    grain(g, 256, 256, 0.08);
  });
}

export function rugTexture() {
  return make('rug', 512, 512, (g) => {
    g.fillStyle = '#7c1424';
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = '#e9c77b';
    for (let r = 250; r > 40; r -= 34) {
      g.lineWidth = r % 68 === 0 ? 10 : 4;
      g.beginPath();
      g.arc(256, 256, r, 0, Math.PI * 2);
      g.stroke();
    }
    grain(g, 512, 512, 0.1);
  });
}
