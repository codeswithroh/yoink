#![allow(unexpected_cfgs, deprecated)]
//! YOINK: a gift swap where every gift is a live market.
//!
//! The table (`Room`) is public. What is inside every box (`Boxes`) lives on MagicBlock's Private
//! Ephemeral Rollup behind a permission with zero members: no wallet can read it, the developer's
//! included. MagicBlock VRF fills the boxes and sets the turn order, a commitment to the contents is
//! posted before the first box opens, and the randomness is published at the final bell so anyone
//! can re-derive every box. Gifts are priced live from MagicBlock's oracle on the rollup. A Hydra
//! crank runs the shot clock. Results commit to Solana, where each player mints their gift.
use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};
use ephemeral_rollups_sdk::access_control::instructions::CreateEphemeralPermissionCpi;
use ephemeral_rollups_sdk::access_control::structs::{EphemeralMembersArgs, EphemeralPermission};
use ephemeral_rollups_sdk::anchor::{commit, delegate, ephemeral, vrf};
use ephemeral_rollups_sdk::consts::{EPHEMERAL_VAULT_ID, MAGIC_PROGRAM_ID, PERMISSION_PROGRAM_ID};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::crank::hydra::{ephemeral as hydra_cpi, find_ephemeral_crank_pda, CreateArgs};
use ephemeral_rollups_sdk::ephem::MagicIntentBundleBuilder;
use ephemeral_rollups_sdk::ephemeral_accounts::rent as ephemeral_rent;
use ephemeral_rollups_sdk::vrf::{
    self as mbvrf,
    consts::program_identity_pubkey,
    instructions::{create_request_randomness_ix_const, RequestRandomnessParams},
    types::SerializableAccountMeta,
};
use hydra_api::instruction::{SchedMeta, ScheduledIx};
use hydra_api::state::{crank_account_size, region_len_for};

pub mod logic;
pub mod oracle;
pub mod state;

use logic::RuleError;
use oracle::{NUM_ASSETS, ASSETS};
use state::*;

declare_id!("HpvQcQ2B9SFKpTLng9K6fJZAp4rvazdv1rnHLJBaNnsn");

pub const ROOM_SEED: &[u8] = b"room";
pub const BOXES_SEED: &[u8] = b"boxes";
pub const MINT_SEED: &[u8] = b"mint";
pub const MINT_AUTH_SEED: &[u8] = b"mint-auth";
pub const CLAIM_SEED: &[u8] = b"claim";
pub const DELEGATION_PROGRAM: Pubkey = pubkey!("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
pub const MAX_ROOMS: u8 = 16;
/// Lamports each room keeps for the Hydra crank's ephemeral rent (generous; unused rent stays put).
pub const CRANK_FUND: u64 = 20_000_000;

const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);
/// Scoped VRF identity, computed at compile time (pattern from Mid-Rip, Blitz v10).
pub const VRF_CALLBACK_IDENTITY: Pubkey =
    Pubkey::new_from_array(ephemeral_rollups_sdk::vrf::consts::scoped_vrf_identity_const(&crate::ID).0);

#[ephemeral]
#[program]
pub mod yoink {
    use super::*;

    // ───────────────────────── Solana: setup ─────────────────────────

    /// Create a reusable room and its sealed box account, pre-funded for their permissions and crank.
    pub fn init_room(ctx: Context<InitRoom>, id: u8) -> Result<()> {
        require!(id < MAX_ROOMS, YoinkError::BadAccount);
        let sys = ctx.accounts.system_program.key();
        let payer = &ctx.accounts.payer;
        fund(sys, payer, &ctx.accounts.room.to_account_info(), ephemeral_rent(EphemeralPermission::size_of(0) as u32) + CRANK_FUND)?;
        fund(sys, payer, &ctx.accounts.boxes.to_account_info(), ephemeral_rent(EphemeralPermission::size_of(0) as u32))?;

        let room = &mut ctx.accounts.room;
        room.id = id;
        room.bump = ctx.bumps.room;
        logic::reset(room);
        room.nonce = 0;
        let boxes = &mut ctx.accounts.boxes;
        boxes.id = id;
        boxes.bump = ctx.bumps.boxes;
        Ok(())
    }

    /// One SPL mint per asset (8 decimals), minted only by this program.
    pub fn init_mint(_ctx: Context<InitMint>, asset: u8) -> Result<()> {
        require!((asset as usize) < NUM_ASSETS, YoinkError::BadAccount);
        Ok(())
    }

    /// Hand the room or its boxes to the TEE validator.
    pub fn delegate_pda(ctx: Context<DelegatePda>, account_type: AccountType) -> Result<()> {
        let seeds = seeds_for(&account_type);
        let refs: Vec<&[u8]> = seeds.iter().map(|s| s.as_slice()).collect();
        ctx.accounts.delegate_pda(
            &ctx.accounts.payer,
            &refs,
            DelegateConfig { validator: ctx.accounts.validator.as_ref().map(|v| v.key()), ..Default::default() },
        )?;
        Ok(())
    }

    /// Mint a finished game's gift to the seat's wallet, from the room as committed to Solana.
    /// Anyone can pay for it; the tokens always go to the wallet that played the seat.
    pub fn claim(ctx: Context<Claim>, id: u8, nonce: u32, seat: u8, asset: u8) -> Result<()> {
        let info = &ctx.accounts.room;
        require!(info.owner == &crate::ID || info.owner == &DELEGATION_PROGRAM, YoinkError::BadAccount);
        let data = info.try_borrow_data()?;
        let room = Room::try_deserialize(&mut &data[..])?;
        drop(data);
        require!(room.id == id && room.nonce == nonce, YoinkError::WrongGame);
        require!(room.status == STATUS_ENDED && room.settled, YoinkError::NotSettled);
        require!(seat < room.seat_count, YoinkError::BadAccount);
        require_keys_eq!(room.seats[seat as usize], ctx.accounts.wallet.key(), YoinkError::BadAccount);
        let b = room.gift_of(seat).ok_or(error!(YoinkError::NoGift))?;
        require!(room.asset[b] == asset, YoinkError::BadAccount);
        let units = room.units[b];

        let rec = &mut ctx.accounts.claim_record;
        rec.room = id;
        rec.nonce = nonce;
        rec.seat = seat;
        rec.wallet = ctx.accounts.wallet.key();
        rec.asset = asset;
        rec.units = units;

        let bump = ctx.bumps.mint_auth;
        anchor_spl::token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                anchor_spl::token::MintTo {
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.token_account.to_account_info(),
                    authority: ctx.accounts.mint_auth.to_account_info(),
                },
                &[&[MINT_AUTH_SEED, &[bump]]],
            ),
            units,
        )?;
        msg!("claim room={} game={} seat={} {} units of {}", id, nonce, seat, units, ASSETS[asset as usize].symbol);
        Ok(())
    }

    // ───────────────────────── rollup: privacy + crank ─────────────────────────

    /// Room: public. Boxes: private with no members. Idempotent.
    pub fn init_permission(ctx: Context<InitPermission>, account_type: AccountType) -> Result<()> {
        let existing = &ctx.accounts.permission;
        if *existing.owner == PERMISSION_PROGRAM_ID || !existing.data_is_empty() {
            return Ok(());
        }
        let mut seeds = seeds_for(&account_type);
        let refs: Vec<&[u8]> = seeds.iter().map(|s| s.as_slice()).collect();
        let (pda, bump) = Pubkey::find_program_address(&refs, &crate::ID);
        require_keys_eq!(pda, ctx.accounts.permissioned_account.key(), YoinkError::BadAccount);
        seeds.push(vec![bump]);
        let refs: Vec<&[u8]> = seeds.iter().map(|s| s.as_slice()).collect();
        let is_private = matches!(account_type, AccountType::Boxes { .. });
        CreateEphemeralPermissionCpi {
            payer: ctx.accounts.permissioned_account.to_account_info(),
            permissioned_account: ctx.accounts.permissioned_account.to_account_info(),
            permission: ctx.accounts.permission.to_account_info(),
            vault: ctx.accounts.ephemeral_vault.to_account_info(),
            magic_program: ctx.accounts.magic_program.to_account_info(),
            permission_program: ctx.accounts.permission_program.to_account_info(),
            args: EphemeralMembersArgs { is_private, members: vec![] },
        }
        .invoke_signed(&[refs.as_slice()])?;
        Ok(())
    }

    /// Create the Hydra crank that calls `tick` on a slot schedule, sponsored by the room itself.
    pub fn arm_crank<'info>(ctx: Context<'info, ArmCrank<'info>>, seed: [u8; 32], interval_slots: u64, iterations: u64) -> Result<()> {
        let room_key = ctx.accounts.room.key();
        let (expected, _) = find_ephemeral_crank_pda(&room_key.to_bytes(), &seed);
        require_keys_eq!(ctx.accounts.crank.key(), Pubkey::new_from_array(expected.to_bytes()), YoinkError::BadAccount);
        let (metas, data) = scheduled_tick(&room_key, &ctx.accounts.boxes.key());
        let id = ctx.accounts.room.id;
        let bump = ctx.accounts.room.bump;
        hydra_cpi::create(
            &ctx.accounts.room.to_account_info(),
            &ctx.accounts.crank.to_account_info(),
            &ctx.accounts.vault.to_account_info(),
            &ctx.accounts.magic_program.to_account_info(),
            &CreateArgs {
                seed,
                authority: ctx.accounts.payer.key().to_bytes(),
                start_slot: Clock::get()?.slot + interval_slots,
                interval_slots,
                remaining: iterations,
                priority_tip: 0,
                cu_limit: 0,
                scheduled: &[ScheduledIx { program_id: crate::ID.to_bytes(), metas: &metas, data: &data }],
            },
            &[&[ROOM_SEED, &[id], &[bump]]],
        )?;
        ctx.accounts.room.crank = ctx.accounts.crank.key();
        Ok(())
    }

    // ───────────────────────── rollup: lobby ─────────────────────────

    /// Sit down. Free and popup-free: it's a rollup transaction signed by the browser wallet.
    pub fn join(ctx: Context<Join>, name: [u8; NAME_LEN], avatar: u8, bot: bool) -> Result<()> {
        let room = &mut ctx.accounts.room;
        let now = Clock::get()?.unix_timestamp;
        if room.status == STATUS_ENDED && room.settled && now >= room.ended_ts + RESULTS_SECS {
            logic::reset(room);
        }
        require!(room.status == STATUS_LOBBY, YoinkError::NotInLobby);
        let who = ctx.accounts.player.key();
        require!(room.seat_of(&who).is_none(), YoinkError::AlreadySeated);
        require!((room.seat_count as usize) < MAX_SEATS, YoinkError::RoomFull);
        let s = room.seat_count as usize;
        room.seats[s] = who;
        room.names[s] = name;
        room.avatars[s] = avatar;
        if bot {
            room.bots |= 1 << s;
        }
        room.seat_count += 1;
        if s == 0 {
            room.lobby_deadline = now + LOBBY_SECS;
        }
        room.ev_seq = room.ev_seq.wrapping_add(1);
        room.ev_kind = EV_JOIN;
        room.ev_actor = s as u8;
        Ok(())
    }

    /// Leave a lobby before the deal.
    pub fn leave(ctx: Context<Join>) -> Result<()> {
        let room = &mut ctx.accounts.room;
        require!(room.status == STATUS_LOBBY, YoinkError::NotInLobby);
        let s = room.seat_of(&ctx.accounts.player.key()).ok_or(error!(YoinkError::NotSeated))? as usize;
        let n = room.seat_count as usize;
        for i in s..n - 1 {
            room.seats[i] = room.seats[i + 1];
            room.names[i] = room.names[i + 1];
            room.avatars[i] = room.avatars[i + 1];
        }
        let low = room.bots & ((1u8 << s) - 1);
        let high = (room.bots >> (s + 1)) << s;
        room.bots = low | high;
        room.seats[n - 1] = Pubkey::default();
        room.names[n - 1] = [0; NAME_LEN];
        room.seat_count -= 1;
        room.ev_seq = room.ev_seq.wrapping_add(1);
        room.ev_kind = EV_JOIN;
        Ok(())
    }

    /// Deal: ask MagicBlock VRF for randomness. Any seated player can call it once the lobby
    /// timer has run out (or the table is full). Remaining accounts: price feeds (optional).
    pub fn start<'info>(ctx: Context<'info, Start<'info>>, client_seed: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let room = &mut ctx.accounts.room;
        require!(room.status == STATUS_LOBBY, YoinkError::NotInLobby);
        require!(room.seat_of(&ctx.accounts.payer.key()).is_some(), YoinkError::NotSeated);
        require!(room.seat_count >= MIN_SEATS, YoinkError::NotEnoughPlayers);
        require!(room.seat_count as usize == MAX_SEATS || now >= room.lobby_deadline, YoinkError::LobbyOpen);
        let prices = read_prices(ctx.remaining_accounts, now);
        logic::remember_prices(room, &prices);
        room.status = STATUS_DRAWING;
        room.draw_requested_ts = now;

        let params = RequestRandomnessParams {
            payer: ctx.accounts.payer.key(),
            oracle_queue: ctx.accounts.oracle_queue.key(),
            callback_program_id: crate::ID,
            callback_discriminator: instruction::CallbackDeal::DISCRIMINATOR.to_vec(),
            caller_seed: [client_seed; 32],
            accounts_metas: Some(vec![
                SerializableAccountMeta { pubkey: room.key(), is_signer: false, is_writable: true },
                SerializableAccountMeta { pubkey: ctx.accounts.boxes.key(), is_signer: false, is_writable: true },
            ]),
            ..Default::default()
        };
        let ix = create_request_randomness_ix_const(params, PROGRAM_IDENTITY);
        room.exit(&crate::ID)?;
        ctx.accounts.invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;
        Ok(())
    }

    /// VRF callback: fill the sealed boxes and post only a commitment.
    pub fn callback_deal(ctx: Context<CallbackDeal>, randomness: [u8; 32]) -> Result<()> {
        if ctx.accounts.room.status != STATUS_DRAWING {
            return Ok(()); // late or duplicate delivery
        }
        let now = Clock::get()?.unix_timestamp;
        fill(&mut ctx.accounts.room, &mut ctx.accounts.boxes, randomness, RNG_VRF, now);
        Ok(())
    }

    // ───────────────────────── rollup: play ─────────────────────────

    /// Choose a sealed box. The choice is final; `unwrap` reveals it in a later slot.
    pub fn pick(ctx: Context<Act>, b: u8) -> Result<()> {
        let slot = Clock::get()?.slot;
        let room = &mut ctx.accounts.room;
        let seat = room.seat_of(&ctx.accounts.player.key()).ok_or(error!(YoinkError::NotSeated))?;
        logic::pick(room, seat, b as usize, slot).map_err(rule_err)?;
        Ok(())
    }

    /// Open the picked box at the live oracle price. Permissionless. Remaining accounts: price feeds.
    pub fn unwrap<'info>(ctx: Context<'info, Play<'info>>) -> Result<()> {
        let clock = Clock::get()?;
        let room = &mut ctx.accounts.room;
        require!(room.pending_box != NONE, YoinkError::NothingPicked);
        require!(clock.slot > room.pick_slot, YoinkError::TooSoon);
        let prices = read_prices(ctx.remaining_accounts, clock.unix_timestamp);
        open_pending(room, &ctx.accounts.boxes, &prices, clock.unix_timestamp, EV_OPEN)
    }

    /// Take an opened gift from another player.
    pub fn yoink(ctx: Context<Act>, b: u8) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let room = &mut ctx.accounts.room;
        let seat = room.seat_of(&ctx.accounts.player.key()).ok_or(error!(YoinkError::NotSeated))?;
        logic::yoink(room, seat, b as usize, now).map_err(rule_err)?;
        Ok(())
    }

    /// Last Call: keep your gift and pass to the next player.
    pub fn keep(ctx: Context<Act>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let room = &mut ctx.accounts.room;
        let seat = room.seat_of(&ctx.accounts.player.key()).ok_or(error!(YoinkError::NotSeated))?;
        logic::keep(room, seat, now).map_err(rule_err)?;
        Ok(())
    }

    /// The shot clock. Permissionless and idempotent; the Hydra crank calls it on a slot schedule
    /// and clients call it too, so a game never stalls:
    /// - a pick waiting since an earlier slot is unwrapped,
    /// - a turn past its deadline opens the first sealed box for the player who's up (in Last Call, keeps),
    /// - a finished Last Call rings the bell at live prices,
    /// - a deal the VRF oracle never answered starts from TEE entropy after 8 s.
    /// Remaining accounts: price feeds.
    pub fn tick<'info>(ctx: Context<'info, Play<'info>>) -> Result<()> {
        let clock = Clock::get()?;
        let now = clock.unix_timestamp;
        let room = &mut ctx.accounts.room;
        if room.status == STATUS_DRAWING && now >= room.draw_requested_ts + VRF_FALLBACK_SECS {
            let r = tee_entropy(room, &clock);
            fill(room, &mut ctx.accounts.boxes, r, RNG_TEE, now);
            return Ok(());
        }
        if room.status != STATUS_LIVE {
            return Ok(());
        }
        let prices = read_prices(ctx.remaining_accounts, now);
        if room.pending_box != NONE {
            if clock.slot > room.pick_slot {
                return open_pending(room, &ctx.accounts.boxes, &prices, now, EV_OPEN);
            }
            return Ok(());
        }
        if logic::bell_due(room) {
            require!(ctx.accounts.boxes.filled && ctx.accounts.boxes.nonce == room.nonce, YoinkError::BadAccount);
            logic::remember_prices(room, &prices);
            logic::finish(room, &prices, now);
            // Final bell: publish the randomness so anyone can re-derive every box.
            room.randomness = ctx.accounts.boxes.randomness;
            return Ok(());
        }
        if logic::timeout_due(room, now) {
            if logic::in_last_call(room) {
                let actor = room.actor;
                return logic::keep(room, actor, now).map_err(rule_err);
            }
            if let Some(b) = logic::first_sealed(room) {
                room.pending_box = b as u8;
                return open_pending(room, &ctx.accounts.boxes, &prices, now, EV_TIMEOUT_OPEN);
            }
        }
        Ok(())
    }

    /// Commit the finished game to Solana so every player can mint their gift there.
    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        require!(ctx.accounts.room.status == STATUS_ENDED, YoinkError::NotEnded);
        ctx.accounts.room.settled = true;
        ctx.accounts.room.exit(&crate::ID)?;
        MagicIntentBundleBuilder::new(
            ctx.accounts.payer.to_account_info(),
            ctx.accounts.magic_context.to_account_info(),
            ctx.accounts.magic_program.to_account_info(),
        )
        .commit(&[ctx.accounts.room.to_account_info()])
        .build_and_invoke()?;
        Ok(())
    }
}

// ───────────────────────── helpers ─────────────────────────

fn fund<'info>(sys: Pubkey, from: &Signer<'info>, to: &AccountInfo<'info>, lamports: u64) -> Result<()> {
    transfer(CpiContext::new(sys, Transfer { from: from.to_account_info(), to: to.clone() }), lamports)
}

fn seeds_for(t: &AccountType) -> Vec<Vec<u8>> {
    match t {
        AccountType::Room { id } => vec![ROOM_SEED.to_vec(), vec![*id]],
        AccountType::Boxes { id } => vec![BOXES_SEED.to_vec(), vec![*id]],
    }
}

/// Read every feed passed in; a missing or stale feed reads as 0 and the room's last price is used.
fn read_prices(feeds: &[AccountInfo], now: i64) -> [u64; NUM_ASSETS] {
    let mut out = [0u64; NUM_ASSETS];
    for (i, p) in out.iter_mut().enumerate() {
        *p = oracle::price_from(feeds, i, now).unwrap_or(0);
    }
    out
}

fn fill(room: &mut Room, boxes: &mut Boxes, randomness: [u8; 32], source: u8, now: i64) {
    let n = room.seat_count as usize;
    let d = logic::deal(&randomness, n);
    boxes.nonce = room.nonce;
    boxes.randomness = randomness;
    boxes.asset = d.asset;
    boxes.usd = d.usd;
    boxes.filled = true;
    room.commitment = logic::commitment(&randomness, &d.asset, &d.usd, room.nonce, room.id);
    room.rng_source = source;
    logic::begin(room, &randomness, now);
}

fn open_pending(room: &mut Room, boxes: &Boxes, prices: &[u64; NUM_ASSETS], now: i64, kind: u8) -> Result<()> {
    require!(boxes.filled && boxes.nonce == room.nonce, YoinkError::BadAccount);
    let b = room.pending_box as usize;
    let actor = room.actor;
    logic::remember_prices(room, prices);
    logic::open(room, actor, b, boxes.asset[b], boxes.usd[b], prices, now, kind).map_err(rule_err)?;
    if room.status == STATUS_ENDED {
        // Final bell: publish the randomness so anyone can re-derive every box.
        room.randomness = boxes.randomness;
    }
    Ok(())
}

/// Entropy mixed inside the TEE, used only if the VRF oracle never answers. Marked RNG_TEE.
fn tee_entropy(room: &Room, clock: &Clock) -> [u8; 32] {
    let mut seats = [0u8; 32];
    for s in &room.seats[..room.seat_count as usize] {
        for (i, b) in s.to_bytes().iter().enumerate() {
            seats[i] ^= b;
        }
    }
    logic::hash(&[&clock.slot.to_le_bytes(), &clock.unix_timestamp.to_le_bytes(), &seats, &room.nonce.to_le_bytes(), b"tee-fallback"])
}

fn scheduled_tick(room: &Pubkey, boxes: &Pubkey) -> (Vec<SchedMeta>, Vec<u8>) {
    let mut metas = vec![SchedMeta::writable(room.to_bytes()), SchedMeta::writable(boxes.to_bytes())];
    for a in ASSETS.iter() {
        metas.push(SchedMeta::readonly(a.feed.to_bytes()));
    }
    (metas, anchor_lang::InstructionData::data(&instruction::Tick {}))
}

/// Ephemeral rent a crank with our scheduled tick needs (for funding checks off-chain).
pub fn crank_rent(room: &Pubkey, boxes: &Pubkey) -> u64 {
    let (metas, data) = scheduled_tick(room, boxes);
    ephemeral_rent(crank_account_size(region_len_for(metas.len(), data.len())) as u32)
}

fn rule_err(e: RuleError) -> Error {
    match e {
        RuleError::NotYourTurn => error!(YoinkError::NotYourTurn),
        RuleError::NotLive => error!(YoinkError::NotLive),
        RuleError::BoxNotSealed => error!(YoinkError::BoxNotSealed),
        RuleError::NotOpened => error!(YoinkError::NotOpened),
        RuleError::OwnGift => error!(YoinkError::OwnGift),
        RuleError::Locked => error!(YoinkError::Locked),
        RuleError::NoYoinkBack => error!(YoinkError::NoYoinkBack),
        RuleError::BadBox => error!(YoinkError::BadBox),
        RuleError::NotDue => error!(YoinkError::NotDue),
        RuleError::NoPrice => error!(YoinkError::OracleInvalid),
        RuleError::Pending => error!(YoinkError::Pending),
        RuleError::TooSoon => error!(YoinkError::TooSoon),
    }
}

// ───────────────────────── contexts ─────────────────────────

#[derive(Accounts)]
#[instruction(id: u8)]
pub struct InitRoom<'info> {
    #[account(init, payer = payer, space = 8 + Room::INIT_SPACE, seeds = [ROOM_SEED, &[id]], bump)]
    pub room: Account<'info, Room>,
    #[account(init, payer = payer, space = 8 + Boxes::INIT_SPACE, seeds = [BOXES_SEED, &[id]], bump)]
    pub boxes: Account<'info, Boxes>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(asset: u8)]
pub struct InitMint<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: PDA that signs mint_to; holds no data.
    #[account(seeds = [MINT_AUTH_SEED], bump)]
    pub mint_auth: UncheckedAccount<'info>,
    #[account(init, payer = payer, seeds = [MINT_SEED, &[asset]], bump, mint::decimals = 8, mint::authority = mint_auth)]
    pub mint: Account<'info, anchor_spl::token::Mint>,
    pub token_program: Program<'info, anchor_spl::token::Token>,
    pub system_program: Program<'info, System>,
}

#[delegate]
#[derive(Accounts)]
pub struct DelegatePda<'info> {
    /// CHECK: room or boxes PDA; seeds re-derived from `account_type`
    #[account(mut, del)]
    pub pda: UncheckedAccount<'info>,
    pub payer: Signer<'info>,
    /// CHECK: the TEE validator
    pub validator: Option<UncheckedAccount<'info>>,
}

#[derive(Accounts)]
#[instruction(id: u8, nonce: u32, seat: u8, asset: u8)]
pub struct Claim<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: the room as last committed to Solana (owned by this program, or by the delegation
    /// program while delegated); deserialized and checked in the handler.
    #[account(seeds = [ROOM_SEED, &[id]], bump)]
    pub room: UncheckedAccount<'info>,
    /// CHECK: must equal the seat's wallet in the committed room.
    pub wallet: UncheckedAccount<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + ClaimRecord::INIT_SPACE,
        seeds = [CLAIM_SEED, &[id], &nonce.to_le_bytes(), &[seat]],
        bump
    )]
    pub claim_record: Account<'info, ClaimRecord>,
    /// CHECK: PDA that signs mint_to.
    #[account(seeds = [MINT_AUTH_SEED], bump)]
    pub mint_auth: UncheckedAccount<'info>,
    #[account(mut, seeds = [MINT_SEED, &[asset]], bump)]
    pub mint: Account<'info, anchor_spl::token::Mint>,
    #[account(init_if_needed, payer = payer, associated_token::mint = mint, associated_token::authority = wallet)]
    pub token_account: Account<'info, anchor_spl::token::TokenAccount>,
    pub token_program: Program<'info, anchor_spl::token::Token>,
    pub associated_token_program: Program<'info, anchor_spl::associated_token::AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct InitPermission<'info> {
    /// CHECK: verified against `account_type` seeds; pays for and signs its own permission
    #[account(mut)]
    pub permissioned_account: UncheckedAccount<'info>,
    /// CHECK: verified by the permission program
    #[account(mut)]
    pub permission: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: permission program
    #[account(address = PERMISSION_PROGRAM_ID)]
    pub permission_program: UncheckedAccount<'info>,
    /// CHECK: ephemeral vault
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub ephemeral_vault: UncheckedAccount<'info>,
    /// CHECK: magic program
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ArmCrank<'info> {
    pub payer: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(seeds = [BOXES_SEED, &[room.id]], bump = boxes.bump)]
    pub boxes: Account<'info, Boxes>,
    /// CHECK: Hydra crank PDA [b"crank", room, seed], checked in the handler.
    #[account(mut)]
    pub crank: UncheckedAccount<'info>,
    /// CHECK: ephemeral rent vault
    #[account(mut, address = EPHEMERAL_VAULT_ID)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: magic program
    #[account(address = MAGIC_PROGRAM_ID)]
    pub magic_program: UncheckedAccount<'info>,
    /// CHECK: Hydra ephemeral program, invoked via CPI
    #[account(address = Pubkey::new_from_array(hydra_api::ephemeral::ID.to_bytes()))]
    pub hydra_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Join<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
}

#[vrf]
#[derive(Accounts)]
pub struct Start<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(seeds = [BOXES_SEED, &[room.id]], bump = boxes.bump)]
    pub boxes: Account<'info, Boxes>,
    /// CHECK: the VRF oracle queue
    #[account(
        mut,
        constraint = oracle_queue.key() == mbvrf::consts::DEFAULT_EPHEMERAL_QUEUE
            || oracle_queue.key() == mbvrf::consts::DEFAULT_QUEUE
            || oracle_queue.key() == mbvrf::consts::DEFAULT_EPHEMERAL_TEST_QUEUE
            || oracle_queue.key() == mbvrf::consts::DEFAULT_TEST_QUEUE
            @ YoinkError::BadAccount
    )]
    pub oracle_queue: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct CallbackDeal<'info> {
    /// Only MagicBlock's VRF program can sign as this identity, so spoofed randomness is rejected.
    #[account(address = VRF_CALLBACK_IDENTITY)]
    pub vrf_program_identity: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(mut, seeds = [BOXES_SEED, &[room.id]], bump = boxes.bump)]
    pub boxes: Account<'info, Boxes>,
}

#[derive(Accounts)]
pub struct Act<'info> {
    pub player: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
}

#[derive(Accounts)]
pub struct Play<'info> {
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
    #[account(mut, seeds = [BOXES_SEED, &[room.id]], bump = boxes.bump)]
    pub boxes: Account<'info, Boxes>,
}

#[commit]
#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [ROOM_SEED, &[room.id]], bump = room.bump)]
    pub room: Account<'info, Room>,
}

#[error_code]
pub enum YoinkError {
    #[msg("Unexpected account")]
    BadAccount,
    #[msg("Oracle account is not the pinned feed")]
    OracleWrongAccount,
    #[msg("Oracle price is not usable")]
    OracleInvalid,
    #[msg("Oracle price is stale")]
    OracleStale,
    #[msg("The room is not taking players right now")]
    NotInLobby,
    #[msg("Already seated in this room")]
    AlreadySeated,
    #[msg("The room is full")]
    RoomFull,
    #[msg("You are not seated in this room")]
    NotSeated,
    #[msg("Need at least 2 players")]
    NotEnoughPlayers,
    #[msg("The lobby is still open")]
    LobbyOpen,
    #[msg("It is not your turn")]
    NotYourTurn,
    #[msg("No game in progress")]
    NotLive,
    #[msg("That box is already open")]
    BoxNotSealed,
    #[msg("That box hasn't been opened yet")]
    NotOpened,
    #[msg("That gift is already yours")]
    OwnGift,
    #[msg("That gift is locked")]
    Locked,
    #[msg("You can't yoink it straight back")]
    NoYoinkBack,
    #[msg("No such box")]
    BadBox,
    #[msg("Not due yet")]
    NotDue,
    #[msg("A box is already being unwrapped")]
    Pending,
    #[msg("Unwrap must happen in a later slot than the pick")]
    TooSoon,
    #[msg("Nothing picked")]
    NothingPicked,
    #[msg("The game has not ended")]
    NotEnded,
    #[msg("This game has not been committed to Solana yet")]
    NotSettled,
    #[msg("This room has moved on to another game")]
    WrongGame,
    #[msg("No gift for that seat")]
    NoGift,
}
