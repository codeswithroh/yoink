# YOINK game design spec (3D, r3f)

Stack: `@react-three/fiber` + `drei` (CameraControls, Html, Billboard, Trail, ContactShadows, Environment, Sparkles) + `@react-three/postprocessing` (Bloom only) + GSAP timelines for scripted beats + `maath/easing.damp3` for idle motion + Howler for audio. All geometry from primitives (RoundedBox, Torus, Cylinder, Capsule). Optional CC0 props from Kenney (kenney.nl, holiday/furniture kits) and poly.pizza.

---

## 1. Scene layout

| Thing | Spec |
|---|---|
| Table | Cylinder r=3.0, h=0.15, top at y=0.8. Felt material (#1b4d3e, roughness 0.9). Wood rim: Torus r=3.0, tube 0.08 |
| Seats | n players at angle `θi = -π/2 + 2π·i/n`, radius 3.7. **Rotate the ring so the local player is always seat 0, nearest the camera.** Avatar = Capsule (r 0.35, h 0.6) + Sphere head (r 0.3), tinted with a player color from an 8-color palette. Name tag: `Billboard` + `Html` 0.4 above the head |
| Sealed boxes | Center cluster, ring r=0.9 (≤6 boxes) or 2 rings (r 0.6 / 1.3) for 7-8. RoundedBox 0.5³, two ribbon strips (0.52×0.08×0.52), bow = 2 Torus. Idle: bob ±0.03 at 0.5 Hz, phase offset per box |
| Opened gifts | Sit on the table in front of owner at r=2.5. A token coin (Cylinder r 0.25, logo texture) floats 0.35 above an open box |
| Room | Dark warm background (#120d0a), `Environment preset="apartment"`, one warm SpotLight over the table (angle 0.6, penumbra 0.8), ContactShadows under the table, `Sparkles` (count 40) as dust/snow |
| Camera default | position (0, 6.5, 8.5), target (0, 0.8, 0), FOV 42 |
| Orbit limits | `CameraControls`: polar 15°–75°, distance 4–13, azimuth unlimited, truck (pan) disabled, smoothTime 0.25 |

Interaction:
- **Drag / one-finger** orbits around the table. **Wheel / pinch** zooms.
- **Hover/tap a gift or box** gives an outline (drei `Outlines`, 0.03) and a tooltip.
- **Double-click / long-press (400 ms) a gift** opens inspect mode. The gift flies to 1.5 units in front of the camera over 350 ms, sits inside `PresentationControls` (free rotate, snap back on release), and shows a 24h sparkline, token amount, yoink pips and owner history. Esc or tap outside returns it.
- **Auto-camera:** on Open/Yoink, `setLookAt` moves to the action over 600 ms. Any user drag cancels it. 2 s after the beat ends, the camera eases back to the user's last manual pose.
- Double-tap on empty space resets the camera to the default.

---

## 2. Core loop beat sheet (ms)

**Turn start (0–600)**
- A 6 px ring in the player color draws around the active avatar (200 ms).
- A SpotLight (intensity 0 to 30, 300 ms) falls on that seat. Other seats dim to 40%.
- Banner slides in from the top: "SAM'S TURN" (300 ms, easeOutBack). Local player: "YOUR TURN" plus a 2-note chime and a 40 ms vibrate on phones.
- Every gift that is legal to yoink gets a 1 Hz pulsing outline. Illegal ones (locked, or the "no yoink-back" gift) show a padlock or ↩✕ icon.

**Choose (up to 15 000)**
- Hover a sealed box: it lifts 0.15 (150 ms) and plays a soft "tok".
- Hover a gift: a red outline and a "YOINK $8.42" chip appear.
- Tap selects and shows one big contextual button (OPEN or YOINK). A second tap confirms. This prevents mis-taps on mobile.

**Open sequence.** Total duration by tier: 2.2 s (Dud), 2.6 s (Solid), 3.2 s (Sweet), 4.4 s (Grail). The client knows the tier before animating, so the anticipation can scale with it.

| t (ms) | Beat |
|---|---|
| 0–200 | Box lifts 0.4 (easeOutBack); other boxes sink 0.05 and darken |
| 200–800 (to 1 800 for Grail) | Shake: rotZ sine at 14 Hz. Amplitude ramps 2° to 6° (Dud/Solid), 2° to 10° (Sweet), 2° to 14° (Grail). The gap between box and ribbon glows in the tier color, with emissive ramping 0 to 2 |
| +250 | Ribbon pull: strips scale to 0 along their long axis. The bow pops up 0.6 while spinning 540° and fades |
| +60 | **Hit-stop**: freeze everything for 60 ms (120 ms for Grail) |
| +300 | Lid pops: y +1.2, rotX 35°, easeOutCubic, then falls off the table. A light beam (open Cylinder, additive, tier color) shoots up for 400 ms. Burst of 40/80/150/300 confetti (instanced planes) |
| +700 | Coin rises 0.8 while spinning 2 turns and decelerating (easeOutQuart). The value counter counts from $0.00 to the value over 800 ms (easeOutExpo). A tick sound plays every 0.25 at rising pitch |
| Grail only | 300 ms at timeScale 0.35 at peak. Camera dollies 15% closer. Bloom intensity 0.6 to 2 and back over 600 ms. Screen shake 0.25 units for 300 ms. Every avatar turns its head to the box (lookAt, 400 ms) |
| +500 | Gift arcs to the owner's spot. Quadratic bezier with peak y+1.8, 500 ms. Lands with squash (1.2, 0.8, 1.2), springs back over 200 ms, thud sound |

**Yoink sequence (about 2.0 s)**

| t (ms) | Beat |
|---|---|
| 0–250 | Thief avatar leans toward the target (rotX 15°). A dashed arc line in the thief color draws from thief to gift |
| 250–330 | Hit-stop 80 ms. Gift squashes to (1.15, 0.85) |
| 330–930 | Gift flies along the bezier with peak y+2.5, 600 ms, spinning 1 turn, with a `Trail` (width 0.4, thief color) and a whoosh sound panned by x position |
| 930–1130 | Lands with squash/stretch and a 0.12 camera shake for 150 ms |
| 930–1730 | Victim reacts: jumps +0.4, flashes red for 150 ms twice. A "YOINKED!" stamp over the victim scales 2.5 to 1 (easeOutBack, 250 ms), holds 400 ms, then fades. A crowd "ooooh" plays |
| 1 730 | The victim's turn starts immediately. Their banner reads "YOUR TURN · can't yoink back from SAM" |

**Lock (2nd yoink).** This plays after the landing. A gold wireframe cage (Box edges) scales 0 to 1 over 200 ms. A padlock icon drops from 0.5 above with a bounce, followed by a metal clank. A "LOCKED" chip appears. The gift's outline turns gold for good and its yoink pips fill.

**Timeout**
- At 5 s left, the ring turns red and a tick sounds each second.
- At 3 s, the ring pulses at 2 Hz and the music low-pass opens.
- At 0, a "TOO SLOW" stamp shows and the clock opens a random sealed box using the normal open sequence.

**End of game (about 12 s)**
- 0 ms: the last gift lands. Pause 1 s, then the lights dim to 30%.
- 1 s: the camera cranes to a top-down orbit (polar 15°, 3 s, auto-rotating at 6°/s).
- 4 s: gifts are spotlit one at a time in ascending value, 700 ms each. Each shows the final $, P&L vs entry in green or red, and its owner.
- About 9 s: the #1 gift gets a crown, a gold beam and confetti.
- About 10 s: the leaderboard overlay appears. It has 3 awards ("Biggest yoink", "Diamond hands" for the biggest gain while held, "Robbed" for the most-yoinked player), a share card button and a Claim button.

---

## 3. Value tiers and tells

Tiers are relative to entry E (example E = $5, gift range $1–20):

| Tier | Value | Beam/glow | Shake | Confetti | Sound |
|---|---|---|---|---|---|
| Dud | < 0.7E ($1–3.5) | gray #9aa0a6 | 600 ms, 6° | 40 gray | deflated kazoo "pfff" |
| Solid | 0.7–1.4E ($3.5–7) | blue #3b82f6 | 600 ms | 80 | pop + chime |
| Sweet | 1.4–2.4E ($7–12) | purple #a855f7 | 1 000 ms, 10° | 150 | pop + 3-note arpeggio |
| Grail | > 2.4E ($12–20) | gold #fbbf24 + god rays | 1 600 ms, 14° | 300 + coins | slow-mo whoosh, fanfare, crowd cheer |

- **Fake-out (FC-walkout style).** 15% of Solid opens start with a Sweet-color glow that drops to blue at the hit-stop. This is cheap to build, and the tension it adds is worth it.
- **Asset-type tell on the coin.** Degen tokens (BONK, WIF) get a neon green rim and a jittery ticker that updates 4×/s. Blue chips (SOL, JUP, xNVDA) get a navy rim and update 1×/s. Players can read volatility at a glance.

---

## 4. Readability and UX

- **Gift label** (drei `Html`, `occlude`, distanceFactor 8), 3 lines:
  - token logo and symbol
  - **$8.42** at 22 px bold
  - Δ since opened (+3.1% green / −2.0% red) and two yoink pips (●○)
- **Live ticks.** On a change, the value flashes green or red for 300 ms and a "+$0.04" particle floats up 0.3 and fades in 600 ms. Throttle the UI to 4 Hz even if the ER sends faster.
- **Rank crown.** The highest-valued unlocked gift wears a small crown. It names the obvious steal target and moves live as prices tick.
- **HUD**, 4 elements only:
  - top center: turn banner with the 15 s ring
  - top right: mini leaderboard (avatar, $, sorted, animated reorder 300 ms)
  - bottom left: "Sealed: 4 · avg $6.10" chip
  - bottom center: the contextual OPEN/YOINK button, 56 px tall, full width on mobile
- **Mobile:** one-finger orbit, pinch zoom, tap to select, long-press to inspect. Hit targets are at least 44 px: raycast against an invisible sphere r=0.45 around each gift. Use `dpr={[1, 1.75]}`. Disable Bloom when `navigator.hardwareConcurrency < 6`. Lock the screen to landscape if possible and keep it usable in portrait.
- **Emotes:** 4 buttons (😂 😱 🔥 🧂). They play as a sprite that pops over the avatar (scale 0 to 1.2 to 1, 250 ms, lasts 1.5 s). Limit 1 per 2 s. Bots fire 😱 when yoinked and 🔥 on a Grail.
- **Audio:**
  - music loop at 100 BPM, a lo-fi jingle
  - tension layer fades in under 5 s left
  - music ducks −8 dB during reveals
  - all SFX come from Kenney CC0 packs (Interface, Impact, Casino)
  - pitch-randomize ±5% on repeated sounds (ticks, thuds)

---

## 5. Game-theory tweaks (no rule changes)

1. **Show the open-vs-steal math.** FiveThirtyEight's rule is to steal if a stealable gift is worth at least the average. The prize table is public and opened boxes are known, so the client can show "Sealed avg $6.10" next to every gift value. The decision becomes "$8.42 sure thing vs $6.10 average with a Grail still out there". Also show "Grail still sealed? YES" as a gold chip until the Grail appears.
2. **Volatility is the twist.** A degen gift at $9 and rising might be worth more or less than a SOL gift at $10. Show Δ since opened and a 60 s sparkline in inspect mode. Late yoinks are a bet on momentum, which is the "Play the Market" angle.
3. **Make the yoink-back ban visible.** The ↩✕ icon on the gift you just lost creates revenge chains (A steals from B, B steals from C) and keeps more players involved.
4. **Lock pips create urgency.** A gift at 1/2 yoinks is the hottest target, because whoever takes it next keeps it. Pulse gifts at 1/2 with an amber outline.
5. **Late seats are strongest.** Simulations agree the last players do best (R-bloggers sim; SimVAR's 10k-game sim). Show turn order as a strip so early players know they will likely be robbed. That is the drama.
6. **Bots** use the 538 threshold rule plus noise. Steal if max(stealable) ≥ sealedAvg × U(0.85, 1.25). Prefer gifts at 1/2 pips. Take 2–6 s to decide, so they feel human.

---

## 6. Top 10 references

1. **GMTK, "Secrets of Game Feel and Juice"** (https://www.youtube.com/watch?v=216_5nu4aVQ). Take the checklist: anticipation, squash/stretch, hit-stop, particles, sound layering.
2. **Jan Willem Nijman, "The Art of Screenshake"** (https://www.youtube.com/watch?v=AJdEqssNZ-U). Hit-pause around 20 ms per impact, camera kick, permanence (confetti stays on the table).
3. **FiveThirtyEight, white elephant game theory** (https://fivethirtyeight.com/videos/white-elephant-yankee-swap-game-theory/). The steal-if-at-least-average heuristic, used for the bots and the "Sealed avg" chip.
4. **SimVAR, "How to Actually Win White Elephant (10,000 sims)"** (https://www.youtube.com/watch?v=f8tvbhq6RnQ). Turn-position advantage: lean into late-seat drama.
5. **Jeff & Lauren, "How to win the White Elephant"** (https://www.youtube.com/watch?v=wH2bbzYMezI). 5.5M views. The emotion is the steal reaction, so give the victim the stamp and the camera.
6. **Alex McSauce, "EA FC 24 Pack Animation explained"** (https://www.youtube.com/watch?v=GG4abNbpRks). Staged reveal where light color and flare signal rarity before the answer. Copy the fake-out.
7. **r/MagicArena, new pack opening "suuuper satisfying"** (https://www.reddit.com/r/MagicArena/comments/16y3prx/). Players cite weight, sound and a rarity-colored glow. Match tier sound to tier color.
8. **r/godot, satisfying card pack opening** (https://www.reddit.com/r/godot/comments/1nsnrhs/). An indie-scale tear, burst and flip you can rebuild with GSAP.
9. **Wawa Sensei, multiplayer card game in R3F + Playroom** (https://www.youtube.com/watch?v=1dVSudmc2DA). Table, seats, turn state and card-to-player motion in r3f: the closest structural template.
10. **r/threejs, recreating a 3D gift box animation** (https://www.reddit.com/r/threejs/comments/1p2d0qq/) and **"3D Gift Box in One HTML File"** (https://www.youtube.com/watch?v=yFtnFiZLBAM). Gift box materials, lighting and lid/confetti, in plain three.js.

Also useful:
- the Ghosh & Mahdian paper on equilibria of gift-exchange games (threshold strategies)
- r/threejs, "free 3D card game inspired by TCG Pocket" (https://www.reddit.com/r/threejs/comments/1y0sims/)

---

## Build order (about 2.5 days)

- **Day 1:** table, seats, boxes, camera controls, inspect mode, turn state from a local mock store (zustand).
- **Day 2:** open and yoink GSAP timelines, tiers, lock, timeout, live tickers, HUD.
- **Day 3 AM:** end ceremony, emotes, audio, mobile pass, bots.

Cut in this order if behind: fake-out, emotes, inspect sparkline, god rays.
