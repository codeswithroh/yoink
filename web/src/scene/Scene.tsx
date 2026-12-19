import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { CameraControls, Clone, ContactShadows, Environment, Html, RoundedBox, Sparkles, useGLTF, useTexture } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import * as R from '../game/rules';
import { LID_POP_MS, YOINK_MS, useGame } from '../game/store';
import { playHover, playShake } from '../audio/sfx';
import Character, { HEAD_Y } from './Character';
import { WRAPS, feltTexture, ribbonTexture, rugTexture, wrapTexture } from './textures';
import { FLIGHT_MS, ME, useFx } from './fx';

const TABLE_R = 3;
const SEAT_R = 3.6;
const GIFT_R = 2.2;
const TABLE_Y = 0.8;
const BOX = 0.56;
const BODY_H = BOX * 0.78;

// ───────── layout ─────────

function seatAngle(seat: number, me: number, n: number) {
  return (2 * Math.PI * (seat - Math.max(0, me))) / n;
}
function ringPos(angle: number, r: number, y: number) {
  return new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
}
function slotPos(b: number, n: number) {
  const y = TABLE_Y + BODY_H / 2 + 0.01;
  if (n <= 6) {
    const a = (2 * Math.PI * b) / n + Math.PI / n;
    return ringPos(a, n === 2 ? 0.5 : 0.9, y);
  }
  const inner = b < 3;
  const k = inner ? b : b - 3;
  const m = inner ? 3 : n - 3;
  return ringPos((2 * Math.PI * k) / m + (inner ? 0.4 : 0), inner ? 0.55 : 1.4, y);
}

// ───────── coin face ─────────

const coinCache = new Map<number, THREE.CanvasTexture>();
function coinTexture(asset: number) {
  const hit = coinCache.get(asset);
  if (hit) return hit;
  const a = R.assetOf(asset);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(100, 90, 10, 128, 128, 130);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.3, a.color);
  grad.addColorStop(1, '#141414');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(128, 128, 126, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = '#e9c46a';
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = 'rgba(255,255,255,.5)';
  g.beginPath();
  g.arc(128, 128, 104, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#fff';
  g.font = `900 ${a.symbol.length > 4 ? 50 : 68}px Inter, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.5)';
  g.shadowBlur = 8;
  g.fillText(a.symbol, 128, 132);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2;
  coinCache.set(asset, t);
  return t;
}

// ───────── room ─────────

function Room() {
  const floor = useTexture({ map: '/tex/parquet_diff_1k.jpg', normalMap: '/tex/parquet_nor_gl_1k.jpg', aoMap: '/tex/parquet_arm_1k.jpg' });
  useMemo(() => {
    for (const t of Object.values(floor)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(8, 8);
      t.anisotropy = 8;
    }
    floor.map.colorSpace = THREE.SRGBColorSpace;
  }, [floor]);
  const rug = useMemo(() => rugTexture(), []);
  const felt = useMemo(() => feltTexture(), []);
  return (
    <group>
      <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial {...floor} normalScale={new THREE.Vector2(0.8, 0.8)} color="#9c7658" roughness={0.72} envMapIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[5.6, 72]} />
        <meshStandardMaterial map={rug} roughness={1} />
      </mesh>
      <mesh position={[0, TABLE_Y - 0.08, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[TABLE_R, TABLE_R, 0.16, 96]} />
        <meshStandardMaterial map={felt} roughness={0.95} />
      </mesh>
      <mesh position={[0, TABLE_Y, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[TABLE_R, 0.11, 20, 128]} />
        <meshPhysicalMaterial color="#6b3a1c" roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} />
      </mesh>
      <mesh position={[0, TABLE_Y / 2 - 0.1, 0]} castShadow>
        <cylinderGeometry args={[0.35, 0.7, TABLE_Y - 0.2, 24]} />
        <meshStandardMaterial color="#3d2414" roughness={0.6} />
      </mesh>
      <mesh position={[0, TABLE_Y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.82, 1.86, 96]} />
        <meshBasicMaterial color="#f5d07a" transparent opacity={0.4} />
      </mesh>
      <StringLights />
      <Fireplace position={[5.5, 0, -7]} />
      <Tree position={[-6.2, 0, -6]} />
      <Chairs />
    </group>
  );
}

useGLTF.preload('/models/chair/WoodenChair_01_1k.gltf');

/** Two real (CC0, Poly Haven) wooden chairs by the fire. */
function Chairs() {
  const { scene } = useGLTF('/models/chair/WoodenChair_01_1k.gltf');
  return (
    <>
      <Clone object={scene} position={[3.6, 0, -6.2]} rotation={[0, -0.2, 0]} scale={1.15} castShadow receiveShadow />
      <Clone object={scene} position={[7.4, 0, -5.4]} rotation={[0, -1.1, 0]} scale={1.15} castShadow receiveShadow />
    </>
  );
}

function StringLights() {
  const N = 64;
  const ref = useRef<THREE.InstancedMesh>(null!);
  const cols = useMemo(() => ['#ffd166', '#ff5d73', '#7ee081', '#6cc4ff'].map((c) => new THREE.Color(c)), []);
  const tmp = useMemo(() => new THREE.Color(), []);
  useEffect(() => {
    const d = new THREE.Object3D();
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      d.position.set(Math.sin(a) * (TABLE_R + 0.02), TABLE_Y + 0.12, Math.cos(a) * (TABLE_R + 0.02));
      d.updateMatrix();
      ref.current.setMatrixAt(i, d.matrix);
      ref.current.setColorAt(i, cols[i % 4]);
    }
    ref.current.instanceMatrix.needsUpdate = true;
  }, [cols]);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    for (let i = 0; i < N; i++) {
      const k = 0.55 + 0.45 * Math.sin(t * 2.2 + i * 1.7);
      tmp.copy(cols[i % 4]).multiplyScalar(1.5 + k * 2.5);
      ref.current.setColorAt(i, tmp);
    }
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]}>
      <sphereGeometry args={[0.035, 8, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}

const STOCKING = ['#c8102e', '#fff4e4', '#17482f', '#c8102e'];

function Fireplace({ position }: { position: [number, number, number] }) {
  const light = useRef<THREE.PointLight>(null!);
  const flame = useRef<THREE.Mesh>(null!);
  useFrame((st) => {
    const t = st.clock.elapsedTime;
    const f = 0.8 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17.3) * 0.06 + Math.sin(t * 3.1) * 0.06;
    light.current.intensity = 55 * f;
    flame.current.scale.set(1, f, 1);
  });
  return (
    <group position={position} rotation={[0, -0.5, 0]}>
      <mesh position={[0, 1.2, 0]} castShadow receiveShadow>
        <boxGeometry args={[3, 2.4, 0.9]} />
        <meshStandardMaterial color="#8a4b32" roughness={0.9} />
      </mesh>
      <mesh position={[0, 2.5, 0.05]}>
        <boxGeometry args={[3.4, 0.2, 1.1]} />
        <meshStandardMaterial color="#3a2010" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.85, 0.46]}>
        <boxGeometry args={[1.6, 1.3, 0.05]} />
        <meshBasicMaterial color="#1a0a04" />
      </mesh>
      <mesh ref={flame} position={[0, 0.55, 0.5]}>
        <coneGeometry args={[0.45, 0.9, 12, 1, true]} />
        <meshBasicMaterial color="#ff8a2a" transparent opacity={0.85} toneMapped={false} side={THREE.DoubleSide} />
      </mesh>
      <pointLight ref={light} position={[0, 0.9, 1.4]} color="#ff7a30" intensity={55} distance={12} decay={1.6} />
      {[-0.9, -0.3, 0.3, 0.9].map((x, i) => (
        <group key={x} position={[x, 2.25, 0.62]}>
          <mesh>
            <boxGeometry args={[0.32, 0.45, 0.06]} />
            <meshStandardMaterial color={STOCKING[i]} roughness={1} />
          </mesh>
          <mesh position={[0.06, -0.26, 0]}>
            <boxGeometry args={[0.36, 0.16, 0.06]} />
            <meshStandardMaterial color={STOCKING[i]} roughness={1} />
          </mesh>
          <mesh position={[0, 0.2, 0.01]}>
            <boxGeometry args={[0.34, 0.1, 0.07]} />
            <meshStandardMaterial color="#fff" roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Tree({ position }: { position: [number, number, number] }) {
  const lights = useMemo(
    () =>
      Array.from({ length: 34 }, (_, i) => {
        const h = (i / 34) * 2.5;
        const r = 1.15 * (1 - h / 2.9) + 0.05;
        const a = i * 2.4;
        return { p: [Math.cos(a) * r, 0.7 + h, Math.sin(a) * r] as [number, number, number], c: ['#ffd166', '#ef476f', '#06d6a0', '#6cc4ff'][i % 4], big: i % 5 === 0 };
      }),
    [],
  );
  return (
    <group position={position}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0, 1 + i * 0.62, 0]} castShadow>
          <coneGeometry args={[1.35 - i * 0.3, 1.2, 12]} />
          <meshStandardMaterial color={i % 2 ? '#1f6f43' : '#1a6039'} flatShading roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.16, 0.2, 0.6, 10]} />
        <meshStandardMaterial color="#5a3a1a" />
      </mesh>
      <mesh position={[0, 3.35, 0]}>
        <octahedronGeometry args={[0.24]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={3} toneMapped={false} />
      </mesh>
      {lights.map((l, i) =>
        l.big ? (
          <mesh key={i} position={l.p}>
            <sphereGeometry args={[0.1, 16, 16]} />
            <meshPhysicalMaterial color={l.c} metalness={0.6} roughness={0.15} clearcoat={1} />
          </mesh>
        ) : (
          <mesh key={i} position={l.p}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshBasicMaterial color={l.c} toneMapped={false} />
          </mesh>
        ),
      )}
      {[
        [0.9, 0.2, 0.6, 2],
        [-0.7, 0.16, 0.9, 5],
        [0.2, 0.14, 1.1, 0],
      ].map(([x, s, z, w], i) => (
        <mesh key={i} position={[x, s, z]} rotation={[0, i, 0]} castShadow>
          <boxGeometry args={[s * 2.4, s * 2, s * 2.4]} />
          <meshStandardMaterial map={wrapTexture(w)} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

// ───────── confetti / paper scraps ─────────

function Confetti({ origin, color, count, t0, spread = 1 }: { origin: THREE.Vector3; color: string; count: number; t0: number; spread?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const parts = useMemo(
    () =>
      Array.from({ length: count }, () => ({
        v: new THREE.Vector3((Math.random() - 0.5) * 4 * spread, 2.5 + Math.random() * 4 * spread, (Math.random() - 0.5) * 4 * spread),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        s: 0.04 + Math.random() * 0.05,
        c: Math.random() < 0.5 ? color : ['#ffffff', '#ffd166', '#ef476f', '#06d6a0'][Math.floor(Math.random() * 4)],
      })),
    [count, color, spread],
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
      <meshStandardMaterial side={THREE.DoubleSide} roughness={0.6} />
    </instancedMesh>
  );
}

// ───────── a wrapped gift ─────────

const CONFETTI: Record<R.Tier, number> = { dud: 30, common: 70, rare: 140, grail: 260 };

function Ribbon({ color }: { color: string }) {
  const tex = useMemo(() => ribbonTexture(), []);
  return <meshPhysicalMaterial color={color} map={tex} roughness={0.32} metalness={0.15} sheen={1} sheenColor="#ffffff" sheenRoughness={0.3} clearcoat={0.6} clearcoatRoughness={0.25} />;
}

function Bow({ color }: { color: string }) {
  return (
    <group position={[0, 0.075, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.1, 0.07, 0]} rotation={[0, s * 0.35, s * 0.55]} scale={[1, 1, 0.42]} castShadow>
          <torusGeometry args={[0.085, 0.032, 12, 28]} />
          <Ribbon color={color} />
        </mesh>
      ))}
      <mesh position={[0, 0.03, 0]} scale={[1, 0.8, 1]}>
        <sphereGeometry args={[0.05, 16, 16]} />
        <Ribbon color={color} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={`t${s}`} position={[s * 0.09, -0.005, 0.07]} rotation={[-0.25, s * 0.4, s * 0.2]}>
          <boxGeometry args={[0.06, 0.012, 0.2]} />
          <Ribbon color={color} />
        </mesh>
      ))}
    </group>
  );
}

function Gift({ b }: { b: number }) {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  const prices = useGame((s) => s.prices);
  const openPrice = useGame((s) => s.openPrice[b]);
  const act = useGame((s) => s.act);
  const rips = useFx((s) => s.rips);
  const rip = useFx((s) => s.rip);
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
  const wrapIdx = (b + room.nonce * 3) % WRAPS.length;
  const wrap = WRAPS[wrapIdx];
  const paper = useMemo(() => wrapTexture(wrapIdx), [wrapIdx]);

  const g = useRef<THREE.Group>(null!);
  const lid = useRef<THREE.Group>(null!);
  const body = useRef<THREE.MeshPhysicalMaterial>(null!);
  const coin = useRef<THREE.Mesh>(null!);
  const arc = useRef<{ from: THREE.Vector3; to: THREE.Vector3; t0: number } | null>(null);
  const prevOwner = useRef(owner);
  const openedAt = useRef<number>(0);
  const ripKick = useRef(0);
  const [burst, setBurst] = useState<{ t0: number; at: THREE.Vector3 } | null>(null);
  const [scraps, setScraps] = useState<{ t0: number; at: THREE.Vector3 }[]>([]);

  const target = useMemo(() => {
    if (sealed) return slotPos(b, n);
    const a = seatAngle(owner, me, n);
    return ringPos(a, GIFT_R, TABLE_Y + BODY_H / 2 + 0.01);
  }, [sealed, owner, me, n, b]);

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

  // Taps while your box is unwrapping shake it harder and tear paper off.
  useEffect(() => {
    if (!picking || !g.current || rips === 0) return;
    ripKick.current = performance.now();
    playShake(0.5 + Math.random() * 0.4);
    const at = g.current.position.clone().add(new THREE.Vector3(0, 0.25, 0));
    const t0 = performance.now();
    setScraps((s) => [...s.slice(-3), { t0, at }]);
    setTimeout(() => setScraps((s) => s.filter((x) => x.t0 !== t0)), 3300);
  }, [rips]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    g.current.position.copy(target);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((st, dt) => {
    const t = st.clock.elapsedTime;
    const now = performance.now();
    const p = g.current.position;
    let rotZ = 0;
    let lift = 0;
    let scale = hover && legal ? 1.1 : 1;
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
        const kick = Math.max(0, 1 - (now - ripKick.current) / 250);
        lift = Math.min(1, k * 5) * 0.5 + kick * 0.12;
        const amp = (beat!.tier === 'grail' ? 0.25 : beat!.tier === 'rare' ? 0.17 : 0.1) * Math.min(1, k * 1.2) + kick * 0.3;
        rotZ = Math.sin((now / 1000) * 2 * Math.PI * 14) * amp;
        scale *= 1 + kick * 0.12;
        if (body.current) body.current.emissiveIntensity = Math.min(1, k) * 0.7;
      } else if (sealed) {
        lift = (hover && legal ? 0.18 : 0) + Math.sin(t * 3 + b) * 0.03;
        if (body.current) body.current.emissiveIntensity = THREE.MathUtils.damp(body.current.emissiveIntensity, legal ? 0.1 + Math.sin(t * 4 + b) * 0.07 : 0, 8, dt);
      } else if (body.current) body.current.emissiveIntensity = THREE.MathUtils.damp(body.current.emissiveIntensity, 0, 8, dt);
      p.y = THREE.MathUtils.damp(p.y, target.y + lift, 10, dt);
      if (!flying) g.current.rotation.y = THREE.MathUtils.damp(g.current.rotation.y, sealed ? b * 0.6 : 0, 4, dt);
    }
    g.current.rotation.z = rotZ;
    g.current.scale.setScalar(THREE.MathUtils.damp(g.current.scale.x, scale, 10, dt));
    if (lid.current) {
      if (sealed) {
        lid.current.visible = true;
        lid.current.position.set(0, BODY_H / 2, 0);
        lid.current.rotation.set(0, 0, 0);
      } else if (openedAt.current > 0) {
        const k = (now - openedAt.current) / 900;
        lid.current.position.set(0.45 * Math.min(1, k), BODY_H / 2 + Math.sin(Math.min(1, k) * Math.PI) * 1.3 - Math.max(0, k - 0.5) * 0.7, 0);
        lid.current.rotation.x = Math.min(1, k) * 2.4;
        lid.current.visible = k < 1.1;
      } else lid.current.visible = false;
    }
    if (coin.current) {
      const k = openedAt.current > 0 ? Math.min(1, (now - openedAt.current) / 800) : 1;
      coin.current.position.y = BODY_H / 2 + 0.3 + (1 - Math.pow(1 - k, 4)) * 0.35 + Math.sin(t * 2 + b) * 0.04;
      coin.current.rotation.z = (1 - k) * Math.PI * 4 + t * 0.8;
    }
  });

  const v = R.valueOf(room, b, prices);
  const delta = openPrice > 0 && !sealed ? prices[room.asset[b]] / openPrice - 1 : 0;
  const myPick = picking && beat!.actor === me;

  return (
    <>
      <group
        ref={g}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          if (legal) playHover(b);
          document.body.style.cursor = legal || myPick ? 'pointer' : 'default';
        }}
        onPointerOut={() => {
          setHover(false);
          document.body.style.cursor = 'default';
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (myPick) return rip();
          if (legal) act(b);
        }}
      >
        <mesh visible={false}>
          <sphereGeometry args={[0.55, 8, 8]} />
        </mesh>
        <RoundedBox args={[BOX, BODY_H, BOX]} radius={0.025} smoothness={3} castShadow receiveShadow>
          <meshPhysicalMaterial ref={body} map={paper} roughness={0.5} clearcoat={0.35} clearcoatRoughness={0.4} emissive={sealed ? '#ffffff' : R.TIER_COLOR[tier]} emissiveIntensity={0} />
        </RoundedBox>
        <mesh>
          <boxGeometry args={[BOX + 0.008, BODY_H + 0.004, 0.075]} />
          <Ribbon color={wrap.ribbon} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.075, BODY_H + 0.004, BOX + 0.008]} />
          <Ribbon color={wrap.ribbon} />
        </mesh>
        {!sealed &&
          [0, 1, 2, 3, 4].map((i) => (
            <mesh key={i} position={[Math.sin(i * 1.3) * 0.14, BODY_H / 2 + 0.03, Math.cos(i * 1.3) * 0.14]} rotation={[Math.sin(i) * 0.5, i, Math.cos(i) * 0.5]}>
              <coneGeometry args={[0.08, 0.16, 4]} />
              <meshStandardMaterial color={i % 2 ? '#fff' : '#ffd6e0'} roughness={1} side={THREE.DoubleSide} />
            </mesh>
          ))}
        <group ref={lid} position={[0, BODY_H / 2, 0]}>
          <RoundedBox args={[BOX + 0.05, 0.13, BOX + 0.05]} radius={0.025} smoothness={3} castShadow>
            <meshPhysicalMaterial map={paper} roughness={0.5} clearcoat={0.35} clearcoatRoughness={0.4} />
          </RoundedBox>
          <mesh>
            <boxGeometry args={[BOX + 0.058, 0.134, 0.075]} />
            <Ribbon color={wrap.ribbon} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.075, 0.134, BOX + 0.058]} />
            <Ribbon color={wrap.ribbon} />
          </mesh>
          <Bow color={wrap.ribbon} />
        </group>
        {!sealed && (
          <mesh ref={coin} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.25, 0.05, 48]} />
            <meshStandardMaterial attach="material-0" color="#d9b24c" metalness={0.9} roughness={0.2} />
            <meshStandardMaterial attach="material-1" map={coinTexture(room.asset[b])} metalness={0.35} roughness={0.35} />
            <meshStandardMaterial attach="material-2" map={coinTexture(room.asset[b])} metalness={0.35} roughness={0.35} />
          </mesh>
        )}
        {locked && <LockCage />}
        {hover && legal && (
          <mesh position={[0, -BODY_H / 2 + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.44, 0.52, 40]} />
            <meshBasicMaterial color={sealed ? '#ffffff' : '#ff4d6d'} toneMapped={false} />
          </mesh>
        )}
        {!sealed && (
          <Html position={[0, 1.2, 0]} center distanceFactor={8} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`gift-label${legal ? ' takeable' : ''}${hover && legal ? ' hot' : ''}${owner === me ? ' mine' : ''}`}>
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
              {legal && <div className="gl-yoink">YOINK</div>}
            </div>
          </Html>
        )}
        {sealed && legal && (
          <Html position={[0, 0.62, 0]} center distanceFactor={8} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`box-num${hover ? ' hot' : ''}`}>{hover ? 'Open' : b + 1}</div>
          </Html>
        )}
      </group>
      {burst && <Confetti origin={burst.at} color={R.TIER_COLOR[tier]} count={CONFETTI[tier]} t0={burst.t0} />}
      {scraps.map((s) => (
        <Confetti key={s.t0} origin={s.at} color={wrap.base} count={16} t0={s.t0} spread={0.6} />
      ))}
      {picking && <Beam at={target} color={R.TIER_COLOR[beat!.tier]} t0={beat!.t0} delay={LID_POP_MS[beat!.tier]} />}
    </>
  );
}

function LockCage() {
  const ref = useRef<THREE.Group>(null!);
  useFrame((st) => (ref.current.rotation.y = st.clock.elapsedTime * 0.6));
  return (
    <group ref={ref}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[Math.sin((i * Math.PI) / 2) * 0.42, 0.1, Math.cos((i * Math.PI) / 2) * 0.42]}>
          <cylinderGeometry args={[0.018, 0.018, 0.95, 8]} />
          <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 0.58, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.42, 0.02, 8, 40]} />
        <meshStandardMaterial color="#ffd166" emissive="#ffb703" emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
    </group>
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

// ───────── snowballs ─────────

function Snowballs({ seatPos }: { seatPos: (s: number) => THREE.Vector3 }) {
  const throws = useFx((s) => s.throws);
  const { camera } = useThree();
  return (
    <>
      {throws.map((t) => (
        <Snowball
          key={t.id}
          t0={t.t0}
          from={() => (t.from === ME ? camera.position.clone().add(new THREE.Vector3(0.6, -1.2, 0)) : seatPos(t.from))}
          to={() => (t.to === ME ? camera.position.clone().add(new THREE.Vector3(0, -0.2, 0)) : seatPos(t.to))}
        />
      ))}
    </>
  );
}

function Snowball({ t0, from, to }: { t0: number; from: () => THREE.Vector3; to: () => THREE.Vector3 }) {
  const m = useRef<THREE.Mesh>(null!);
  const a = useMemo(from, []); // eslint-disable-line react-hooks/exhaustive-deps
  const b = useMemo(to, []); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame(() => {
    const k = (performance.now() - t0) / FLIGHT_MS;
    m.current.visible = k < 1;
    if (k >= 1) return;
    m.current.position.lerpVectors(a, b, k);
    m.current.position.y += Math.sin(k * Math.PI) * 1.2;
    m.current.rotation.x += 0.3;
  });
  return (
    <mesh ref={m} castShadow>
      <icosahedronGeometry args={[0.11, 1]} />
      <meshStandardMaterial color="#ffffff" roughness={1} flatShading />
    </mesh>
  );
}

/** Bots start snowball fights with each other now and then. */
function BotMischief() {
  const status = useGame((s) => s.room.status);
  const throwAt = useFx((s) => s.throwAt);
  useEffect(() => {
    if (status !== 'live') return;
    const id = setInterval(() => {
      if (Math.random() > 0.2) return;
      const { room, me } = useGame.getState();
      const bots = room.bots.map((b, i) => (b && i !== me && i < room.seatCount ? i : -1)).filter((i) => i >= 0);
      if (bots.length < 2) return;
      const a = bots[Math.floor(Math.random() * bots.length)];
      const others = bots.filter((x) => x !== a);
      throwAt(a, others[Math.floor(Math.random() * others.length)]);
    }, 2500);
    return () => clearInterval(id);
  }, [status, throwAt]);
  return null;
}

// ───────── camera ─────────

function CameraRig() {
  const ref = useRef<CameraControls>(null!);
  const beat = useGame((s) => s.beat);
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const userTouched = useRef(0);
  const homeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { size } = useThree();
  const portrait = size.height > size.width;
  const home = useMemo<[number, number, number]>(() => (portrait ? [0, 12.5, 8.6] : [0, 5.8, 8.2]), [portrait]);

  useEffect(() => {
    ref.current?.setLookAt(home[0], home[1], home[2], 0, TABLE_Y + 0.3, 0, false);
  }, [home]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !beat) return;
    if (performance.now() - userTouched.current < 2500) return;
    if (beat.kind === 'pick') {
      if (portrait) return;
      const p = slotPos(beat.box, room.seatCount);
      const close = beat.actor === me ? 4.2 : beat.tier === 'grail' ? 3.6 : 4.6;
      c.setLookAt(p.x * 0.5, TABLE_Y + close * 0.62, p.z * 0.5 + close, p.x, TABLE_Y + 0.4, p.z, true);
    } else if (beat.kind === 'end') {
      c.setLookAt(0, 10.5, 5, 0, TABLE_Y, 0, true);
    }
    clearTimeout(homeTimer.current);
    homeTimer.current = setTimeout(() => ref.current?.setLookAt(home[0], home[1], home[2], 0, TABLE_Y + 0.3, 0, true), beat.kind === 'end' ? 6000 : 2400);
  }, [beat, room.seatCount, home, portrait, me]);
  useEffect(() => () => clearTimeout(homeTimer.current), []);

  return <CameraControls ref={ref} minPolarAngle={0.25} maxPolarAngle={1.3} minDistance={3.5} maxDistance={16} smoothTime={0.35} truckSpeed={0} onStart={() => (userTouched.current = performance.now())} />;
}

// ───────── scene ─────────

export default function Scene() {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const lowPower = typeof navigator !== 'undefined' && (navigator.hardwareConcurrency || 8) < 6;
  const n = room.seatCount;
  const seats = Array.from({ length: n }, (_, i) => i);
  const seatHead = (s: number) => ringPos(seatAngle(s, me, n), SEAT_R, HEAD_Y);
  const lookAt = (k: number) => {
    if (k < 0) return seatHead(-1 - k);
    if (k >= n) return null;
    const o = room.owner[k];
    return o === R.NONE ? slotPos(k, n) : ringPos(seatAngle(o, me, n), GIFT_R, TABLE_Y + 0.3);
  };
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ position: [0, 5.8, 8.2], fov: 42 }} gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}>
      <color attach="background" args={['#1a0f0a']} />
      <fog attach="fog" args={['#1a0f0a', 13, 30]} />
      <Suspense fallback={null}>
        <hemisphereLight args={['#ffe2c0', '#2a160c', 0.45]} />
        <spotLight position={[0, 9, 1]} angle={0.6} penumbra={0.85} intensity={150} color="#ffe8c8" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} />
        <directionalLight position={[-6, 6, 6]} intensity={0.5} color="#bcd4ff" />
        <Environment files="/hdr/fireplace_1k.hdr" environmentIntensity={0.8} />
        <Room />
        <Sparkles count={60} scale={[18, 8, 18]} position={[0, 4, 0]} size={2.2} speed={0.2} color="#fff4d6" opacity={0.6} />
        {seats.map((s) => (
          <Character key={`a${s}`} seat={s} pos={ringPos(seatAngle(s, me, n), SEAT_R, 0)} angle={seatAngle(s, me, n)} lookAt={lookAt} />
        ))}
        {seats.map((b) => (
          <Gift key={`g${room.nonce}-${b}`} b={b} />
        ))}
        <Snowballs seatPos={seatHead} />
        <BotMischief />
        <ContactShadows position={[0, 0.012, 0]} scale={14} blur={2.4} opacity={0.5} far={4} frames={1} />
        <CameraRig />
        {!lowPower && (
          <EffectComposer multisampling={0}>
            <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.8} />
            <Vignette eskil={false} offset={0.22} darkness={0.7} />
          </EffectComposer>
        )}
      </Suspense>
    </Canvas>
  );
}
