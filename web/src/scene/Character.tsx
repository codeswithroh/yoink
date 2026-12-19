// A seated player: knit sweater, mittens, expressive face, a hat that matches their dashboard avatar.
// Reacts to the game (thinking, grabbing, getting robbed, cheering) and to snowballs.
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import * as R from '../game/rules';
import { EMOJI, SEAT_COLORS, YOINK_MS, useGame } from '../game/store';
import { faceTexture, knitTexture, type Mood } from './textures';
import { ME, useFx } from './fx';
import { playClick } from '../audio/sfx';

export const SKIN = ['#f6d1b5', '#e8b48f', '#c98d62', '#8d5a3b', '#f3c9a4', '#a86b45', '#ffd9bd', '#d79f78'];
const ACCENT = ['#fff4e4', '#17482f', '#fff4e4', '#c8102e', '#fff4e4', '#1f3f8a', '#fff4e4', '#17482f'];

function Hat({ k }: { k: number }) {
  const red = '#d0142f';
  switch (k % 8) {
    case 0:
      return (
        <group position={[0, 0.2, 0.02]}>
          <mesh position={[0, 0.2, 0.05]} rotation={[0.35, 0, 0.15]} castShadow>
            <coneGeometry args={[0.3, 0.55, 24]} />
            <meshStandardMaterial color={red} roughness={0.85} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.3, 0.07, 12, 32]} />
            <meshStandardMaterial color="#fff" roughness={1} />
          </mesh>
          <mesh position={[0.09, 0.44, 0.2]}>
            <sphereGeometry args={[0.08, 16, 16]} />
            <meshStandardMaterial color="#fff" roughness={1} />
          </mesh>
        </group>
      );
    case 1:
      return (
        <group position={[0, 0.08, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.335, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#17482f" roughness={0.95} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.33, 0.06, 10, 32]} />
            <meshStandardMaterial color="#2f7a52" roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.36, 0]}>
            <sphereGeometry args={[0.1, 16, 16]} />
            <meshStandardMaterial color="#f4c25b" roughness={1} />
          </mesh>
        </group>
      );
    case 2:
      return (
        <group position={[0, 0.22, 0]}>
          {[-1, 1].map((s) => (
            <group key={s} position={[s * 0.18, 0, 0]} rotation={[0, 0, -s * 0.35]}>
              <mesh position={[0, 0.16, 0]}>
                <cylinderGeometry args={[0.025, 0.035, 0.34, 8]} />
                <meshStandardMaterial color="#8a5a2b" roughness={0.7} />
              </mesh>
              <mesh position={[s * 0.07, 0.22, 0]} rotation={[0, 0, -s * 0.9]}>
                <cylinderGeometry args={[0.02, 0.025, 0.16, 8]} />
                <meshStandardMaterial color="#8a5a2b" roughness={0.7} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 0.3, -0.33]} visible={false} />
        </group>
      );
    case 3:
      return (
        <group position={[0, 0.2, 0]}>
          <mesh position={[0, 0.28, 0.06]} rotation={[0.25, 0, 0]} castShadow>
            <coneGeometry args={[0.28, 0.7, 20]} />
            <meshStandardMaterial color="#2f9e5b" roughness={0.8} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.29, 0.055, 10, 28]} />
            <meshStandardMaterial color={red} roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.62, 0.15]}>
            <sphereGeometry args={[0.06, 12, 12]} />
            <meshStandardMaterial color="#f4c25b" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
      );
    case 4:
      return (
        <group>
          <mesh rotation={[0, Math.PI / 2, 0]} position={[0, 0.02, 0]}>
            <torusGeometry args={[0.34, 0.03, 8, 32, Math.PI]} />
            <meshStandardMaterial color="#7b3fe4" roughness={0.5} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.33, -0.02, 0]}>
              <sphereGeometry args={[0.12, 16, 16]} />
              <meshStandardMaterial color="#fff" roughness={1} />
            </mesh>
          ))}
        </group>
      );
    case 5:
      return (
        <group position={[0, 0.27, 0]}>
          <mesh>
            <cylinderGeometry args={[0.22, 0.22, 0.12, 24, 1, true]} />
            <meshStandardMaterial color="#f4c25b" metalness={0.85} roughness={0.2} side={THREE.DoubleSide} />
          </mesh>
          {Array.from({ length: 6 }, (_, i) => {
            const a = (i / 6) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.sin(a) * 0.21, 0.11, Math.cos(a) * 0.21]}>
                <coneGeometry args={[0.045, 0.12, 8]} />
                <meshStandardMaterial color="#f4c25b" metalness={0.85} roughness={0.2} />
              </mesh>
            );
          })}
          <mesh position={[0, 0, -0.22]}>
            <sphereGeometry args={[0.035, 10, 10]} />
            <meshStandardMaterial color="#e0233c" metalness={0.3} roughness={0.1} />
          </mesh>
        </group>
      );
    case 6:
      return (
        <group>
          <mesh rotation={[0, Math.PI / 2, 0]} position={[0, 0.04, 0]}>
            <torusGeometry args={[0.35, 0.035, 8, 32, Math.PI]} />
            <meshStandardMaterial color="#222" roughness={0.4} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.33, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.11, 0.11, 0.08, 20]} />
              <meshStandardMaterial color="#333" roughness={0.35} />
            </mesh>
          ))}
        </group>
      );
    default:
      return (
        <group position={[0.12, 0.27, 0]} rotation={[0, 0, -0.3]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.1, 0, 0]} scale={[1, 0.7, 0.5]}>
              <sphereGeometry args={[0.11, 16, 16]} />
              <meshStandardMaterial color="#e0233c" roughness={0.6} />
            </mesh>
          ))}
          <mesh>
            <sphereGeometry args={[0.05, 12, 12]} />
            <meshStandardMaterial color="#b5122a" />
          </mesh>
        </group>
      );
  }
}

function Chair() {
  return (
    <group position={[0, 0, 0.22]}>
      <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.08, 0.7]} />
        <meshStandardMaterial color="#6b3f22" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.95, 0.32]} castShadow>
        <boxGeometry args={[0.8, 0.9, 0.08]} />
        <meshStandardMaterial color="#5a321a" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.4, 0.32]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.06, 0.06, 0.86, 12]} />
        <meshStandardMaterial color="#5a321a" roughness={0.6} />
      </mesh>
      {[
        [-0.34, -0.28],
        [0.34, -0.28],
        [-0.34, 0.3],
        [0.34, 0.3],
      ].map(([x, z]) => (
        <mesh key={`${x}${z}`} position={[x, 0.22, z]}>
          <cylinderGeometry args={[0.035, 0.035, 0.45, 8]} />
          <meshStandardMaterial color="#4a2814" />
        </mesh>
      ))}
    </group>
  );
}

const lerp = THREE.MathUtils.lerp;

export default function Character({ seat, pos, angle, lookAt }: { seat: number; pos: THREE.Vector3; angle: number; lookAt: (s: number) => THREE.Vector3 | null }) {
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  const emotes = useGame((s) => s.emotes);
  const hits = useFx((s) => s.hits[seat] ?? 0);
  const throwAt = useFx((s) => s.throwAt);
  const avatar = ((room.avatars[seat] ?? seat) % 8 + 8) % 8;
  const color = SEAT_COLORS[seat % SEAT_COLORS.length];
  const skin = SKIN[avatar];
  const knit = useMemo(() => knitTexture(color, ACCENT[avatar]), [color, avatar]);
  const faces = useMemo(() => Object.fromEntries((['idle', 'happy', 'smug', 'shock', 'sad', 'think', 'blink'] as Mood[]).map((m) => [m, faceTexture(skin, m)])) as unknown as Record<Mood, THREE.Texture>, [skin]);

  const body = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const armL = useRef<THREE.Group>(null!);
  const armR = useRef<THREE.Group>(null!);
  const faceMat = useRef<THREE.MeshStandardMaterial>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const snow = useRef<THREE.Group>(null!);
  const mood = useRef<Mood>('idle');
  const blinkAt = useRef(2000 + Math.random() * 3000);

  const active = room.status === 'live' && room.actor === seat;
  const isThief = beat?.kind === 'yoink' && beat.actor === seat;
  const isVictim = beat?.kind === 'yoink' && beat.victim === seat;
  const opening = beat?.kind === 'pick' && beat.actor === seat;
  const winner = room.status === 'ended' && room.winner === seat;
  const lastEmote = emotes.filter((e) => e.seat === seat).at(-1);

  useFrame((st, dt) => {
    const t = st.clock.elapsedTime;
    const now = performance.now();
    const sinceHit = now - hits;
    const bk = beat ? now - beat.t0 : 1e9;
    let m: Mood = 'idle';
    let bodyY = Math.sin(t * 1.8 + seat) * 0.02;
    let lean = 0;
    let lx = 0.35, lz = -0.22, rx = 0.35, rz = 0.22; // arm rotations: +x swings forward, -z/+z swings the left/right arm out
    let headTilt = Math.sin(t * 0.7 + seat * 2) * 0.06;

    if (active && !beat) {
      m = 'think';
      rx = 2.2;
      rz = -0.55;
      headTilt = 0.18;
    }
    if (opening) {
      m = bk < 900 ? 'think' : 'happy';
      const clap = Math.sin(now / 55) * 0.25;
      lx = rx = 1.2;
      lz = 0.55 + clap;
      rz = -0.55 - clap;
      lean = 0.15;
    }
    if (isThief) {
      m = 'smug';
      const k = Math.min(1, bk / 350);
      const back = Math.max(0, (bk - 700) / 600);
      rx = lerp(0.3, 1.6, k) - back * 1.2;
      lean = 0.35 * k - back * 0.3;
    }
    if (isVictim) {
      const k = bk - YOINK_MS * 0.7;
      if (k > 0) {
        m = k < 900 ? 'shock' : 'sad';
        lx = rx = 2.9;
        lz = -0.3;
        rz = 0.3;
        if (k < 500) bodyY += Math.sin((k / 500) * Math.PI) * 0.4;
      }
    }
    if (room.status === 'ended') {
      if (winner) {
        m = 'happy';
        lx = rx = 2.8 + Math.sin(t * 8) * 0.25;
        lz = -0.35;
        rz = 0.35;
        bodyY += Math.abs(Math.sin(t * 5)) * 0.22;
      } else if (beat?.kind !== 'end' || bk > 1500) m = room.finalUsd[seat] >= R.SEAT_USD_MICRO ? 'smug' : 'sad';
    }
    if (lastEmote && now - lastEmote.t0 < 1500) {
      m = lastEmote.kind === 'shock' ? 'shock' : 'happy';
      if (lastEmote.kind === 'clap') {
        lx = rx = 1.3;
        lz = 0.5 + Math.sin(now / 60) * 0.25;
        rz = -0.5 - Math.sin(now / 60) * 0.25;
      }
    }
    if (sinceHit < 1300) {
      m = sinceHit < 600 ? 'shock' : 'smug';
      headTilt = -0.5 * Math.max(0, 1 - sinceHit / 500);
    }
    if (m === 'idle' && now % 5000 > blinkAt.current && now % 5000 < blinkAt.current + 130) m = 'blink';

    if (m !== mood.current && faceMat.current) {
      mood.current = m;
      faceMat.current.map = faces[m];
    }

    body.current.position.y = THREE.MathUtils.damp(body.current.position.y, bodyY, 14, dt);
    body.current.rotation.x = THREE.MathUtils.damp(body.current.rotation.x, lean, 8, dt);
    armL.current.rotation.x = THREE.MathUtils.damp(armL.current.rotation.x, lx, 10, dt);
    armL.current.rotation.z = THREE.MathUtils.damp(armL.current.rotation.z, lz, 10, dt);
    armR.current.rotation.x = THREE.MathUtils.damp(armR.current.rotation.x, rx, 10, dt);
    armR.current.rotation.z = THREE.MathUtils.damp(armR.current.rotation.z, rz, 10, dt);

    // look at whatever is happening
    const focus = beat ? lookAt(beat.box) : room.status === 'live' && room.actor !== seat ? lookAt(-1 - room.actor) : null;
    let yaw = 0;
    if (focus) {
      const local = body.current.worldToLocal(focus.clone());
      yaw = THREE.MathUtils.clamp(Math.atan2(-local.x, -local.z), -0.9, 0.9);
    }
    head.current.rotation.y = THREE.MathUtils.damp(head.current.rotation.y, yaw, 6, dt);
    head.current.rotation.x = THREE.MathUtils.damp(head.current.rotation.x, headTilt, 8, dt);
    head.current.rotation.z = Math.sin(t * 1.3 + seat) * 0.04;

    if (ring.current) {
      ring.current.rotation.z = t * 1.5;
      const s = active ? 1 + Math.sin(t * 6) * 0.05 : 0.001;
      ring.current.scale.setScalar(THREE.MathUtils.lerp(ring.current.scale.x, s, 0.2));
    }
    if (snow.current) {
      snow.current.visible = sinceHit < 1600;
      snow.current.scale.setScalar(sinceHit < 1600 ? Math.min(1, sinceHit / 80) * (sinceHit > 1200 ? 1 - (sinceHit - 1200) / 400 : 1) : 0.001);
    }
  });

  const hidden = seat === me;
  return (
    <group position={pos} rotation={[0, angle, 0]}>
      <mesh ref={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.66, 0.045, 8, 48]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3} toneMapped={false} />
      </mesh>
      <group visible={!hidden}>
        <Chair />
        <group
          ref={body}
          onClick={(e) => {
            if (hidden) return;
            e.stopPropagation();
            playClick();
            throwAt(ME, seat);
            if (room.bots[seat] && Math.random() < 0.65) setTimeout(() => throwAt(seat, ME), 900 + Math.random() * 700);
          }}
          onPointerOver={() => !hidden && (document.body.style.cursor = 'crosshair')}
          onPointerOut={() => (document.body.style.cursor = 'default')}
        >
          {/* torso */}
          <mesh position={[0, 0.82, 0]} castShadow>
            <capsuleGeometry args={[0.34, 0.42, 8, 20]} />
            <meshStandardMaterial map={knit} roughness={0.95} />
          </mesh>
          {/* scarf */}
          <mesh position={[0, 1.13, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.21, 0.075, 10, 24]} />
            <meshStandardMaterial color={ACCENT[(avatar + 3) % 8] === '#fff4e4' ? '#c8102e' : ACCENT[(avatar + 3) % 8]} roughness={1} />
          </mesh>
          <mesh position={[0.12, 0.92, -0.25]} rotation={[0.2, 0, 0.15]}>
            <boxGeometry args={[0.11, 0.32, 0.05]} />
            <meshStandardMaterial color={ACCENT[(avatar + 3) % 8] === '#fff4e4' ? '#c8102e' : ACCENT[(avatar + 3) % 8]} roughness={1} />
          </mesh>
          {/* arms pivot at the shoulders; mittens at the ends */}
          {[
            [armL, -1],
            [armR, 1],
          ].map(([ref, s]) => (
            <group key={s as number} ref={ref as React.RefObject<THREE.Group>} position={[(s as number) * 0.38, 1.02, 0]}>
              <mesh position={[0, -0.24, 0]} castShadow>
                <capsuleGeometry args={[0.095, 0.3, 6, 12]} />
                <meshStandardMaterial map={knit} roughness={0.95} />
              </mesh>
              <mesh position={[0, -0.47, 0]} castShadow>
                <sphereGeometry args={[0.11, 14, 14]} />
                <meshStandardMaterial color={ACCENT[avatar] === '#fff4e4' ? '#fff4e4' : ACCENT[avatar]} roughness={1} />
              </mesh>
            </group>
          ))}
          {/* head */}
          <group ref={head} position={[0, 1.5, 0]}>
            <mesh castShadow>
              <sphereGeometry args={[0.32, 40, 28]} />
              <meshStandardMaterial ref={faceMat} map={faces.idle} roughness={0.75} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * 0.31, -0.02, 0]}>
                <sphereGeometry args={[0.07, 12, 12]} />
                <meshStandardMaterial color={skin} roughness={0.75} />
              </mesh>
            ))}
            <mesh position={[0, -0.02, -0.315]}>
              <sphereGeometry args={[0.045, 12, 12]} />
              <meshStandardMaterial color={skin} roughness={0.6} />
            </mesh>
            <Hat k={avatar} />
            <group ref={snow} position={[0.05, 0.05, -0.3]} visible={false}>
              {[
                [0, 0, 0, 0.11],
                [0.1, 0.06, 0.02, 0.07],
                [-0.09, -0.05, 0.02, 0.08],
                [0.05, -0.1, 0.03, 0.06],
                [-0.05, 0.1, 0.03, 0.05],
              ].map(([x, y, z, r], i) => (
                <mesh key={i} position={[x, y, z]}>
                  <sphereGeometry args={[r, 10, 10]} />
                  <meshStandardMaterial color="#fff" roughness={1} />
                </mesh>
              ))}
            </group>
          </group>
          {!hidden && <Html position={[0, 2.25, 0]} center distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`ntag ${active ? 'on' : ''}`} style={{ ['--c' as string]: color }}>
              <i />
              {room.names[seat]}
              {active && !beat && <span className="dots"><b /><b /><b /></span>}
              {room.status === 'ended' && <em>${(room.finalUsd[seat] / 1e6).toFixed(2)}</em>}
            </div>
            {lastEmote && performance.now() - lastEmote.t0 < 1600 && (
              <div key={lastEmote.id} className="emote-pop">
                {EMOJI[lastEmote.kind]}
              </div>
            )}
          </Html>}
        </group>
      </group>
    </group>
  );
}
