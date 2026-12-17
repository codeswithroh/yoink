# YOINK sound spec

All SFX and both music loops are synthesized in `research/sfx.ts` (Web Audio API, no deps, 492 lines, passes `tsc --strict`). We ship zero audio files. CC0 packs below are drop-in upgrades if a synth sound tests badly.

**Rules we took from the best:**
- **Audio leads the reveal timing.** Loot-box designers prototype the reveal sound before the art, because the audio timing drives everything else ([Kotaku](https://kotaku.com/why-opening-loot-boxes-feels-like-christmas-according-1793446800)). The 3D lid animation syncs to the ms offset that `playOpen()` returns.
- **Rising pitch on consecutive gains.** In Balatro each scored card plays the next note up a scale, and each Joker trigger nudges pitch and speed higher ([AV Club](https://www.avclub.com/balatro-hones-the-art-of-making-numbers-go-up), [breakdown](https://blakecrosley.com/guides/design/balatro)). Our live value ticks climb a pentatonic scale while a gift keeps going up and reset on any drop.
- **A rarity tell just before the reveal.** Genshin and Star Rail flash the meteor colour before the card shows. Our riser sounds the same for every tier for 75% of its length. In the last ~250 ms it climbs into shimmer for a grail or deflates for a dud.
- **Near-miss, not punishment.** For a dud, two notes start to rise and then give up into a sad trombone. It should get a laugh, not feel like a loss.
- **Layer the juice.** Every big moment gets sound plus screen shake, particles and number roll. The grail stacks sub boom, crash, brass, a held shimmer chord and a 22-coin shower.
- **One key.** Everything is in D major, and the stingers use the D major pentatonic (D E F# A B), so a stinger never clashes with the music under it.

## 1. SFX list

| Event | Sound | Recipe (`sfx.ts` fn) | CC0 fallback |
|---|---|---|---|
| Hover box | soft triangle "tink". Each box index has its own pentatonic note, so sweeping the row plays a run | `playHover(i)`, 120 ms, 45 ms cooldown | Kenney Interface Sounds `glass_*` |
| Pick box | 160→60 Hz thump + rising fifth D5→A5 | `playPick()` | Kenney `confirmation_*` |
| Shake | 3–6 bandpassed noise rattles (700–1400 Hz) + cardboard knock | `playShake(0..1)` at 0/240/480 ms, getting louder | Kenney Casino `chips-collide-*` |
| Ribbon pull | 16 accelerating zip clicks + 300→900 Hz whistle, 380 ms | `playRibbon()` | |
| Lid pop | cork: sine 900→180 Hz in 60 ms + air puff | `playLidPop()` | |
| Anticipation riser | noise sweep 400→5 kHz + saw glide D4→D5. Last 25% branches by tier | `playRiser(0.9, tier)` | |
| Reveal dud | 2 rising notes, then a 4-note descending filtered saw trombone with vibrato | `playReveal('dud')`, music ducks 3 dB | |
| Reveal common | D-F#-A bell arpeggio 60 ms apart + air sparkle | ducks 3 dB | |
| Reveal rare | 4-note arpeggio + held Dmaj9 shimmer, 1.6 s | ducks 6 dB | |
| Reveal grail | 120→38 Hz boom, crash, brass D chord, 22 random coin pings panned wide | ducks 10 dB for 2.2 s | |
| Value tick up/down | up: triangle blip, next pentatonic step per consecutive tick. Down: short falling blip that resets the streak | `valueTick(dir)`, max 12/s | |
| Yoink | whoosh 400→4.5 kHz + slide whistle 500→1700 Hz + pop + cheeky G5→D6 "ta-da", panned to the thief | `playYoink(pan)` | |
| Victim sting (robbed player only) | "dun dun DUNN" saw stabs D3 D3 F3 + low hit | `playVictim()` | |
| Lock clank | 4 inharmonic square partials (523/1187/1849/2631 Hz) + thud + latch click | `playLock()` | Kenney Interface `click_*` layered |
| Turn start | your turn: bell A5→E6. Others: one quiet marimba D5 | `playTurnStart(isMine)` | |
| Countdown | 15–6 s: quiet alternating clock tick. 5–1 s: square beep climbing a semitone each second. ≤3 s: adds heartbeat + half-second off-tick | `countdownTick(s)` once per second | |
| Timeout | two detuned saws (110/116.5 Hz) beating, 500 ms | `playTimeout()` (or `countdownTick(0)`) | |
| Game end | brass cadence I–IV–V–I (winner) or I–IV–I (others), timpani, crowd swell + coin shower for winner | `playGameEnd(won)`, music ducks 30 dB | Kenney Casino chip pours |
| UI click | 12 ms noise tick + 1.4 kHz blip, ±60 cents | `playClick()` | Kenney `click_001-005` |
| Emotes | laugh: 4 descending formant squares. Shock: slide up + gasp. Fire: crackle. Clap: 6 noise claps | `playEmote(kind, pan)`, 250 ms cooldown | |

**Open timeline** (`playOpen(tier)` returns 1980): shakes at 0/240/480, ribbon at 700, riser 1080–1980, pop 1980, reveal 2020. The full open takes ~2 s, which keeps 4–8 players watching without dragging a 15 s turn.

## 2. Music

| | Lobby ("Cozy Swap") | Game ("Yoink Run") |
|---|---|---|
| Tempo / key | 92 BPM, D major | 124 BPM (+8 BPM in the final two turns), B minor / D major |
| Progression | Dmaj7–Bm7–Gmaj7–A7 (I–vi–IV–V) | Bm–G–D–A (vi–IV–I–V) |
| Parts | triangle pad, music-box bell melody (85% note probability so it never loops exactly), sleigh-bell 8ths with 2&4 accents, soft kick on 1 and 3 | 4-on-floor kick, octave square bass, offbeat hats, triangle plucks |
| Generative sketch | 16-step lookahead scheduler (25 ms timer, 120 ms horizon), chord tones drive the melody | same scheduler. Layers come from `setMusicIntensity()` |

**Adaptive layers:**
- **Level 0** (start): kick, bass, offbeat hats, sparse plucks.
- **Level 1** (after the first yoink): snare on 2 and 4, plus 16th hats.
- **Level 2** (last two turns or last two sealed boxes): +8 BPM, 16th plucks, and a noise riser every 4 bars.

The music should feel like it's leaning forward just as the steals get worth the most.

**Ducking:**
- Music sits on its own duck gain. Stingers dip it with a 40 ms attack, a hold, and a 700 ms release: common −3, your-turn chime −4, yoink −5, timeout and rare −6, victim −7, grail −10, game end −30 (then `startMusic('off')`).
- UI ticks, hovers and clicks never duck.
- If we ever swap in licensed loops, keep them in D major or retune the stinger root (`mtof` offsets) to match.

**CC0 / royalty-free music fallback:**
- OpenGameArt "Christmas" tag, filtered to CC0: https://opengameart.org/art-search-advanced?field_art_tags_tid=christmas (check each track's license).
- Pixabay Music "christmas" (Pixabay Content License: free, no attribution, can't resell as-is): https://pixabay.com/music/search/christmas/
- Prefer the generative loops: they cost 0 KB and are guaranteed to be in key with the stingers.

## 3. Mixing and randomization

**Targets.** The web plays on laptop and phone speakers. Aim for an integrated −16 LUFS ±2 LU and a −1 dBTP true peak. That is the GANG/Meta figure for mobile and handheld, and what Sony and GANG use is far quieter (−23/−24 LUFS) because consoles play through a TV ([GANG IESD](https://www.audiogang.org/wp-content/uploads/2015/04/IESD-Mix-Ref-Levels-v03.02.pdf), [Designing Sound](https://designingsound.org/2013/02/different-loudness-ranges-for-console-and-mobile-games/)).

**Bus gains** (implemented):

| Bus | Gain | Role |
|---|---|---|
| master | −3 dB → compressor (−12 dB threshold, 4:1, 3 ms attack) | glue + safety limiter |
| SFX | −4 dB | reveals, yoinks, clock in the last 5 s: these must cut through |
| UI | −10 dB | hovers, clicks, value ticks, clock in the first 10 s: felt, not heard |
| music | −14 dB | 10 dB under SFX, so stingers cut through without making the music small |
| reverb return | −8 dB | only on bells, shimmer and the fanfare. Dry UI stays close and snappy |

**Frequency lanes.**

| Lane | Range | Who lives there |
|---|---|---|
| sub | < 150 Hz | kick, booms, heartbeat |
| body | 150–1000 Hz | bass, victim stabs, trombone |
| presence | 1–4 kHz | clock beeps, yoink whistle, bells: the "you must hear this" band |
| air | > 6 kHz | hats, sleigh bells, sparkle |

Music plucks are low-passed at 3 kHz and pads at 1.4 kHz, so the 1–4 kHz band stays clear for gameplay cues.

**Fatigue rules** (implemented):
- Pitch jitter ±8–60 cents per play (`jit`). Gain jitter ±1 dB on every voice (`gj`).
- Random noise start offsets, so two rattles never share a waveform.
- Per-sound cooldowns: hover 45 ms, click 30 ms, value tick 80 ms, emote 250 ms.
- Musical rather than random variation where it helps: the box index sets the hover note, the tick streak sets the scale step, and the lobby melody plays each note at 85% probability.
- Mute persists in `localStorage` (`yoink.muted`). `initAudio()` must run on the first pointerdown, or browsers keep the AudioContext suspended.

**Why these intervals:**
- Rising major arpeggios and perfect fifths read as "reward / go". They are the consonant, open intervals behind most win jingles.
- Descending semitones (the trombone) and minor thirds (victim stab) read as loss or drama.
- Two detuned saws beat at about 6 Hz, which reads as "error" (the timeout buzzer).
- Pentatonic-only stingers have no half steps, so overlapping sounds from 8 players can't clash.
- A clock that rises a semitone per second and adds an off-beat at 3 s makes the last 5 s feel like they're speeding up, even though the turn timer stays at 1 Hz.

## 4. References

1. [Lootbox Sound Design Breakdown, Brent Richard Audio (YouTube)](https://www.youtube.com/watch?v=sS5AO8dLtc4): layer-by-layer build of a loot-box open.
2. [How to make the perfect Lootbox Sound Effect (YouTube)](https://www.youtube.com/watch?v=QYj0aMnDRZU): riser → impact → sparkle structure we copy.
3. [Balatro design study, blakecrosley.com](https://blakecrosley.com/guides/design/balatro): per-card rising notes plus layered feedback channels.
4. [Balatro hones the art of making numbers go up, AV Club](https://www.avclub.com/balatro-hones-the-art-of-making-numbers-go-up): pitch and speed climb with each trigger.
5. [Why opening loot boxes feels like Christmas, Kotaku](https://kotaku.com/why-opening-loot-boxes-feels-like-christmas-according-1793446800): reveal chime and audio-first timing. It's also our holiday framing.
6. [Honkai: Star Rail gacha animations, PC Gamer](https://www.pcgamer.com/uk/honkai-star-rails-gacha-animations-have-no-right-to-go-this-hard/): rarity tell before the reveal.
7. [GANG IESD mix reference levels (PDF)](https://www.audiogang.org/wp-content/uploads/2015/04/IESD-Mix-Ref-Levels-v03.02.pdf): −16 LUFS mobile / −24 console targets.
8. [Kenney Interface Sounds (CC0)](https://kenney.nl/assets/interface-sounds) and [Kenney Casino Audio (CC0, 50 files)](https://kenney.nl/assets/casino-audio): drop-in fallbacks for clicks, chips and cards. Credit appreciated, not required.
