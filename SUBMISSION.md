# Submission copy

Submit at build.magicblock.app/?stage=blitz#submit before Tue Dec 22, 10:00 UTC.

**Name:** YOINK

**One line:** A gift swap where every gift is a live crypto price: open a sealed box or steal someone's gift, and keep the tokens you end up with.

**Live:** https://yoink-eta.vercel.app

**Repo:** https://github.com/codeswithroh/yoink

**Video:** https://www.youtube.com/watch?v=Wev_tdFC41I

**Description (short):**
White-elephant gift swap, on Solana. Up to 8 players sit at a 3D table of sealed boxes. On your turn you open a box or yoink an opened gift from someone else, and the person you robbed goes next. Every gift is a token amount (SOL, BONK, WIF, PENGU…) priced from MagicBlock's oracle every slot, so a $4 BONK can pass a $6 SOL before the last box opens. Once every box is open comes Last Call: each player gets one final swap, then the bell rings at live prices and everyone mints the gift they hold as SPL tokens. A Daily Deal gives everyone the same seeded table each day, with scores on a public board stored as Solana memos.

The boxes live on MagicBlock's Private Ephemeral Rollup behind a permission with zero members, so no wallet can read them, ours included. MagicBlock VRF fills the boxes and sets the turn order, and a hash of every box is public before the first one opens. A Hydra crank runs the 15-second shot clock and rings the bell. At the end the browser re-derives every box from the VRF output and checks it against the commitment. Then the game commits back to Solana and a sponsor wallet pays the claim rent, so players never need SOL.

**MagicBlock features used:** Private Ephemeral Rollup (TEE + permission program), VRF, Hydra cranks, oracle price feeds on the rollup, commit + undelegate.

**For judges:** press "Play now, no wallet". A bot joins after 20 s if you're alone. Full 60-second check in the README.
