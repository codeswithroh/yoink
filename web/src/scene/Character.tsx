// A seated player: the CC0 "RobotExpressive" model (Tomás Laulhé / Quaternius), tinted per seat,
// with a festive hat. Plays real skeletal animations for game events and sets facial morphs for moods.
import { Html, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as R from '../game/rules';
import { EMOJI, LID_POP_MS, SEAT_COLORS, YOINK_MS, useGame } from '../game/store';
import { ME, useFx } from './fx';
import { playClick } from '../audio/sfx';

const ROBOT = '/models/robot.glb';
useGLTF.preload(ROBOT);
const HEIGHT = 2.05;
export const HEAD_Y = 1.75;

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


type Mood = 'idle' | 'shock' | 'sad' | 'smug' | 'happy';
const MORPH: Record<Mood, [number, number, number]> = { idle: [0, 0, 0], happy: [0, 0, 0], shock: [0, 1, 0], sad: [0, 0, 1], smug: [0.55, 0, 0] };

export default function Character({ seat, pos, angle, lookAt }: { seat: number; pos: THREE.Vector3; angle: number; lookAt: (s: number) => THREE.Vector3 | null }) {
  const gltf = useGLTF(ROBOT);
  const room = useGame((s) => s.room);
  const me = useGame((s) => s.me);
  const beat = useGame((s) => s.beat);
  const emotes = useGame((s) => s.emotes);
  const hits = useFx((s) => s.hits[seat] ?? 0);
  const throwAt = useFx((s) => s.throwAt);
  const avatar = (((room.avatars[seat] ?? seat) % 8) + 8) % 8;
  const color = SEAT_COLORS[seat % SEAT_COLORS.length];

  const rig = useMemo(() => {
    const scene = SkeletonUtils.clone(gltf.scene) as THREE.Object3D;
    let face: THREE.Mesh | null = null;
    let headBone: THREE.Object3D | null = null;
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        const src = m.material as THREE.MeshStandardMaterial;
        const mat = new THREE.MeshPhysicalMaterial({ color: src.color, roughness: 0.32, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.18 });
        if (src.name === 'Main') mat.color = new THREE.Color(color);
        if (src.name === 'Grey') mat.color = new THREE.Color('#e9e4dc');
        if (src.name === 'Black') {
          mat.color = new THREE.Color('#15110e');
          mat.roughness = 0.15;
        }
        m.material = mat;
        if (m.morphTargetDictionary && 'Sad' in m.morphTargetDictionary) face = m;
      }
      if ((o as THREE.Bone).isBone && o.name === 'Head') headBone = o;
    });
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene, true);
    const scale = HEIGHT / (box.max.y - box.min.y || 1);
    return { scene, face: face as THREE.Mesh | null, headBone: headBone as THREE.Object3D | null, scale };
  }, [gltf, color]);

  const mixer = useMemo(() => new THREE.AnimationMixer(rig.scene), [rig]);
  const actions = useMemo(() => Object.fromEntries(gltf.animations.map((c) => [c.name, mixer.clipAction(c)])) as Record<string, THREE.AnimationAction>, [gltf, mixer]);
  const base = useRef('Idle');
  const shot = useRef<THREE.AnimationAction | null>(null);
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mood = useRef<Mood>('idle');
  const moodUntil = useRef(0);

  const setBase = (name: string) => {
    const next = actions[name];
    if (!next) return;
    const prev = actions[base.current];
    base.current = name;
    if (shot.current) return;
    next.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.3).play();
    if (prev && prev !== next) prev.fadeOut(0.3);
  };
  const play = (name: string, holdMs?: number) => {
    const a = actions[name];
    if (!a) return;
    clearTimeout(back.current);
    const from = shot.current ?? actions[base.current];
    a.reset().setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    a.fadeIn(0.2).play();
    if (from && from !== a) from.fadeOut(0.2);
    shot.current = a;
    const ms = holdMs ?? a.getClip().duration * 1000 - 150;
    back.current = setTimeout(() => {
      if (shot.current !== a) return;
      shot.current = null;
      const b = actions[base.current];
      b.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(0.4).play();
      a.fadeOut(0.4);
    }, ms);
  };
  const feel = (m: Mood, ms = 1600) => {
    mood.current = m;
    moodUntil.current = performance.now() + ms;
  };

  useEffect(() => {
    actions.Idle?.reset().play();
    actions.Idle?.setEffectiveTimeScale(0.8 + ((seat * 37) % 10) / 25);
    return () => {
      clearTimeout(back.current);
      mixer.stopAllAction();
    };
  }, [actions, mixer, seat]);

  // turn starts
  const active = room.status === 'live' && room.actor === seat;
  useEffect(() => {
    if (active && !beat) play('Wave');
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  // opening, yoinking, being yoinked
  useEffect(() => {
    if (!beat) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (beat.kind === 'pick' && beat.actor === seat) {
      const tier = beat.tier;
      timers.push(
        setTimeout(() => {
          if (tier === 'grail') {
            play('Jump');
            feel('shock', 1200);
          } else if (tier === 'rare') {
            play('ThumbsUp');
            feel('happy');
          } else if (tier === 'common') play('Yes');
          else {
            play('No');
            feel('sad', 2000);
          }
        }, LID_POP_MS[tier] + 80),
      );
    }
    if (beat.kind === 'yoink' && beat.actor === seat) {
      play('Punch');
      feel('smug', YOINK_MS + 1200);
      timers.push(setTimeout(() => play('ThumbsUp'), YOINK_MS));
    }
    if (beat.kind === 'yoink' && beat.victim === seat) {
      timers.push(
        setTimeout(() => {
          play('No');
          feel('shock', 700);
          timers.push(setTimeout(() => feel('sad', 2200), 700));
        }, YOINK_MS * 0.6),
      );
    }
    return () => timers.forEach(clearTimeout);
  }, [beat?.t0]); // eslint-disable-line react-hooks/exhaustive-deps

  // snowball to the face
  useEffect(() => {
    if (!hits) return;
    play('Death', 900);
    feel('shock', 900);
  }, [hits]); // eslint-disable-line react-hooks/exhaustive-deps

  // emotes
  const lastEmote = emotes.filter((e) => e.seat === seat).at(-1);
  useEffect(() => {
    if (!lastEmote) return;
    const k = lastEmote.kind;
    if (k === 'laugh') {
      play('Yes');
      feel('happy');
    } else if (k === 'shock') {
      play('Jump');
      feel('shock');
    } else if (k === 'fire') play('ThumbsUp');
    else play('Wave');
  }, [lastEmote?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // end of table
  useEffect(() => {
    if (room.status !== 'ended') {
      if (base.current !== 'Idle') setBase('Idle');
      return;
    }
    const id = setTimeout(() => {
      if (room.winner === seat) setBase('Dance');
      else if (room.finalUsd[seat] < R.SEAT_USD_MICRO) {
        play('No');
        feel('sad', 6000);
      } else play('Yes');
    }, 1200);
    return () => clearTimeout(id);
  }, [room.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const body = useRef<THREE.Group>(null!);
  const hat = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const root = useRef<THREE.Group>(null!);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), q: new THREE.Quaternion(), pq: new THREE.Quaternion(), up: new THREE.Vector3() }), []);

  useFrame((st, dt) => {
    mixer.update(Math.min(dt, 0.05));
    const now = performance.now();
    const t = st.clock.elapsedTime;
    if (now > moodUntil.current) mood.current = room.status === 'ended' && room.winner === seat ? 'happy' : 'idle';
    if (rig.face?.morphTargetInfluences) {
      const target = MORPH[mood.current];
      for (let i = 0; i < 3; i++) rig.face.morphTargetInfluences[i] = THREE.MathUtils.damp(rig.face.morphTargetInfluences[i], target[i], 10, dt);
    }
    // turn toward the action
    const focus = beat ? lookAt(beat.box) : room.status === 'live' && room.actor !== seat ? lookAt(-1 - room.actor) : null;
    let yaw = 0;
    if (focus && root.current) {
      const local = root.current.worldToLocal(tmp.v.copy(focus));
      yaw = THREE.MathUtils.clamp(Math.atan2(-local.x, -local.z), -0.7, 0.7);
    }
    body.current.rotation.y = THREE.MathUtils.damp(body.current.rotation.y, yaw, 4, dt);
    // hat follows the head bone
    if (rig.headBone && hat.current) {
      rig.headBone.getWorldPosition(tmp.v);
      rig.headBone.getWorldQuaternion(tmp.q);
      tmp.up.set(0, 1, 0).applyQuaternion(tmp.q).multiplyScalar(0.36);
      tmp.v.add(tmp.up);
      hat.current.parent!.worldToLocal(tmp.v);
      hat.current.position.copy(tmp.v);
      hat.current.parent!.getWorldQuaternion(tmp.pq);
      hat.current.quaternion.copy(tmp.pq.invert().multiply(tmp.q));
    }
    if (ring.current) {
      ring.current.rotation.z = t * 1.5;
      const s = active ? 1 + Math.sin(t * 6) * 0.05 : 0.001;
      ring.current.scale.setScalar(THREE.MathUtils.lerp(ring.current.scale.x, s, 0.2));
    }
  });

  const hidden = seat === me;
  return (
    <group ref={root} position={pos} rotation={[0, angle, 0]}>
      <mesh ref={ring} position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.7, 0.045, 8, 48]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={3} toneMapped={false} />
      </mesh>
      <group ref={body} visible={!hidden}>
        <group
          onClick={(e) => {
            if (hidden) return;
            e.stopPropagation();
            playClick();
            throwAt(ME, seat);
            if (room.bots[seat] && Math.random() < 0.65) setTimeout(() => throwAt(seat, ME), 1000 + Math.random() * 700);
          }}
          onPointerOver={() => !hidden && (document.body.style.cursor = 'crosshair')}
          onPointerOut={() => (document.body.style.cursor = 'default')}
        >
          <primitive object={rig.scene} scale={rig.scale} rotation={[0, Math.PI, 0]} />
          <mesh position={[0, HEIGHT / 2, 0]} visible={false}>
            <cylinderGeometry args={[0.55, 0.55, HEIGHT, 8]} />
          </mesh>
        </group>
        <group ref={hat} scale={0.95}>
          <Hat k={avatar} />
        </group>
        {!hidden && (
          <Html position={[0, HEIGHT + 0.55, 0]} center distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
            <div className={`ntag ${active ? 'on' : ''}`} style={{ ['--c' as string]: color }}>
              <i />
              {room.names[seat]}
              {active && !beat && (
                <span className="dots">
                  <b />
                  <b />
                  <b />
                </span>
              )}
              {room.status === 'ended' && <em>${(room.finalUsd[seat] / 1e6).toFixed(2)}</em>}
            </div>
            {lastEmote && performance.now() - lastEmote.t0 < 1600 && (
              <div key={lastEmote.id} className="emote-pop">
                {EMOJI[lastEmote.kind]}
              </div>
            )}
          </Html>
        )}
      </group>
    </group>
  );
}
