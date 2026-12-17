# YOINK: a gift swap where every gift is a live market

Solana Blitz v11 · "Play the Market" · deadline **Tue Dec 22, 10:00 UTC (15:30 IST)**

> 4–8 players chip in USDC. The pot becomes sealed gift boxes filled with real tokens (SOL, BONK, JUP, tokenized stocks). On your turn, open a sealed box or **yoink** an opened gift from someone else. Gift values tick live with the market while you decide. When the last box opens, everyone walks away owning their gift's tokens.

White-elephant gift swap (a generic party format, not a branded game) × a live portfolio. Ships the week of Christmas.

---

## 1. What the research says

### The hackathon
- Theme: Entertainment Finance. Users "trade, collect, compete and win assets they actually own, in apps that are fun to use."
- Eligibility: must use MagicBlock **Ephemeral Rollup or VRF**.
- Judging: **creativity, technical depth, how compellingly it shows what's possible on Solana.** Prizes: $500 / $250 / $150, plus $100 Wizardio's Choice.
- MagicBlock's v11 launch post (Dec 8) opens with "Solana did $53.8M in onchain TCG volume last week." Its "need ideas?" reply lists PvP trading games, gacha packs, and "stock-backed collectibles like ripStokx." Solana Gaming (reposted Dec 13): Solana has led all chains in weekly gacha spend for 40 straight weeks.
- Official idea list (Dec 11): arcade duels, draft night, chart rider, pack battles, vault heist. Lots of teams will build these.
- CoinGecko Long Tail closed Dec 15, so it isn't a second shot for a new build.
- Newest SDK feature: **Hydra cranks** (SDK 0.18.1, Dec 2). Legacy cranks are deprecated.

### What won before (47 winners in the directory; READMEs read)
| Winner | Format × finance twist | MagicBlock used |
|---|---|---|
| PNL Royale (v10 1st) | battle royale × perps; worst trader is cut each interval | Private ER, cranks, VRF storms, session keys, Pyth Lazer oracle on the ER, **live on mainnet with real USDC** |
| BlowUp (v10 2nd) | hot potato × stakes | ER at 10 Hz, VRF fuse, bots fill seats after 8 s |
| Mid-Rip (v10 3rd) | pack rip × Dutch auction on the sealed rest | Private ER sealed account with zero readers, VRF draw + commitment, SPL claim |
| ripStokx (v10 Wizardio) | packs × tokenized stock payouts | VRF, Magic Actions payout, session keys |
| Blackout / Nightfall (v9) | fog-of-war battle royale | Private ER per-player vision |

**The pattern:** a format people already know × one finance twist, said in one sentence, that **only works with hidden state or real-time onchain**. Under it is deep, verifiable engineering.

**How the winners presented it:**
- live URL with "Play instantly" (burner wallet + faucet, no popups)
- bots fill empty seats
- a "For judges: 60-second check" section
- a Verify button that recomputes the VRF against a commitment
- explorer links for every step
- MagicSVM integration tests
- measured latencies
- 60–90 s demo video
- mainnet deploy for the top one

### What's crowded (all 525 past submissions checked)
v10 had about 10 card-pack rippers, 6 claw machines and 8 trading arenas or candle battles. Hidden-info trading games (INSIDER, Mole Market, Hidden Hand) and sealed-bid card breaks (BREAKROOM) all shipped and didn't place.
**Zero** submissions use a steal, gift-swap or white-elephant mechanic.

---

## 2. Why YOINK scores on every criterion

| Criterion | YOINK |
|---|---|
| Theme fit | Players collect, trade (by stealing), compete and **own real SPL tokens** at the end |
| Matches MagicBlock's push | Packs/gacha + stock-backed collectibles, the exact categories they named, but with a mechanic no one has shipped |
| Creativity | Familiar party game; the gifts are live portfolios, so *when* you yoink matters |
| Technical depth | Private ER sealed boxes, VRF fill and turn order, **Hydra crank** shot clock, session keys, oracle on the ER, commit + SPL settlement |
| "Only on MagicBlock" | Sealed boxes can't be hidden on a public chain: anyone could read the account. In the TEE nobody can read them, the dev included |
| Timing | Submitted Dec 22. A Christmas gift swap is an easy story for MagicBlock's social team to repost |

---

## 3. Game rules (MVP)

1. **Room:** 4–8 seats, $2–5 USDC entry (devnet test USDC; mainnet as a stretch). Missing seats fill with labelled bots after 10 s.
2. **Boxes:** the pot minus a 5% fee buys one box per seat. VRF fills each box with a basket from a public prize table, for example:
   - most boxes $2–6
   - one "grail" box worth 3–4× the entry
   - "degen" boxes (100% BONK) next to "blue chip" boxes (SOL/xNVDA)

   Contents go into a sealed account with zero readers. Only `sha256(randomness, boxes, nonce)` is public.
3. **Turns:** VRF sets the turn order. On your turn, **Open** a sealed box (it becomes yours) or **Yoink** an opened gift. A yoinked player immediately takes a turn but can't yoink straight back. A gift **locks** after its 2nd yoink.
4. **Live value:** every opened gift shows its USD value, repriced each ER block from the oracle. A gift can grow or shrink while it sits in your lap.
5. **Shot clock:** 15 s per turn, run by a Hydra crank. If you run out of time, it opens a box for you.
6. **End:** after the last box opens, the room commits and undelegates. Each player's basket transfers to their wallet as SPL tokens. **Verify this game** recomputes every box from the VRF output against the commitment.

Stretch (only if MVP is done): **Peek**. Pay $0.25 to privately see one sealed box. The TEE grants read permission to your wallet only, at runtime.

---

## 4. Architecture

- **L1 (Solana):**
  - `Room` PDA with a USDC escrow that is never delegated
  - `create_room`, `join`, `delegate_room`, `settle`, `claim_basket`, `refund`
- **Private ER (TEE):**
  - `Room` + `Seats` delegated
  - `SealedBoxes` account with private permission and no members
  - `request_fill` → `callback_fill` (VRF; the signer is checked against the scoped VRF identity)
  - `open_box`, `yoink`, `tick` (Hydra crank, `require_hydra_crank`)
  - gift values read from the MagicBlock pricing oracle on the ER
- **Client:**
  - Next.js
  - burner wallet + faucet ("Play instantly")
  - session keys (one popup to join, then none)
  - bots, sounds, yoink animation, spectator view, a shareable result card ("I yoinked xNVDA from @sam")
- **Reuse:** Nightfall already has the PER + VRF + crank delegation flow. Use the MagicBlock templates *Sealed-Bid Auction*, *VRF Rewards* and *Oracle-Priced Purchase*.

Per your app rules: `/` is the landing page and `/app` is the lobby dashboard (rooms, live table, my gifts, verify, analytics).

---

## 5. Build plan (about 4.5 days)

| When | Ship |
|---|---|
| Dec 17–18 | Program: room, escrow, delegate to PER, VRF fill into sealed account + commitment. Mint mock SPL assets on devnet |
| Dec 19 | open/yoink/lock rules, Hydra crank shot clock, oracle pricing. MagicSVM tests: full game, no one can read the sealed boxes, settlement exact to the lamport |
| Dec 20 | Frontend: lobby, table, live tickers, yoink animation, bots, session keys, burner + faucet |
| Dec 21 | Settlement → SPL claim, Verify page, analytics, deploy devnet, README with "For judges: 60-second check", 90 s demo video |
| Dec 22 (before 15:30 IST) | Mainnet with $1–2 entries if stable, submit at build.magicblock.app, post an X thread tagging @magicblock |

**Cut order if behind:** mainnet → Peek → analytics → spectator view. Never cut: sealed boxes, VRF verify, live pricing, SPL ownership at the end.

## 6. Risks
- **Oracle coverage for equities on the ER.** PNL Royale used 24 Pyth Lazer feeds; check whether NVDA/TSLA are among them. If not, launch crypto-only (SOL/BONK/JUP/WIF). ripStokx used a keeper and had to disclose it as a trust assumption.
- **Hydra crank is new.** If it breaks, fall back to a client-triggered `tick` that anyone can call once the deadline passes. Note it in the README.
- **Name check:** "YOINK" isn't used by any of the 525 past submissions. Check the domain and X handle before posting.

## Sources
- Luma: luma.com/9psgd8hp
- build.magicblock.app (eligibility, criteria, `/api/events`, builder directory with all 525 submissions)
- @magicblock posts Dec 2 (v10 winners), Dec 8 (v11 brief), Dec 11 (5 ideas), Dec 14 (kickoff)
- Winner READMEs: ArgyPorgy/pnl-royale, luxw-tf/BlowUp-MagicBlock, kinnuworks/midrip, ifeelsam/stockx, Anshv784/blackout, Noirwire/orderbook-noirwire, codeswithroh/nightfall
- docs.magicblock.gg (llms.txt, changelog)
