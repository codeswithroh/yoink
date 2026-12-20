<div align="center">

<img src="docs/yoink.gif" alt="A bot yoinks the player's gift at a 3D table" width="720">

# YOINK

**A gift swap where every gift is a live crypto token.**<br>
Open a sealed box or steal someone's gift. Prices move while you decide. Keep the tokens you hold when the bell rings.

[![Play](https://img.shields.io/badge/play-yoink--eta.vercel.app-ffc145?style=for-the-badge)](https://yoink-eta.vercel.app)
[![Demo video](https://img.shields.io/badge/watch-2%20min%20demo-c8102e?style=for-the-badge&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=Wev_tdFC41I)

[![Solana devnet](https://img.shields.io/badge/Solana-devnet-9945FF?logo=solana&logoColor=white)](https://explorer.solana.com/address/HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn?cluster=devnet)
![MagicBlock](https://img.shields.io/badge/MagicBlock-TEE%20%C2%B7%20VRF%20%C2%B7%20cranks%20%C2%B7%20oracle-111)
![Anchor](https://img.shields.io/badge/Anchor-1.0-blue)
![React](https://img.shields.io/badge/React%2019-three.js-61dafb?logo=react&logoColor=black)
![Tests](https://img.shields.io/badge/tests-11%20rust%20%C2%B7%205%20web-2ea44f)

No wallet, no install, works on a phone.

</div>

---

## Contents

- [Screenshots](#screenshots)
- [How a round goes](#how-a-round-goes)
- [For judges: 60-second check](#for-judges-60-second-check)
- [What judges can check](#what-judges-can-check)
- [Why this game](#why-this-game)
- [How it uses MagicBlock](#how-it-uses-magicblock)
- [Measured on devnet](#measured-on-devnet)
- [Getting started](#getting-started)
- [Sound](#sound) · [Limits](#limits) · [Credits](#credits)

## Screenshots

| | |
|---|---|
| ![Landing page](docs/landing.jpg) | ![Opening screen](docs/gate.jpg) |
| **Landing.** One button to a real table. | **Opening screen.** Your rivals and the three rules. |
| ![Table](docs/table.jpg) | ![Last Call](docs/last-call.jpg) |
| **Your turn.** Gifts tagged YOINK can be stolen. | **Last Call.** One final swap each. |
| ![The bell](docs/bell.jpg) | ![Results](docs/results.jpg) |
| **The bell.** Final values revealed, last place first. | **Results.** Fair-deal check, XP and the claim. |

## How a round goes

1. **Sit down.** 2 to 8 seats. Each seat adds about $5 of sealed gifts to the pile.
2. **Open or yoink.** On your turn, open a sealed box or take a gift someone already opened. Whoever you rob goes next and can't take it straight back. A gift locks after 2 yoinks.
3. **Last Call.** Once every box is open, each player in turn order gets one final swap, or keeps.
4. **The bell.** Prices lock, the highest value wins, and everyone mints the gift they hold as SPL tokens.

## For judges: 60-second check

1. Open https://yoink-eta.vercel.app and press **Play now, no wallet**. A burner wallet is created in your browser and you sit at the first free on-chain table. If nobody joins within 20 s, a bot takes the second seat.
2. Watch the lobby card: **MagicBlock VRF is dealing the boxes…** That is a real VRF request. The 3D table appears when the callback lands.
3. Tap a box twice to open it, or tap someone's gift twice to yoink it. Each action is a transaction on the TEE rollup. The **TEE rollup · last tx ↗** chip links to it.
4. Do nothing for 15 s. The Hydra crank opens a box for you. Nobody's browser sends that transaction.
5. At the end, the results card shows **✓ Every box re-derived from the published randomness matches the commitment**. Your browser recomputed all boxes from the VRF output and checked them against the hash posted before the first box opened.
6. Press **Claim gift on Solana**. The game state is committed back to Solana, then real SPL tokens are minted to your burner wallet. The rent is paid by a sponsor wallet, so you never need SOL.
7. Open **Dashboard** → **Your gifts** to see the tokens in your wallet, with an explorer link.

Want to see the privacy part? Try to read a table's `boxes` account on the rollup with any wallet. It returns `null` while the game runs. See [Privacy](#what-the-tee-is-for).

---

## What judges can check

| Check | Where |
|---|---|
| Play instantly, no wallet or popups | Burner wallet in the browser, sponsor pays claim fees |
| Bots fill empty seats | A bot sits down after 20 s alone |
| Box contents provably hidden | `boxes` account returns `null` on the rollup for every wallet |
| Deal provably fair | Results card re-derives every box from the published VRF output against the commitment |
| Explorer link for every step | Results card → **On-chain receipts**: join, picks, yoinks, Last Call, settle and claim, each linked |
| Real assets at the end | Claim mints SPL tokens on Solana devnet |
| Automated end-to-end test | `scripts/e2e.mjs` plays a full game on devnet and claims (about 34 s) |
| Measured latency | [Measured on devnet](#measured-on-devnet) |

## Why this game

White-elephant gift swaps are a party game most people already know. YOINK adds one thing: each gift is a token amount, not a fixed value, so a $4 BONK can overtake a $6 SOL before the last box opens. *When* you steal matters as much as *what*.

The game only works if the box contents are secret. On a public chain anyone could read the account and know what is in every box. MagicBlock's Private Ephemeral Rollup lets the boxes live in an account that no wallet can read, ours included.

| Rule | Value |
|---|---|
| Seats | 2 to 8 |
| Box value | about $5 per seat: one grail (3 to 4x), one dud, the rest $2 to $6 |
| Turn | 15 s shot clock (19 s on the first turn) |
| Yoink | the person you rob goes next and can't take it straight back |
| Lock | a gift locks after 2 yoinks |
| Last Call | once every box is open, each player in turn order gets one swap (or keeps). Then the bell rings at live prices |
| Gifts | SOL, BTC, ETH, BONK, WIF, JUP, PENGU, POPCAT, priced from MagicBlock's oracle every slot |

### Daily Deal

One table a day that everyone plays: the same five boxes, the same four rivals and the same turn order, all derived from `sha256("yoink-daily-v1:" + date)`. The market is the only thing that differs between runs. Your first run is posted to a public board, which lives on Solana devnet as Memo transactions signed by the sponsor wallet (`web/server/daily.ts`), so any score can be checked in an explorer. The dashboard shows today's board, a daily streak and a countdown to the next deal.

---

## How it uses MagicBlock

| Piece | What it does in YOINK | Where |
|---|---|---|
| **Private Ephemeral Rollup (TEE)** | `room` and `boxes` PDAs are delegated to the TEE validator. `boxes` gets a permission account with zero members, so its contents can't be read by anyone while the game runs. | `programs/yoink/src/lib.rs` `delegate_pda`, `init_permission` |
| **VRF** | One request per game picks which token goes in which box, the grail and dud slots, and the turn order. Only the VRF program identity can call `callback_deal`. | `start`, `callback_deal` |
| **Commitment** | `callback_deal` posts `sha256(randomness, assets, values, nonce, room)` to the public `room` account before any box opens. The randomness is published when the game ends, and the browser re-derives every box. | `logic.rs` `commitment`, `web/src/game/rules.ts` |
| **Hydra crank** | One crank per table runs `tick` every 20 slots: it unwraps a pending pick, opens a box for a player whose clock ran out (in Last Call it keeps their gift), and rings the bell at live prices when Last Call is over. If the VRF callback hasn't landed after a few seconds, it deals from TEE entropy instead and marks the game so (the results card says which). | `arm_crank`, `tick` |
| **Oracle on the rollup** | Gift values come from the Pyth Lazer feeds MagicBlock keeps on the rollup. The program rejects prices older than 10 minutes. | `oracle.rs` |
| **Commit + undelegate** | `settle` commits the finished room to Solana. `claim` reads the committed result and mints the gift as SPL tokens, once per seat per game. | `settle`, `claim`, `process_undelegation` |

```mermaid
flowchart LR
  P[Browser<br/>burner wallet] -- join · pick · yoink · keep --> ER
  subgraph ER[MagicBlock Private Ephemeral Rollup · TEE]
    R[room PDA<br/>public state]
    B[boxes PDA<br/>permission: no members]
    O[oracle feeds]
  end
  V[MagicBlock VRF] -- callback_deal --> R
  V -- fills --> B
  C[Hydra crank<br/>tick every 20 slots] -- unwrap · timeouts · bell --> R
  O -- prices --> R
  R -- settle: commit + undelegate --> L1[(Solana devnet)]
  L1 -- claim: mint SPL --> P
  S[Sponsor wallet] -. pays rent .-> L1
```

### What the TEE is for

Three attacks a public chain would allow, and what stops each one:

1. **Reading the boxes.** The `boxes` account sits behind a permission with no members. `getAccountInfo` on the rollup returns `null` for every wallet. The e2e script checks this.
2. **Simulating a pick to peek.** Picking a box and opening it are two instructions in different slots. `unwrap` fails in the same slot as the pick, so a simulated transaction learns nothing.
3. **Rigging the deal.** The commitment is public before the first box opens. If the operator changed a box, the browser check at the end would fail.

---

## Measured on devnet

From `scripts/e2e.mjs` and the browser:

| Step | Time |
|---|---|
| Join a table (TEE rollup) | ~380 ms |
| Pick a box | ~220 ms |
| VRF deal | under 1 s after `start` |
| `settle` reaching Solana | ~2.5 s |
| Claim through the sponsor | ~2 s |

Program: [`HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn`](https://explorer.solana.com/address/HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn?cluster=devnet)

---

## Getting started

### Repo layout

```
programs/yoink/      Anchor program (rooms, deal, pick/unwrap, yoink, tick, settle, claim)
web/                 React + three.js game, dashboard and landing page
  src/chain/         rollup client: TEE auth, instruction builders, account decoding
  src/game/          rules (shared with the program), store, bots
  src/scene/         the 3D table
  server/claim.ts     claim sponsor (pays rent for claims); bundled to api/claim.js for Vercel
  qa/                Playwright WebGL screenshot harness
scripts/
  deploy.mjs         uploader for SBPF v3 programs
  setup.mjs          creates mints and 4 tables, delegates them, arms the cranks
  e2e.mjs            plays a full 2-player game on devnet and claims
research/            game design, sound design and 3D notes
```

### Run it locally

```bash
cd web && npm install && npm run dev
```

Practice tables run entirely in the browser. On-chain tables talk to devnet. Claims fall back to the burner paying its own rent when the sponsor function isn't running.

### Build and deploy the program

Devnet only accepts SBPF v3 programs, which the Solana 2.x CLI can't deploy, hence the custom uploader:

```bash
cargo-build-sbf --arch v3 --tools-version v1.58
```

```bash
node scripts/deploy.mjs ~/.config/solana/id.json target/deploy/yoink-keypair.json <buffer-keypair> target/deploy/yoink.so
```

```bash
node scripts/setup.mjs
```

```bash
node scripts/e2e.mjs
```

### Tests

```bash
cargo test -p yoink
```

```bash
cd web && npx vitest run
```

The Rust tests cover the deal, turn order, yoink-back and lock rules, the commitment, the pick/unwrap split and oracle fallbacks. One of them checks the program against a vector produced by the TypeScript rules, so the browser's verification re-derives the same boxes the program dealt.

---

## Sound

Every sound is synthesized in the browser with the Web Audio API, no samples. Opening a box plays three shakes, a ribbon pull and a riser whose payoff depends on the tier (grail, normal or dud). The shot clock ticks quietly and gets more urgent in the last five seconds. A yoink is a rising whoosh with a snap. Notes in `research/sound-design.md`.

## Limits

- Devnet only. Gifts are devnet SPL tokens minted by the program, priced against real market feeds.
- Four tables. A table in play can be watched but not joined.
- Burner wallets live in `localStorage`. Clearing site data loses the wallet and its gifts.

---

## Credits

3D players: Quaternius Animated Men and Women packs (CC0). Room props via poly.pizza: Santa Claus by J-Toastie, Christmas Tree by mehreen1919, Snowman by Dakota_Du, Christmas Stockings and Christmas Presents by MiniPoly (all CC-BY 3.0), Gingerbread Man by Polygonal Mind (CC0). Chair, HDRI and parquet from Poly Haven (CC0). Full list in `web/public/models/CREDITS.md`.
