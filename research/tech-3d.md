# YOINK client: 3D stack, look, assets, techniques

Versions checked on npm 2026-12-17. One dev, ~2.5 days, 60 fps laptop, playable on phones.

## 1. Stack (pin these)

```bash
npm create vite@latest yoink -- --template react-ts
npm i react@19.3.1 react-dom@19.3.1 three@0.187.0 \
  @react-three/fiber@9.8.2 @react-three/drei@10.7.9 \
  @react-three/postprocessing@3.2.2 postprocessing@6.39.6 \
  @react-spring/three@10.1.2 maath@0.10.8 zustand@5.1.0
npm i -D @types/three@0.187.0 vite-plugin-node-polyfills@0.28.0 r3f-perf@7.2.3
```

Peer limits that bite: fiber 9.8 wants `react >=19 <19.4`; postprocessing 6.39 wants `three <0.188`. Do not bump three past 0.187.

- **Physics: no.** `@react-three/rapier@2.2.0` works with React 19, but gifts never tumble freely. Rapier adds ~600 KB of WASM and makes networked state harder to sync. Every motion here is scripted.
- **Animation:** `@react-spring/three` for anything triggered by state (lid pop, hover scale, seat highlight); it's interruptible and has spring physics for free. `maath/easing` (`easing.damp3`, `dampLookAt`) inside `useFrame` for continuous follow motion (flight arcs, label drift). Skip GSAP; it fights React state.
- **Camera:** drei `<CameraControls>` (wraps `camera-controls@3`). Unlike OrbitControls it has `setLookAt(..., true)` with built-in smooth transitions, so "focus the active seat" and "user orbits freely" are one control.
- **Solana + Vite:** `@solana/web3.js` latest is now **3.2.1 (kit-based)**, but `@coral-xyz/anchor@0.32.1` and `@magicblock-labs/ephemeral-rollups-sdk@0.20.1` both depend on **web3.js 1.x** and need `Buffer`. Pin `@solana/web3.js@1.99.0` and add:

```ts
// vite.config.ts
import { nodePolyfills } from 'vite-plugin-node-polyfills'
export default defineConfig({
  plugins: [react(), nodePolyfills({ include: ['buffer', 'process'], globals: { Buffer: true, process: true } })],
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
})
```
Lazy-load the wallet/Anchor chunk (`React.lazy`) so the 3D scene paints before 1 MB of Solana JS parses.

## 2. Look: cozy low-poly in a day

- **Materials:** `meshStandardMaterial` with `flatShading`, roughness 0.8, a 6-color palette (cranberry `#c8324b`, pine `#2f6b4f`, cream `#f4ead5`, gold `#e8b64c`, ice blue `#9cc9e3`, walnut `#6b4430`). Toon (`meshToonMaterial` + 3-step gradientMap) reads well for characters. Avoid matcaps; they ignore the warm lights.
- **Lighting:** `<Environment preset="apartment" environmentIntensity={0.4} />` for soft fill. Add one warm `directionalLight` (`#ffd8a8`, castShadow, 1024 map) as the "fireplace". Add 2–3 small `pointLight`s with warm colors on the tree for bokeh under bloom.
- **Shadows:** `<ContactShadows opacity={0.5} blur={2.5} far={4} resolution={512} frames={1}/>` under the table. Rerender it only when gifts land; `frames={1}` bakes once. `AccumulativeShadows` looks better but is static, and gifts move, so skip it.
- **Post:** `<EffectComposer multisampling={0}><Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.6}/><Vignette darkness={0.5}/><SMAA/></EffectComposer>`. Give emissive items (tree lights, gold ribbons, "YOINK!" flash) `emissiveIntensity > 1` and `toneMapped={false}` so only they bloom.
- **Snow / sparkle:** drei `<Sparkles count={80} scale={[12,6,12]} size={2} speed={0.3} color="#fff"/>` for ambient snow by a window. Add a second burst `<Sparkles>` that you mount for 1.2 s on gift open.
- **Text:** drei `<Text>` (troika SDF, cheap, crisp) for nametags and the "YOINK!" shout. Use a chunky rounded font: Fredoka or Baloo 2 from Google Fonts (OFL), self-host the .woff. Use `Text3D` only for the title logo; it needs a typeface JSON and is heavier.

## 3. Assets (all GLB/glTF; don't commit packs, pick ~15 files)

| What | Source | License |
|---|---|---|
| Presents, Christmas tree, snowman, cookies, train | KayKit Holiday Bits, https://kaylousberg.itch.io/holiday-bits (free tier, 55+ models, glTF) | CC0 |
| Table, chairs, sofa, fireplace, rug | KayKit Furniture Bits, https://kaylousberg.itch.io/furniture-bits; or Kenney Furniture Kit, https://kenney.nl/assets/furniture-kit | CC0 |
| Room/cabin, trees, holiday props | Kenney Holiday Kit, https://kenney.nl/assets/holiday-kit (100 assets) | CC0 |
| Seated avatars with idle/cheer anims | Kenney Mini Characters, https://kenney.nl/assets/mini-characters (animated, tiny poly count); or KayKit Adventurers + KayKit Character Animations, https://kaylousberg.itch.io/kaykit-adventurers, https://kaylousberg.itch.io/kaykit-character-animations | CC0 |
| Alt furniture | Quaternius Furniture, https://quaternius.com/packs/furniture.html | CC0 |
| One-offs | Poly Pizza, https://poly.pizza/search/present (many are **CC-BY 3.0**, so credit in README) | CC-BY / CC0, per model |

Pipeline: `npx gltfjsx model.glb --transform --types` produces a Draco/meshopt-compressed GLB plus a typed JSX component. Put the result in `/public/models` and `useGLTF.preload()` everything behind the lobby screen.

**Build procedurally instead of downloading:**
- **Gift box.** A base box, a separate lid box, and two thin ribbon boxes per part, plus a torus bow. The lid must be its own mesh to animate it, and colors come from the gift seed. That's ~30 lines (below).
- **Token coins.** A `cylinderGeometry(0.3,0.3,0.06,32)` with the token logo PNG as a `map` on the cap material. Use one `InstancedMesh` per token for coin fountains.
- **Table.** A `cylinderGeometry` top on a lathe leg, and the seats are just positions on a circle.

## 4. Techniques

**Gift box with animated lid (spring pop, ribbon "untie", shake on hover).**
```tsx
import { useSpring, a } from '@react-spring/three'
export function Gift({ color, ribbon, opened, onOpen }: P) {
  const [hover, setHover] = useState(false)
  const { lidY, lidRot, bow, s } = useSpring({
    lidY: opened ? 1.6 : 0.55, lidRot: opened ? -0.9 : 0,
    bow: opened ? 0 : 1, s: hover && !opened ? 1.08 : 1,
    config: opened ? { tension: 260, friction: 12 } : { tension: 300, friction: 20 },
  })
  return (
    <a.group scale={s} onClick={(e) => (e.stopPropagation(), onOpen())}
      onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)}>
      <mesh castShadow position-y={0.25}><boxGeometry args={[1, 0.5, 1]} /><meshStandardMaterial color={color} flatShading /></mesh>
      <mesh position-y={0.25}><boxGeometry args={[1.02, 0.51, 0.14]} /><meshStandardMaterial color={ribbon} /></mesh>
      <a.group position-y={lidY} rotation-x={lidRot}>
        <mesh castShadow><boxGeometry args={[1.08, 0.14, 1.08]} /><meshStandardMaterial color={color} flatShading /></mesh>
        <mesh><boxGeometry args={[1.1, 0.15, 0.14]} /><meshStandardMaterial color={ribbon} /></mesh>
        <a.mesh scale={bow} position-y={0.15}><torusKnotGeometry args={[0.12, 0.04, 48, 6, 2, 3]} /><meshStandardMaterial color={ribbon} emissive={ribbon} emissiveIntensity={0.3} /></a.mesh>
      </a.group>
    </a.group>
  )
}
```
For drama, sequence it: a 300 ms jitter (`rotation-z` spring with `loop`), then the pop, a `Sparkles` burst, and coins rising out of the box.

**Flying a gift along an arc between seats (yoink).**
```tsx
const tmp = new THREE.Vector3()
function FlyingGift({ from, to, onDone, children }: { from: V3; to: V3; onDone(): void; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null!); const t = useRef(0)
  const curve = useMemo(() => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to)
    const mid = a.clone().lerp(b, 0.5).setY(Math.max(a.y, b.y) + 2.5)
    return new THREE.QuadraticBezierCurve3(a, mid, b)
  }, [from, to])
  useFrame((_, dt) => {
    t.current = Math.min(1, t.current + dt / 0.9)          // 0.9 s flight
    const k = 1 - Math.pow(1 - t.current, 3)                 // easeOutCubic
    ref.current.position.copy(curve.getPoint(k))
    ref.current.rotation.y += dt * 8                         // spin while flying
    ref.current.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.3)
    if (t.current === 1) onDone()
  })
  return <group ref={ref}>{children}</group>
}
```
Mount it with the stolen gift as the child. On `onDone`, commit the new owner in the zustand store. Add a trail with drei `<Trail width={0.6} color="#e8b64c" length={4}>` around the mesh.

**Camera rig: focus the active seat, user can still orbit.**
```tsx
import { CameraControls } from '@react-three/drei'
function Rig({ activeSeat, seats }: { activeSeat: number; seats: V3[] }) {
  const cc = useRef<CameraControls>(null!)
  const idle = useRef(0)
  useEffect(() => {                       // on turn change: glide toward the active seat
    const [x, , z] = seats[activeSeat]
    const dir = new THREE.Vector3(x, 0, z).normalize()
    cc.current.setLookAt(dir.x * 7, 4.5, dir.z * 7, x * 0.4, 0.8, z * 0.4, true)
  }, [activeSeat])
  useFrame((_, dt) => {                   // after 6 s of no input, drift back
    idle.current += dt
    if (idle.current > 6) { idle.current = 0; cc.current.setLookAt(0, 7, 9, 0, 0.6, 0, true) }
  })
  return <CameraControls ref={cc} makeDefault minDistance={4} maxDistance={14}
    maxPolarAngle={Math.PI / 2.1} smoothTime={0.35}
    onStart={() => (idle.current = -999)} onEnd={() => (idle.current = 0)} />
}
```
Inspecting a gift is the same move: `cc.current.fitToBox(giftMesh, true, { paddingTop: .3, ... })`. Esc or a click on empty space calls `cc.current.reset(true)`.

**Hover highlight:** drei `<Outlines thickness={0.03} color="#fff"/>` as a child of the hovered mesh. It's cheaper than the postprocessing `Outline`/`Selection` pass and works on mobile. Set `document.body.style.cursor` in pointer handlers.

**Live price labels:** use drei `<Html center distanceFactor={8} occlude="blending" position={[0,1.4,0]}>` with a small DOM pill that shows ticker, value, and a green/red delta. Update its text through a ref from the price store, not React state, so 1 Hz ticks don't rerender the scene. Show at most 8 labels and hide them when the camera is far (`useThree` distance check).

**Performance budget:**
- `<Canvas dpr={[1, 1.75]} shadows="soft" gl={{ antialias: false, powerPreference: 'high-performance' }}>`
- `<PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(1.75)}>`, and drop Bloom + shadows on decline.
- Use `<AdaptiveDpr pixelated/>` and `<BakeShadows/>` for the static room. Use `<Instances>` for coins, snow, and lights on the tree.
- Keep it under 150 draw calls and under 100k tris. Check with `r3f-perf` in dev.
- Mobile: `CameraControls` handles touch orbit and pinch. Use a portrait FOV of 55 vs 40 on landscape.

## 5. Repos to copy patterns from

- pmndrs/racing-game, https://github.com/pmndrs/racing-game (2.2k stars). A full r3f game with a zustand store, leva tuning, postprocessing, and a mobile control layer.
- wass08/r3f-multiplayer-pirate-card-game, https://github.com/wass08/r3f-multiplayer-pirate-card-game. A turn-based party card game around a 3D table with seats, a camera per turn, and HTML overlays. This is the closest analog to YOINK.
- wass08/r3f-playroom-multiplayer-shooter-game, https://github.com/wass08/r3f-playroom-multiplayer-shooter-game. Shows multiplayer state sync into r3f and lobby flow.
- wass08/r3f-sims-online-final, https://github.com/wass08/r3f-sims-online-final. Room/furniture placement, avatars with animations, and socket sync.
- pmndrs/ecctrl, https://github.com/pmndrs/ecctrl. Camera follow and character animation-state patterns. brunosimon/folio-2025, https://github.com/brunosimon/folio-2025, is a reference for cozy look and audio polish (vanilla three).
