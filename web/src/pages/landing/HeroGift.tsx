import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Environment, Html, Lightformer, RoundedBox } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import * as R from '../../game/rules';
import { useGame } from '../../game/store';
import * as sfx from '../../audio/sfx';

const CREAM = '#fff4e2';
const RIBBON = '#1d6a45';
const BOW = '#d4213d';
const W = 1.7;
const H = 1.36;
const damp = THREE.MathUtils.damp;

// Cursor position over the whole page (-1..1), so the gift leans even when the cursor is off the canvas.
const mouse = { x: 0, y: 0 };
if (typeof window !== 'undefined')
  window.addEventListener('pointermove', (e) => {
    mouse.x = (e.clientX / innerWidth) * 2 - 1;
    mouse.y = -((e.clientY / innerHeight) * 2 - 1);
  }, { passive: true });

const coinTex = new Map<number, THREE.CanvasTexture>();
function coinTexture(i: number) {
  const hit = coinTex.get(i);
  if (hit) return hit;
  const a = R.assetOf(i);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(100, 90, 10, 128, 128, 130);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.3, a.color);
  grad.addColorStop(1, '#2a0f0a');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(128, 128, 126, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = '#ffd166';
  g.stroke();
  g.fillStyle = '#fff';
  g.font = `900 ${a.symbol.length > 4 ? 50 : 68}px Inter, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.45)';
  g.shadowBlur = 10;
  g.fillText(a.symbol, 128, 134);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2;
  coinTex.set(i, t);
  return t;
}

function Coin({ asset, radius = 0.5 }: { asset: number; radius?: number }) {
  const tex = coinTexture(asset);
  return (
    <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
      <cylinderGeometry args={[radius, radius, radius * 0.22, 48]} />
      <meshStandardMaterial attach="material-0" color="#e8b84a" metalness={0.8} roughness={0.3} />
      <meshStandardMaterial attach="material-1" map={tex} metalness={0.25} roughness={0.35} />
      <meshStandardMaterial attach="material-2" map={tex} metalness={0.25} roughness={0.35} />
    </mesh>
  );
}

const CONFETTI = 90;
const PALETTE = ['#ffd166', '#ffffff', '#1d6a45', '#ff8fa3', '#7ec8ff', '#d4213d'].map((c) => new THREE.Color(c));

function Confetti({ burst }: { burst: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const parts = useMemo(
    () => Array.from({ length: CONFETTI }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), s: 0, spin: 0 })),
    [],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const born = useRef(-1);

  useEffect(() => {
    if (!mesh.current) return;
    PALETTE.forEach(() => {});
    for (let i = 0; i < CONFETTI; i++) mesh.current.setColorAt(i, PALETTE[i % PALETTE.length]);
    mesh.current.instanceColor!.needsUpdate = true;
  }, []);

  useEffect(() => {
    if (!burst) return;
    born.current = performance.now();
    for (const q of parts) {
      q.p.set((Math.random() - 0.5) * 0.8, 0.9, (Math.random() - 0.5) * 0.8);
      const a = Math.random() * Math.PI * 2;
      const sp = 1.6 + Math.random() * 2.4;
      q.v.set(Math.cos(a) * sp * 0.55, 3.4 + Math.random() * 3, Math.sin(a) * sp * 0.55);
      q.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      q.spin = (Math.random() - 0.5) * 14;
      q.s = 0.07 + Math.random() * 0.06;
    }
  }, [burst, parts]);

  useFrame((_, dt) => {
    const age = born.current < 0 ? 99 : (performance.now() - born.current) / 1000;
    const alive = age < 3.2;
    mesh.current.visible = alive;
    if (!alive) return;
    const d = Math.min(dt, 1 / 30);
    parts.forEach((q, i) => {
      q.v.y -= 7.5 * d;
      q.v.multiplyScalar(0.985);
      q.p.addScaledVector(q.v, d);
      q.r.x += q.spin * d;
      q.r.y += q.spin * 0.6 * d;
      dummy.position.copy(q.p);
      dummy.rotation.copy(q.r);
      dummy.scale.setScalar(q.s * Math.max(0, 1 - Math.max(0, age - 2.2)));
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, CONFETTI]} visible={false}>
      <planeGeometry args={[1, 0.6]} />
      <meshStandardMaterial side={THREE.DoubleSide} roughness={0.6} toneMapped={false} />
    </instancedMesh>
  );
}

function Ribbons({ h, w }: { h: number; w: number }) {
  return (
    <>
      <mesh castShadow>
        <boxGeometry args={[w + 0.02, h + 0.02, 0.3]} />
        <meshPhysicalMaterial color={RIBBON} roughness={0.35} clearcoat={0.6} sheen={0.6} sheenColor="#5fd49a" />
      </mesh>
      <mesh castShadow>
        <boxGeometry args={[0.3, h + 0.02, w + 0.02]} />
        <meshPhysicalMaterial color={RIBBON} roughness={0.35} clearcoat={0.6} sheen={0.6} sheenColor="#5fd49a" />
      </mesh>
    </>
  );
}

function Bow() {
  return (
    <group position={[0, 0.24, 0]}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.3, 0.12, 0]} rotation={[Math.PI / 2, s * 0.5, 0]} scale={[1, 0.7, 1.15]} castShadow>
          <torusGeometry args={[0.28, 0.1, 18, 40]} />
          <meshPhysicalMaterial color={BOW} roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 0.04, 0]} castShadow>
        <sphereGeometry args={[0.15, 24, 24]} />
        <meshPhysicalMaterial color={BOW} roughness={0.3} clearcoat={0.8} />
      </mesh>
    </group>
  );
}

function Gift({ onOpen }: { onOpen: (asset: number) => void }) {
  const root = useRef<THREE.Group>(null!);
  const body = useRef<THREE.Group>(null!);
  const lid = useRef<THREE.Group>(null!);
  const coin = useRef<THREE.Group>(null!);
  const glow = useRef<THREE.PointLight>(null!);
  const [hover, setHover] = useState(false);
  const [open, setOpen] = useState(false);
  const [asset, setAsset] = useState(3);
  const [burst, setBurst] = useState(0);
  const openedAt = useRef(0);
  const shake = useRef(0);
  const prices = useGame((s) => s.prices);

  useEffect(() => {
    document.body.style.cursor = hover ? 'pointer' : '';
    return () => void (document.body.style.cursor = '');
  }, [hover]);

  // Close on its own after a while so the next tap reveals a different token.
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => setOpen(false), 5200);
    return () => clearTimeout(id);
  }, [open]);

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    sfx.initAudio();
    if (open) {
      setOpen(false);
      sfx.playClick();
      return;
    }
    const next = (asset + 1 + Math.floor(Math.random() * (R.ASSETS.length - 1))) % R.ASSETS.length;
    setAsset(next);
    shake.current = 1;
    sfx.playShake(0.7);
    setTimeout(() => {
      setOpen(true);
      openedAt.current = performance.now();
      setBurst((b) => b + 1);
      sfx.playLidPop();
      sfx.playReveal(R.ASSETS[next].degen ? 'rare' : 'common');
      onOpen(next);
    }, 260);
  };

  useFrame((st, dt) => {
    const t = st.clock.elapsedTime;
    // Lean toward the pointer, bob gently.
    root.current.rotation.y = damp(root.current.rotation.y, -0.5 + mouse.x * 0.45 + Math.sin(t * 0.4) * 0.08, 3.5, dt);
    root.current.rotation.x = damp(root.current.rotation.x, 0.12 - mouse.y * 0.2, 3.5, dt);
    root.current.position.y = Math.sin(t * 1.1) * 0.08;

    shake.current = Math.max(0, shake.current - dt * 3.2);
    const sk = shake.current;
    body.current.rotation.z = Math.sin(t * 48) * 0.06 * sk + (hover && !open ? Math.sin(t * 9) * 0.015 : 0);
    const squash = hover && !open ? 1 + Math.sin(t * 6) * 0.012 : 1;
    body.current.scale.set(1 / squash, squash, 1 / squash);

    const ly = open ? 1.55 : hover ? 0.16 : 0;
    lid.current.position.y = damp(lid.current.position.y, H / 2 + 0.1 + ly, open ? 7 : 10, dt);
    lid.current.rotation.x = damp(lid.current.rotation.x, open ? -0.55 : 0, 6, dt);
    lid.current.rotation.z = damp(lid.current.rotation.z, open ? 0.35 : hover ? Math.sin(t * 7) * 0.04 : 0, 6, dt);
    lid.current.position.z = damp(lid.current.position.z, open ? -0.55 : 0, 6, dt);

    const age = (performance.now() - openedAt.current) / 1000;
    coin.current.position.y = damp(coin.current.position.y, open ? 1.55 : 0.1, open ? 4 : 9, dt);
    coin.current.rotation.y = open ? Math.sin(age * 2.2) * 0.5 : coin.current.rotation.y;
    const sc = damp(coin.current.scale.x, open ? 1 : 0.001, 8, dt);
    coin.current.scale.setScalar(sc);
    glow.current.intensity = damp(glow.current.intensity, open ? 6 : 0, 5, dt);
  });

  const a = R.ASSETS[asset];
  return (
    <group ref={root}>
      <group
        onPointerOver={(e) => {
          e.stopPropagation();
          setHover(true);
          sfx.playHover(1);
        }}
        onPointerOut={() => setHover(false)}
        onClick={click}
      >
        <group ref={body}>
          <RoundedBox args={[W, H, W]} radius={0.07} smoothness={4} castShadow receiveShadow>
            <meshPhysicalMaterial color={CREAM} roughness={0.42} clearcoat={0.35} sheen={0.4} sheenColor="#ffe0b8" />
          </RoundedBox>
          <Ribbons h={H} w={W} />
        </group>
        <group ref={lid} position={[0, H / 2 + 0.1, 0]}>
          <RoundedBox args={[W + 0.16, 0.34, W + 0.16]} radius={0.06} smoothness={4} castShadow>
            <meshPhysicalMaterial color={CREAM} roughness={0.42} clearcoat={0.35} sheen={0.4} sheenColor="#ffe0b8" />
          </RoundedBox>
          <Ribbons h={0.34} w={W + 0.16} />
          <Bow />
        </group>
      </group>
      <pointLight ref={glow} position={[0, 1.1, 0]} color="#ffd166" intensity={0} distance={4} />
      <group ref={coin} position={[0, 0.1, 0]} scale={0.001}>
        <Coin asset={asset} radius={0.52} />
        {open && (
          <Html position={[0, 0.85, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className="hg-label">
              <b style={{ color: a.color }}>{a.symbol}</b>
              <span>${fmtPrice(prices[asset])}</span>
            </div>
          </Html>
        )}
      </group>
      <Confetti burst={burst} />
    </group>
  );
}

const fmtPrice = (p: number) => (p >= 100 ? p.toLocaleString('en-US', { maximumFractionDigits: 0 }) : p >= 1 ? p.toFixed(2) : p.toPrecision(3));

/** Small coins orbiting the gift on a tilted ring, passing in front of and behind it. */
function Orbit() {
  const g = useRef<THREE.Group>(null!);
  const coins = useMemo(() => [0, 3, 6, 4], []);
  useFrame((st) => {
    const t = st.clock.elapsedTime * 0.35;
    g.current.children.forEach((c, i) => {
      const a = t + (i / coins.length) * Math.PI * 2;
      c.position.set(Math.cos(a) * 2.5, 0.2 + Math.sin(a * 2) * 0.15, Math.sin(a) * 1.5);
      c.rotation.y = -a + Math.PI / 2;
      c.rotation.z = Math.sin(st.clock.elapsedTime + i) * 0.2;
    });
  });
  return (
    <group ref={g} rotation={[0.18, 0, -0.12]}>
      {coins.map((a) => (
        <group key={a} scale={0.42}>
          <Coin asset={a} />
        </group>
      ))}
    </group>
  );
}

export default function HeroGift({ onOpen }: { onOpen: (asset: number) => void }) {
  return (
    <Canvas
      className="hg-canvas"
      shadows
      dpr={[1, 2]}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: [0, 1.9, 8.8], fov: 30 }}
      onCreated={({ camera }) => camera.lookAt(0, 0.95, 0)}
    >
      <ambientLight intensity={0.55} />
      <directionalLight position={[-3.5, 6, 4]} intensity={2.4} color="#fff1dc" castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[4, 2, -4]} intensity={1.4} color="#ff9fb0" />
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={3} position={[0, 5, 3]} scale={[8, 3, 1]} />
        <Lightformer form="rect" intensity={1.5} color="#ffd9c2" position={[-5, 1, 1]} scale={[3, 6, 1]} />
        <Lightformer form="ring" intensity={2} color="#ff6b81" position={[5, 2, -2]} scale={3} />
      </Environment>
      <group position={[0, -0.35, 0]}>
        <Gift onOpen={onOpen} />
        <Orbit />
        <ContactShadows position={[0, -H / 2 - 0.12, 0]} scale={7} blur={2.6} opacity={0.45} far={3} color="#4a0010" />
      </group>
    </Canvas>
  );
}
