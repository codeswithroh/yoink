// Room dressing from free models (credits in public/models/CREDITS.md):
// a Christmas tree, a gift pile, a snowman, stockings, a gingerbread man and an animated Santa host.
import { Clone, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { LID_POP_MS, useGame } from '../game/store';

const P = (n: string) => `/models/props/${n}.glb`;
['tree', 'giftpile', 'snowman', 'stockings', 'gingerbread', 'santa'].forEach((n) => useGLTF.preload(P(n)));

function fit(obj: THREE.Object3D, height: number) {
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj, true);
  const h = b.max.y - b.min.y || 1;
  return { s: height / h, y: -b.min.y * (height / h) };
}

type G = { position?: [number, number, number]; rotation?: [number, number, number] };

export function Prop({ name, height, ...g }: { name: string; height: number } & G) {
  const { scene } = useGLTF(P(name));
  const { s, y } = useMemo(() => {
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return fit(scene, height);
  }, [scene, height]);
  return (
    <group {...g}>
      <Clone object={scene} scale={s} position={[0, y, 0]} />
    </group>
  );
}

/** Santa runs the table: idles by the tree, jumps when a big gift comes out and at the bell. */
export function Santa(g: G) {
  const gltf = useGLTF(P('santa'));
  const beat = useGame((s) => s.beat);
  const status = useGame((s) => s.room.status);
  const { scene, s, y } = useMemo(() => {
    const scene = SkeletonUtils.clone(gltf.scene);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = true;
    });
    return { scene, ...fit(scene, 1.7) };
  }, [gltf]);
  const mixer = useMemo(() => new THREE.AnimationMixer(scene), [scene]);
  const act = useMemo(() => Object.fromEntries(gltf.animations.map((c) => [c.name.split('|').pop()!, mixer.clipAction(c)])), [gltf, mixer]);

  const hop = (times = 1) => {
    const j = act.Jump;
    const i = act.Idle;
    if (!j || !i) return;
    j.reset().setLoop(THREE.LoopRepeat, times).fadeIn(0.15).play();
    i.fadeOut(0.15);
    j.clampWhenFinished = false;
    setTimeout(() => {
      i.reset().fadeIn(0.3).play();
      j.fadeOut(0.3);
    }, j.getClip().duration * 1000 * times);
  };

  useEffect(() => {
    act.Idle?.play();
    return () => {
      mixer.stopAllAction();
    };
  }, [act, mixer]);

  useEffect(() => {
    if (!beat) return;
    if (beat.kind === 'pick' && (beat.tier === 'grail' || beat.tier === 'rare')) {
      const id = setTimeout(() => hop(beat.tier === 'grail' ? 3 : 1), LID_POP_MS[beat.tier]);
      return () => clearTimeout(id);
    }
    if (beat.kind === 'yoink') hop(1);
  }, [beat?.t0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (status === 'ended') hop(4);
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dt) => mixer.update(Math.min(dt, 0.05)));
  return (
    <group {...g}>
      <primitive object={scene} scale={s} position={[0, y, 0]} />
    </group>
  );
}
