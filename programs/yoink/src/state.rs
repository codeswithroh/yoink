use anchor_lang::prelude::*;

pub const MAX_SEATS: usize = 8;
pub const MIN_SEATS: u8 = 2;
pub const NAME_LEN: usize = 12;
pub const NONE: u8 = 255;

/// Seconds the lobby stays open after the first player sits down.
pub const LOBBY_SECS: i64 = 20;
/// Seconds each turn lasts before the room opens a box for you.
pub const TURN_SECS: i64 = 15;
/// Extra seconds on the first turn so everyone can watch the deal.
pub const FIRST_TURN_BONUS_SECS: i64 = 4;
/// A gift locks after this many yoinks.
pub const LOCK_AFTER: u8 = 2;
/// Last Call: once every box is open, each seat in turn order gets one swap-or-keep.
pub const LAST_SECS: i64 = 12;
/// If the VRF oracle has not answered after this long, anyone may start from TEE entropy.
pub const VRF_FALLBACK_SECS: i64 = 8;
/// After a game ends, the room resets for the next one once this long has passed and it was settled.
pub const RESULTS_SECS: i64 = 12;
/// Prize value each seat brings to the table, in micro-USD ($5.00).
pub const SEAT_USD_MICRO: u64 = 5_000_000;

pub const STATUS_LOBBY: u8 = 0;
pub const STATUS_DRAWING: u8 = 1;
pub const STATUS_LIVE: u8 = 2;
pub const STATUS_ENDED: u8 = 3;

pub const EV_NONE: u8 = 0;
pub const EV_JOIN: u8 = 1;
pub const EV_DEAL: u8 = 2;
pub const EV_OPEN: u8 = 3;
pub const EV_PICK: u8 = 7;
pub const EV_LAST: u8 = 8;
pub const EV_SWAP: u8 = 9;
pub const EV_KEEP: u8 = 10;
pub const EV_YOINK: u8 = 4;
pub const EV_TIMEOUT_OPEN: u8 = 5;
pub const EV_END: u8 = 6;

pub const RNG_VRF: u8 = 0;
pub const RNG_TEE: u8 = 1;

/// The public table. Everyone can read it, on the rollup and (after a commit) on Solana.
#[account]
#[derive(InitSpace)]
pub struct Room {
    pub id: u8,
    pub bump: u8,
    pub status: u8,
    /// Increments every game; claims are keyed by it.
    pub nonce: u32,
    pub seat_count: u8,
    pub seats: [Pubkey; MAX_SEATS],
    pub names: [[u8; NAME_LEN]; MAX_SEATS],
    pub avatars: [u8; MAX_SEATS],
    /// Bit i set = seat i is a labelled bot.
    pub bots: u8,
    pub lobby_deadline: i64,

    // ---- the deal ----
    pub draw_requested_ts: i64,
    pub rng_source: u8,
    /// sha256(randomness, assets, usd, nonce, room id), posted before the first box opens.
    pub commitment: [u8; 32],
    /// Published only when the game ends, so anyone can re-derive every box.
    pub randomness: [u8; 32],
    pub order: [u8; MAX_SEATS],

    // ---- turns ----
    /// Seat whose turn it is.
    pub actor: u8,
    /// Index into `order` of the next player who has not had a fresh turn yet.
    pub next_ptr: u8,
    pub turn_deadline: i64,
    /// The gift the current actor may not take (the one just yoinked from them).
    pub forbidden: u8,
    /// Box the actor has picked but which is not unwrapped yet (NONE if none). Unwrapping must
    /// happen in a later slot than the pick, so simulating "pick + unwrap" can't peek inside.
    pub pending_box: u8,
    pub pick_slot: u64,
    pub opened_count: u8,
    pub started_ts: i64,
    pub ended_ts: i64,

    // ---- gifts, indexed by box ----
    /// Seat holding box i's gift, NONE while sealed.
    pub owner: [u8; MAX_SEATS],
    pub asset: [u8; MAX_SEATS],
    /// Token amount (8 decimals), fixed by the oracle price at the moment the box opened.
    pub units: [u64; MAX_SEATS],
    /// USD value at open, micro-USD.
    pub open_usd: [u64; MAX_SEATS],
    pub steals: [u8; MAX_SEATS],

    // ---- results ----
    /// Each seat's gift value at the final bell, micro-USD.
    pub final_usd: [u64; MAX_SEATS],
    pub winner: u8,
    pub settled: bool,

    // ---- last event, for client animation ----
    pub ev_seq: u32,
    pub ev_kind: u8,
    pub ev_actor: u8,
    pub ev_box: u8,
    pub ev_victim: u8,

    /// Last good oracle price per asset (raw), used if a feed is briefly unavailable.
    pub last_price: [u64; 8],

    pub total_yoinks: u16,
    pub games_played: u32,
    /// Hydra crank that ticks the shot clock.
    pub crank: Pubkey,
}

/// The sealed side of the table: what is inside every box. Lives on the Private Ephemeral
/// Rollup behind a permission with zero members, so no wallet (the developer's included) can read it.
#[account]
#[derive(InitSpace)]
pub struct Boxes {
    pub id: u8,
    pub bump: u8,
    pub nonce: u32,
    pub randomness: [u8; 32],
    pub asset: [u8; MAX_SEATS],
    pub usd: [u64; MAX_SEATS],
    pub filled: bool,
}

/// One per (room, game, seat): stops a gift being minted twice.
#[account]
#[derive(InitSpace)]
pub struct ClaimRecord {
    pub room: u8,
    pub nonce: u32,
    pub seat: u8,
    pub wallet: Pubkey,
    pub asset: u8,
    pub units: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum AccountType {
    Room { id: u8 },
    Boxes { id: u8 },
}

impl Room {
    pub fn seat_of(&self, who: &Pubkey) -> Option<u8> {
        self.seats[..self.seat_count as usize].iter().position(|p| p == who).map(|i| i as u8)
    }

    pub fn is_sealed(&self, b: usize) -> bool {
        b < self.seat_count as usize && self.owner[b] == NONE
    }

    /// Box held by `seat`, if any.
    pub fn gift_of(&self, seat: u8) -> Option<usize> {
        (0..self.seat_count as usize).find(|&b| self.owner[b] == seat)
    }
}
