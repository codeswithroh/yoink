import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CameraControls, ContactShadows, Environment, Html, Lightformer, RoundedBox, Sparkles } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import * as R from '../game/rules';
import { EMOJI, LID_POP_MS, SEAT_COLORS, YOINK_MS, useGame } from '../game/store';
import { playHover } from '../audio/sfx';

const TABLE_R = 3;
const SEAT_R = 3.75;
const GIFT_R = 2.2;
const TABLE_Y = 0.8;
const BOX = 0.5;
const BOX_PALETTE = ['#e63946', '#2a9d8f', '#f4a261', '#457b9d', '#8d5fd3', '#e76f51', '#06a77d', '#d62a82'];

// ───────── layout ─────────

function seatAngle(seat: number, me: number, n: number) {
  return (2 * Math.PI * (seat - me)) / n;
}
function ringPos(angle: number, r: number, y: number) {
  return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
}
function slotPos(b: number, n: number) {
  if (n <= 6) {
    const a = (2 * Math.PI * b) / n + Math.PI / n;
    return ringPos(a, n === 2 ? 0.45 : 0.85, TABLE_Y + BOX / 2 + 0.08);
  }
  const inner = b < 3;
  const k = inner ? b : b - 3;
  const m = inner ? 3 : n - 3;
  return ringPos((2 * Math.PI * k) / m + (inner ? 0.4 : 0), inner ? 0.5 : 1.35, TABLE_Y + BOX / 2 + 0.08);
}

// ───────── coin face texture ─────────

const coinCache = new Map<number, THREE.CanvasTexture>();
function coinTexture(asset: number) {
  const hit = coinCache.get(asset);
  if (hit) return hit;
  const a = R.assetOf(asset);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 100, 20, 128, 128, 128);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, a.color);
  grad.addColorStop(1, '#111');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(128, 128, 126, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = a.degen ? '#39ff88' : '#1e2a5a';
  g.stroke();
  g.fillStyle = '#fff';
  g.font = `900 ${a.symbol.length > 4 ? 52 : 70}px system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.5)';
  g.shadowBlur = 8;
  g.fillText(a.symbol, 128, 132);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  coinCache.set(asset, t);
  return t;
}

// ───────── table + room ─────────

function TableTop() {
  return (
    <group>
      <mesh position={[0, TABLE_Y - 0.075, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[TABLE_R, TABLE_R, 0.15, 72]} />
        <meshStandardMaterial color="#1c5a45" roughness={0.92} />
      </mesh>
      <mesh position={[0, TABLE_Y, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[TABLE_R, 0.09, 16, 96]} />
        <meshStandardMaterial color="#6b3f22" roughness={0.45} metalness={0.1} />
      </mesh>
      <mesh position={[0, TABLE_Y / 2 - 0.1, 0]}>
        <cylinderGeometry args={[0.35, 0.6, TABLE_Y - 0.2, 24]} />
        <meshStandardMaterial color="#3d2414" />
      </mesh>
      {/* inner ring marking the box pile */}
      <mesh position={[0, TABLE_Y + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.75, 1.8, 96]} />
        <meshBasicMaterial color="#f5d07a" transparent opacity={0.35} />
      </mesh>
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[30, 64]} />
        <meshStandardMaterial color="#20140e" roughness={1} />
      </mesh>
    </group>
  );
}

function Tree({ position }: { position: [number, number, number] }) {
  const lights = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => {
        const h = (i / 22) * 2.2;
        const r = 0.95 * (1 - h / 2.6);
        const a = i * 2.4;
        return { p: [Math.cos(a) * r, 0.6 + h, Math.sin(a) * r] as [number, number, number], c: ['#ffd166', '#ef476f', '#06d6a0', '#118ab2'][i % 4] };
      }),
    [],
  );
  return (
    <group position={position}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 1 + i * 0.75, 0]} castShadow>
          <coneGeometry args={[1.2 - i * 0.32, 1.3, 9]} />
          <meshStandardMaterial color="#1f6f43" flatShading roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.15, 0.18, 0.6, 8]} />
        <meshStandardMaterial color="#5a3a1a" />
      </mesh>
      <mesh position={[0, 3.15, 0]}>
        <octahedronGeometry args={[0.22]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={3} />
      </mesh>
      {lights.map((l, i) => (
        <mesh key={i} position={l.p}>
          <sphereGeometry args={[0.05, 8, 8]} />
          <meshStandardMaterial color={l.c} emissive={l.c} emissiveIntensity={4} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

// ───────── avatars ─────────

function Avatar({ seat }: { seat: number }) {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  const emotes = useGame((s) => s.emotes);
  const n = room.seatCount;
  const angle = seatAngle(seat, me, n);
  const pos = ringPos(angle, SEAT_R, 0);
  const color = SEAT_COLORS[seat % SEAT_COLORS.length];
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const active = room.actor === seat && room.status === 'live';
  const isVictim = beat?.kind === 'yoink' && beat.victim === seat;
  const isThief = beat?.kind === 'yoink' && beat.actor === seat;
  const winner = room.status === 'ended' && room.winner === seat;
  const myEmote = emotes.filter((e) => e.seat === seat).at(-1);

  useFrame((st) => {
    const t = st.clock.elapsedTime;
    const now = performance.now();
    let y = Math.sin(t * 2 + seat) * 0.03;
    let lean = 0;
    if (isVictim && beat) {
      const k = (now - beat.t0 - YOINK_MS * 0.8) / 500;
      if (k > 0 && k < 1) y += Math.sin(k * Math.PI) * 0.45;
    }
    if (isThief && beat) {
      const k = (now - beat.t0) / 300;
      lean = k < 1 ? k * 0.3 : Math.max(0, 0.3 - (k - 1) * 0.1);
    }
    if (winner) y += Math.abs(Math.sin(t * 5)) * 0.25;
    g.current.position.y = y;
    g.current.rotation.x = lean;
    if (ring.current) {
      ring.current.rotation.z = t * 1.5;
      const s = active ? 1 + Math.sin(t * 6) * 0.05 : 0.001;
      ring.current.scale.setScalar(THREE.MathUtils.lerp(ring.current.scale.x, s, 0.2));
    }
  });

  return (
    <group position={pos} rotation={[0, angle + Math.PI, 0]}>
      <mesh ref={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.62, 0.05, 8, 48]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3} toneMapped={false} />
      </mesh>
      <group ref={g} visible={seat !== me}>
        {/* chair */}
        <mesh position={[0, 0.45, 0.35]} castShadow>
          <boxGeometry args={[0.8, 0.9, 0.12]} />
          <meshStandardMaterial color="#4a2c1a" />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow>
          <capsuleGeometry args={[0.33, 0.55, 6, 16]} />
          <meshToonMaterial color={color} />
        </mesh>
        <mesh position={[0, 1.42, 0]} castShadow>
          <sphereGeometry args={[0.3, 24, 24]} />
          <meshToonMaterial color="#ffe0c2" />
        </mesh>
        {/* eyes look toward the table centre */}
        {[-0.1, 0.1].map((x) => (
          <mesh key={x} position={[x, 1.46, -0.27]}>
            <sphereGeometry args={[0.045, 10, 10]} />
            <meshBasicMaterial color={isVictim ? '#c1121f' : '#1b1b1b'} />
          </mesh>
        ))}
        {/* santa hat */}
        <mesh position={[0, 1.78, 0.02]} rotation={[0.25, 0, 0]}>
          <coneGeometry args={[0.24, 0.45, 16]} />
          <meshToonMaterial color={winner ? '#ffd166' : '#d62828'} />
        </mesh>
        <mesh position={[0, 1.62, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.24, 0.05, 8, 24]} />
          <meshToonMaterial color="#fff" />
        </mesh>
        {seat !== me && (
          <Html position={[0, 2.25, 0]} center distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`tag ${active ? 'tag-active' : ''}`} style={{ borderColor: color }}>
              {room.names[seat]}
              {room.status === 'ended' && <b> ${(room.finalUsd[seat] / 1e6).toFixed(2)}</b>}
            </div>
            {myEmote && performance.now() - myEmote.t0 < 1600 && <div key={myEmote.id} className="emote-pop">{EMOJI[myEmote.kind]}</div>}
          </Html>
        )}
      </group>
      {seat === me && myEmote && performance.now() - myEmote.t0 < 1600 && (
        <Html position={[0, 1.2, -0.6]} center distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div key={myEmote.id} className="emote-pop">{EMOJI[myEmote.kind]}</div>
        </Html>
      )}
    </group>
  );
}


// ───────── confetti ─────────

function Confetti({ origin, color, count, t0 }: { origin: THREE.Vector3; color: string; count: number; t0: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const parts = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        v: new THREE.Vector3((Math.random() - 0.5) * 4, 3 + Math.random() * 4, (Math.random() - 0.5) * 4),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        s: 0.04 + Math.random() * 0.05,
        c: Math.random() < 0.5 ? color : ['#ffffff', '#ffd166', '#ef476f', '#06d6a0'][Math.floor(Math.random() * 4)],
      })),
    [count, color],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    parts.forEach((p, i) => ref.current.setColorAt(i, new THREE.Color(p.c)));
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  }, [parts]);
  useFrame(() => {
    const t = (performance.now() - t0) / 1000;
    parts.forEach((p, i) => {
      const y = origin.y + p.v.y * t - 4.9 * t * t;
      dummy.position.set(origin.x + p.v.x * t * 0.6, Math.max(TABLE_Y + 0.01, y), origin.z + p.v.z * t * 0.6);
      dummy.rotation.set(p.r.x + t * 6, p.r.y + t * 4, 0);
      dummy.scale.setScalar(t > 2.4 ? Math.max(0, p.s * (3.2 - t)) : p.s);
      dummy.updateMatrix();
      ref.current.setMatrixAt(i, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]}>
      <planeGeometry args={[1, 1.6]} />
      <meshStandardMaterial side={THREE.DoubleSide} emissiveIntensity={0.4} />
    </instancedMesh>
  );
}

// ───────── a gift ─────────

const CONFETTI: Record<R.Tier, number> = { dud: 30, common: 70, rare: 140, grail: 260 };

function Gift({ b }: { b: number }) {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  const selected = useGame((s) => s.selected);
  const prices = useGame((s) => s.prices);
  const openPrice = useGame((s) => s.openPrice[b]);
  const select = useGame((s) => s.select);
  const n = room.seatCount;
  const owner = room.owner[b];
  const sealed = owner === R.NONE;
  const picking = beat?.kind === 'pick' && beat.box === b;
  const flying = beat?.kind === 'yoink' && beat.box === b;
  const tier = picking ? beat!.tier : R.tierOf(room.openUsd[b]);
  const [hover, setHover] = useState(false);
  const myTurn = room.actor === me && room.status === 'live' && !beat;
  const legal = myTurn && (sealed ? true : !R.canYoink(room, me, b));
  const locked = room.steals[b] >= R.LOCK_AFTER;

  const g = useRef<THREE.Group>(null!);
  const lid = useRef<THREE.Group>(null!);
  const glow = useRef<THREE.MeshStandardMaterial>(null!);
  const coin = useRef<THREE.Mesh>(null!);
  const arc = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t0: number } | null>(null);
  const prevOwner = useRef(owner);
  const openedAt = useRef<number>(sealed ? 0 : -1);
  const [burst, setBurst] = useState<{ t0: number; at: THREE.Vector3 } | null>(null);

  const target = useMemo(() => {
    if (sealed) return slotPos(b, n);
    const a = seatAngle(owner, me, n);
    return ringPos(a, GIFT_R, TABLE_Y + BOX / 2 + 0.02);
  }, [sealed, owner, me, n, b]);

  // yoink: fly from the old spot to the thief on an arc
  useEffect(() => {
    if (prevOwner.current !== R.NONE && owner !== R.NONE && owner !== prevOwner.current && g.current) {
      arc.current = { from: g.current.position.clone(), to: target.clone(), t0: performance.now() };
    }
    if (prevOwner.current === R.NONE && owner !== R.NONE) {
      openedAt.current = performance.now();
      setBurst({ t0: performance.now(), at: g.current.position.clone().add(new THREE.Vector3(0, 0.3, 0)) });
      setTimeout(() => setBurst(null), 3400);
    }
    prevOwner.current = owner;
  }, [owner, target]);

  useEffect(() => {
    g.current.position.copy(target);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const color = BOX_PALETTE[b % BOX_PALETTE.length];

  useFrame((st, dt) => {
    const t = st.clock.elapsedTime;
    const now = performance.now();
    const p = g.current.position;
    let rotZ = 0;
    let lift = 0;
    let scale = hover && legal ? 1.08 : 1;
    if (arc.current) {
      const k = Math.min(1, (now - arc.current.t0) / (YOINK_MS * 0.75));
      const e = 1 - Math.pow(1 - k, 3);
      p.lerpVectors(arc.current.from, arc.current.to, e);
      p.y += Math.sin(Math.PI * e) * 2.2;
      g.current.rotation.y = e * Math.PI * 2;
      scale *= k < 0.1 ? 1 + k * 2 : k > 0.92 ? 1.15 - (k - 0.92) * 1.5 : 1;
      if (k >= 1) arc.current = null;
    } else {
      p.x = THREE.MathUtils.damp(p.x, target.x, 6, dt);
      p.z = THREE.MathUtils.damp(p.z, target.z, 6, dt);
      if (picking) {
        const k = (now - beat!.t0) / LID_POP_MS[beat!.tier];
        lift = Math.min(1, k * 5) * 0.45;
        const amp = (beat!.tier === 'grail' ? 0.25 : beat!.tier === 'rare' ? 0.17 : 0.1) * Math.min(1, k * 1.2);
        rotZ = Math.sin(now / 1000 * 2 * Math.PI * 14) * amp;
        if (glow.current) glow.current.emissiveIntensity = Math.min(1, k) * 3;
      } else if (sealed) {
        lift = (hover && legal ? 0.15 : 0) + Math.sin(t * 3 + b) * 0.03;
        if (glow.current) glow.current.emissiveIntensity = THREE.MathUtils.damp(glow.current.emissiveIntensity, selected === b ? 1.5 : 0, 8, dt);
      }
      p.y = THREE.MathUtils.damp(p.y, target.y + lift, 10, dt);
      if (!flying) g.current.rotation.y = THREE.MathUtils.damp(g.current.rotation.y, sealed ? b * 0.6 : 0, 4, dt);
    }
    g.current.rotation.z = rotZ;
    const sc = THREE.MathUtils.damp(g.current.scale.x, scale, 10, dt);
    g.current.scale.setScalar(sc);
    // lid flies off after opening
    if (lid.current) {
      if (!sealed && openedAt.current > 0) {
        const k = (now - openedAt.current) / 900;
        lid.current.position.set(0.4 * Math.min(1, k), BOX / 2 + 0.05 + Math.sin(Math.min(1, k) * Math.PI) * 1.3 - Math.max(0, k - 0.5) * 0.6, 0);
        lid.current.rotation.x = Math.min(1, k) * 2.4;
        lid.current.visible = k < 1.1;
      } else if (!sealed) {
        lid.current.visible = false;
      } else {
        lid.current.visible = true;
        lid.current.position.set(0, BOX / 2 + 0.05, 0);
        lid.current.rotation.set(0, 0, 0);
      }
    }
    if (coin.current) {
      const k = openedAt.current > 0 ? Math.min(1, (now - openedAt.current) / 800) : 1;
      coin.current.position.y = BOX / 2 + 0.25 + (1 - Math.pow(1 - k, 4)) * 0.35 + Math.sin(t * 2 + b) * 0.04;
      coin.current.rotation.y = (1 - k) * Math.PI * 4 + t * 0.8;
    }
  });

  const v = R.valueOf(room, b, prices);
  const delta = openPrice > 0 && !sealed ? prices[room.asset[b]] / openPrice - 1 : 0;

  return (
    <>
      <group
        ref={g}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          if (legal) playHover(b);
          document.body.style.cursor = legal ? 'pointer' : 'default';
        }}
        onPointerOut={() => {
          setHover(false);
          document.body.style.cursor = 'default';
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (legal) select(b);
        }}
      >
        {/* invisible fat hit target for phones */}
        <mesh visible={false}>
          <sphereGeometry args={[0.5, 8, 8]} />
        </mesh>
        <RoundedBox args={[BOX, BOX * 0.86, BOX]} radius={0.04} castShadow>
          <meshStandardMaterial ref={glow} color={sealed ? color : '#f1e9da'} emissive={R.TIER_COLOR[tier]} emissiveIntensity={0} roughness={0.5} />
        </RoundedBox>
        {/* ribbons */}
        <mesh>
          <boxGeometry args={[BOX + 0.01, BOX * 0.87, 0.08]} />
          <meshStandardMaterial color="#ffd166" metalness={0.6} roughness={0.3} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.08, BOX * 0.87, BOX + 0.01]} />
          <meshStandardMaterial color="#ffd166" metalness={0.6} roughness={0.3} />
        </mesh>
        <group ref={lid}>
          <RoundedBox args={[BOX + 0.06, 0.1, BOX + 0.06]} radius={0.03}>
            <meshStandardMaterial color={color} roughness={0.5} />
          </RoundedBox>
          {[0.6, -0.6].map((r) => (
            <mesh key={r} position={[r * 0.12, 0.1, 0]} rotation={[0, 0, r]}>
              <torusGeometry args={[0.09, 0.03, 8, 20]} />
              <meshStandardMaterial color="#ffd166" metalness={0.6} roughness={0.3} />
            </mesh>
          ))}
        </group>
        {!sealed && (
          <mesh ref={coin} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.24, 0.24, 0.05, 40]} />
            <meshStandardMaterial attach="material-0" color="#d9b24c" metalness={0.8} roughness={0.25} />
            <meshStandardMaterial attach="material-1" map={coinTexture(room.asset[b])} metalness={0.3} roughness={0.4} />
            <meshStandardMaterial attach="material-2" map={coinTexture(room.asset[b])} metalness={0.3} roughness={0.4} />
          </mesh>
        )}
        {locked && (
          <mesh>
            <boxGeometry args={[BOX + 0.18, BOX + 0.6, BOX + 0.18]} />
            <meshStandardMaterial color="#ffd166" wireframe emissive="#ffb703" emissiveIntensity={2} toneMapped={false} />
          </mesh>
        )}
        {(selected === b || (hover && legal)) && (
          <mesh position={[0, -BOX / 2 + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.42, 0.5, 40]} />
            <meshBasicMaterial color={sealed ? '#ffffff' : '#ff4d6d'} toneMapped={false} />
          </mesh>
        )}
        {!sealed && (
          <Html position={[0, 1.15, 0]} center distanceFactor={8} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`gift-label ${hover && legal ? 'gift-label-hot' : ''}`}>
              <div className="gl-sym" style={{ color: R.assetOf(room.asset[b]).color }}>
                {R.assetOf(room.asset[b]).symbol}
              </div>
              <div className="gl-usd">${v.toFixed(2)}</div>
              <div className={`gl-delta ${delta >= 0 ? 'up' : 'down'}`}>
                {delta >= 0 ? '▲' : '▼'} {(Math.abs(delta) * 100).toFixed(2)}%
              </div>
              <div className="gl-pips">
                {[0, 1].map((i) => (
                  <span key={i} className={i < room.steals[b] ? 'pip on' : 'pip'} />
                ))}
                {locked && <span className="lock">🔒</span>}
                {room.forbidden === b && room.actor === me && <span className="lock">↩✕</span>}
              </div>
            </div>
          </Html>
        )}
        {sealed && hover && legal && (
          <Html position={[0, 0.75, 0]} center distanceFactor={8} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className="hint-chip">{selected === b ? 'tap again to open' : 'open'}</div>
          </Html>
        )}
      </group>
      {burst && <Confetti origin={burst.at} color={R.TIER_COLOR[tier]} count={CONFETTI[tier]} t0={burst.t0} />}
      {picking && <Beam at={target} color={R.TIER_COLOR[beat!.tier]} t0={beat!.t0} delay={LID_POP_MS[beat!.tier]} />}
    </>
  );
}

function Beam({ at, color, t0, delay }: { at: THREE.Vector3; color: string; t0: number; delay: number }) {
  const m = useRef<THREE.Mesh>(null!);
  useFrame(() => {
    const k = (performance.now() - t0 - delay + 150) / 600;
    const s = k < 0 ? 0 : k < 1 ? Math.sin(k * Math.PI) : 0;
    m.current.scale.set(s + 0.001, 1, s + 0.001);
    (m.current.material as THREE.MeshBasicMaterial).opacity = s * 0.7;
  });
  return (
    <mesh ref={m} position={[at.x, TABLE_Y + 3, at.z]}>
      <cylinderGeometry args={[0.35, 0.5, 6, 24, 1, true]} />
      <meshBasicMaterial color={color} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ───────── camera ─────────

function CameraRig() {
  const ref = useRef<CameraControls>(null!);
  const beat = useGame((s) => s.beat);
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const userTouched = useRef(0);
  const { size } = useThree();
  const portrait = size.height > size.width;
  const home = useMemo<[number, number, number]>(() => (portrait ? [0, 12.5, 8.2] : [0, 6.2, 8.2]), [portrait]);

  useEffect(() => {
    ref.current?.setLookAt(home[0], home[1], home[2], 0, TABLE_Y, 0, false);
  }, [home]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !beat) return;
    if (performance.now() - userTouched.current < 2500) return;
    if (beat.kind === 'pick') {
      if (portrait) return;
      const p = slotPos(beat.box, room.seatCount);
      const close = (beat.tier === 'grail' ? 3.4 : 4.4) * (portrait ? 1.7 : 1);
      c.setLookAt(p.x * 0.5, TABLE_Y + close * 0.7, p.z * 0.5 + close, p.x, TABLE_Y + 0.4, p.z, true);
    } else if (beat.kind === 'end') {
      c.setLookAt(0, 11, 4, 0, TABLE_Y, 0, true);
    }
    const id = setTimeout(() => ref.current?.setLookAt(home[0], home[1], home[2], 0, TABLE_Y, 0, true), beat.kind === 'end' ? 6000 : 2600);
    return () => clearTimeout(id);
  }, [beat, room.seatCount, home, portrait]);

  useEffect(() => {
    if (room.status === 'live' && room.actor === me) ref.current?.setLookAt(home[0], home[1], home[2], 0, TABLE_Y, 0, true);
  }, [room.actor, room.status, me, home]);

  return (
    <CameraControls
      ref={ref}
      minPolarAngle={0.25}
      maxPolarAngle={1.32}
      minDistance={3.5}
      maxDistance={16}
      smoothTime={0.35}
      truckSpeed={0}
      onStart={() => (userTouched.current = performance.now())}
    />
  );
}

// ───────── scene ─────────

export default function Scene() {
  const room = useGame((s) => s.room);
  const lowPower = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) < 6;
  const seats = Array.from({ length: room.seatCount }, (_, i) => i);
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, 6.2, 8.2], fov: 42 }} gl={{ antialias: true }}>
      <color attach="background" args={['#120d0a']} />
      <fog attach="fog" args={['#120d0a', 14, 30]} />
      <Suspense fallback={null}>
        <ambientLight intensity={0.25} />
        <spotLight position={[0, 9, 0]} angle={0.55} penumbra={0.8} intensity={140} color="#ffe8c2" castShadow shadow-mapSize={[1024, 1024]} />
        <pointLight position={[-7, 2.5, -5]} intensity={30} color="#ff8a3d" distance={14} />
        <Environment resolution={128}>
          <Lightformer intensity={1.2} position={[0, 6, -8]} scale={[12, 4, 1]} color="#ffd9a8" />
          <Lightformer intensity={0.6} position={[-8, 2, 0]} rotation-y={Math.PI / 2} scale={[8, 3, 1]} color="#ff9b54" />
          <Lightformer intensity={0.5} position={[8, 3, 2]} rotation-y={-Math.PI / 2} scale={[8, 3, 1]} color="#8ab6ff" />
        </Environment>
        <TableTop />
        <Tree position={[-6.5, 0, -5.5]} />
        <Sparkles count={70} scale={[18, 8, 18]} position={[0, 4, 0]} size={2.4} speed={0.25} color="#fff4d6" opacity={0.7} />
        {seats.map((s) => (
          <Avatar key={`a${s}`} seat={s} />
        ))}
        {seats.map((b) => (
          <Gift key={`g${room.nonce}-${b}`} b={b} />
        ))}
        <ContactShadows position={[0, 0.001, 0]} scale={14} blur={2.4} opacity={0.6} far={4} frames={1} />
        <CameraRig />
        {!lowPower && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={0.85} intensity={0.9} />
            <Vignette eskil={false} offset={0.2} darkness={0.75} />
          </EffectComposer>
        )}
      </Suspense>
    </Canvas>
  );
}
