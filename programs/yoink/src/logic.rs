//! Pure game rules: dealing, turn order, open, yoink, timeout and the final bell.
//! No accounts or CPIs here, so every rule is unit-tested off-chain.
use crate::oracle::{units_for, usd_of, ASSETS, NUM_ASSETS};
use crate::state::*;

pub fn hash(parts: &[&[u8]]) -> [u8; 32] {
    solana_sha256_hasher::hashv(parts).to_bytes()
}

/// Every box's asset and dollar value, derived only from the randomness.
pub struct Deal {
    pub asset: [u8; MAX_SEATS],
    pub usd: [u64; MAX_SEATS],
    pub grail: usize,
    pub coal: usize,
}

/// Fill `n` boxes worth `n × $5` in total: most boxes are worth $3.50–$6.50, one grail is worth
/// about 4× a normal box, one lump of coal about a fifth.
pub fn deal(randomness: &[u8; 32], n: usize) -> Deal {
    let h = hash(&[randomness, b"boxes"]);
    let grail = h[0] as usize % n;
    let mut coal = h[1] as usize % n;
    if coal == grail {
        coal = (coal + 1) % n;
    }
    let mut w = [0u64; MAX_SEATS];
    let mut asset = [0u8; MAX_SEATS];
    for i in 0..n {
        let hi = hash(&[randomness, b"box", &[i as u8]]);
        w[i] = 70 + (u16::from_le_bytes([hi[0], hi[1]]) as u64 % 61);
        asset[i] = hi[2] % NUM_ASSETS as u8;
    }
    w[grail] *= 4;
    w[coal] = 20;
    let total = SEAT_USD_MICRO * n as u64;
    let sum: u64 = w[..n].iter().sum();
    let mut usd = [0u64; MAX_SEATS];
    let mut given = 0;
    for i in 0..n {
        usd[i] = total * w[i] / sum;
        given += usd[i];
    }
    usd[grail] += total - given;
    Deal { asset, usd, grail, coal }
}

/// Turn order: a Fisher-Yates shuffle of the seats.
pub fn turn_order(randomness: &[u8; 32], n: usize) -> [u8; MAX_SEATS] {
    let mut order = [NONE; MAX_SEATS];
    for (i, o) in order.iter_mut().enumerate().take(n) {
        *o = i as u8;
    }
    let h = hash(&[randomness, b"order"]);
    for i in (1..n).rev() {
        let j = h[i] as usize % (i + 1);
        order.swap(i, j);
    }
    order
}

pub fn commitment(randomness: &[u8; 32], asset: &[u8; MAX_SEATS], usd: &[u64; MAX_SEATS], nonce: u32, room: u8) -> [u8; 32] {
    let mut usd_bytes = [0u8; MAX_SEATS * 8];
    for (i, v) in usd.iter().enumerate() {
        usd_bytes[i * 8..i * 8 + 8].copy_from_slice(&v.to_le_bytes());
    }
    hash(&[randomness, asset, &usd_bytes, &nonce.to_le_bytes(), &[room]])
}

#[derive(Debug, PartialEq, Eq)]
pub enum RuleError {
    NotYourTurn,
    NotLive,
    BoxNotSealed,
    NotOpened,
    OwnGift,
    Locked,
    NoYoinkBack,
    BadBox,
    NotDue,
    NoPrice,
    Pending,
    TooSoon,
}

fn bump_event(room: &mut Room, kind: u8, actor: u8, b: u8, victim: u8) {
    room.ev_seq = room.ev_seq.wrapping_add(1);
    room.ev_kind = kind;
    room.ev_actor = actor;
    room.ev_box = b;
    room.ev_victim = victim;
}

/// Start the game once the randomness is in.
pub fn begin(room: &mut Room, randomness: &[u8; 32], now: i64) {
    let n = room.seat_count as usize;
    room.order = turn_order(randomness, n);
    room.actor = room.order[0];
    room.next_ptr = 1;
    room.forbidden = NONE;
    room.pending_box = NONE;
    room.opened_count = 0;
    room.owner = [NONE; MAX_SEATS];
    room.asset = [0; MAX_SEATS];
    room.units = [0; MAX_SEATS];
    room.open_usd = [0; MAX_SEATS];
    room.steals = [0; MAX_SEATS];
    room.final_usd = [0; MAX_SEATS];
    room.winner = NONE;
    room.status = STATUS_LIVE;
    room.started_ts = now;
    room.turn_deadline = now + TURN_SECS + FIRST_TURN_BONUS_SECS;
    bump_event(room, EV_DEAL, room.actor, NONE, NONE);
}

fn price_for(room: &Room, prices: &[u64; NUM_ASSETS], asset: usize) -> Result<u64, RuleError> {
    let p = if prices[asset] > 0 { prices[asset] } else { room.last_price[asset] };
    if p == 0 {
        Err(RuleError::NoPrice)
    } else {
        Ok(p)
    }
}

/// Fresh prices are remembered so a briefly missing feed never stalls a game.
pub fn remember_prices(room: &mut Room, prices: &[u64; NUM_ASSETS]) {
    for (i, p) in prices.iter().enumerate() {
        if *p > 0 {
            room.last_price[i] = *p;
        }
    }
}

/// Unwrap box `b` for the actor. Its tokens are bought at the live oracle price.
pub fn open(
    room: &mut Room,
    seat: u8,
    b: usize,
    box_asset: u8,
    box_usd: u64,
    prices: &[u64; NUM_ASSETS],
    now: i64,
    kind: u8,
) -> Result<(), RuleError> {
    if room.status != STATUS_LIVE {
        return Err(RuleError::NotLive);
    }
    if seat != room.actor {
        return Err(RuleError::NotYourTurn);
    }
    if b >= room.seat_count as usize {
        return Err(RuleError::BadBox);
    }
    if !room.is_sealed(b) {
        return Err(RuleError::BoxNotSealed);
    }
    let a = box_asset as usize % NUM_ASSETS;
    let price = price_for(room, prices, a)?;
    room.owner[b] = seat;
    room.asset[b] = a as u8;
    room.units[b] = units_for(box_usd, price, ASSETS[a].expo);
    room.open_usd[b] = box_usd;
    room.opened_count += 1;
    room.forbidden = NONE;
    room.pending_box = NONE;
    bump_event(room, kind, seat, b as u8, NONE);

    if room.opened_count as usize == room.seat_count as usize {
        // Every box is open: Last Call, starting from the first player in the order.
        let _ = prices;
        room.actor = room.order[0];
        room.next_ptr = 1;
        room.turn_deadline = now + LAST_SECS;
        bump_event(room, EV_LAST, room.actor, NONE, NONE);
    } else {
        room.actor = room.order[room.next_ptr as usize];
        room.next_ptr += 1;
        room.turn_deadline = now + TURN_SECS;
    }
    Ok(())
}

/// Commit to a sealed box. Irreversible: the contents come out in a later slot via `open`.
pub fn pick(room: &mut Room, seat: u8, b: usize, slot: u64) -> Result<(), RuleError> {
    if room.status != STATUS_LIVE {
        return Err(RuleError::NotLive);
    }
    if seat != room.actor {
        return Err(RuleError::NotYourTurn);
    }
    if room.pending_box != NONE {
        return Err(RuleError::Pending);
    }
    if b >= room.seat_count as usize {
        return Err(RuleError::BadBox);
    }
    if !room.is_sealed(b) {
        return Err(RuleError::BoxNotSealed);
    }
    room.pending_box = b as u8;
    room.pick_slot = slot;
    bump_event(room, EV_PICK, seat, b as u8, NONE);
    Ok(())
}

/// Take an opened gift from another player. They go next, but can't take it straight back.
pub fn yoink(room: &mut Room, seat: u8, b: usize, now: i64) -> Result<(), RuleError> {
    if room.status != STATUS_LIVE {
        return Err(RuleError::NotLive);
    }
    if seat != room.actor {
        return Err(RuleError::NotYourTurn);
    }
    if b >= room.seat_count as usize {
        return Err(RuleError::BadBox);
    }
    if room.pending_box != NONE {
        return Err(RuleError::Pending);
    }
    let victim = room.owner[b];
    if victim == NONE {
        return Err(RuleError::NotOpened);
    }
    if victim == seat {
        return Err(RuleError::OwnGift);
    }
    if room.steals[b] >= LOCK_AFTER {
        return Err(RuleError::Locked);
    }
    if room.forbidden == b as u8 {
        return Err(RuleError::NoYoinkBack);
    }
    if in_last_call(room) {
        // A swap: you take theirs, they get yours, and play moves on down the order.
        let mine = room.gift_of(seat);
        if let Some(m) = mine {
            if room.steals[m] >= LOCK_AFTER {
                return Err(RuleError::Locked);
            }
        }
        room.owner[b] = seat;
        if let Some(m) = mine {
            room.owner[m] = victim;
        }
        room.steals[b] += 1;
        room.total_yoinks = room.total_yoinks.saturating_add(1);
        bump_event(room, EV_SWAP, seat, b as u8, victim);
        next_last(room, now);
        return Ok(());
    }
    room.owner[b] = seat;
    room.steals[b] += 1;
    room.total_yoinks = room.total_yoinks.saturating_add(1);
    room.actor = victim;
    room.forbidden = b as u8;
    room.turn_deadline = now + TURN_SECS;
    bump_event(room, EV_YOINK, seat, b as u8, victim);
    Ok(())
}

/// Every box is open and the table is still live.
pub fn in_last_call(room: &Room) -> bool {
    room.status == STATUS_LIVE && room.opened_count as usize == room.seat_count as usize
}

/// Last Call is over; `tick` rings the bell at live prices.
pub fn bell_due(room: &Room) -> bool {
    in_last_call(room) && room.actor == NONE
}

fn next_last(room: &mut Room, now: i64) {
    if room.next_ptr as usize >= room.seat_count as usize {
        room.actor = NONE;
        room.turn_deadline = now;
    } else {
        room.actor = room.order[room.next_ptr as usize];
        room.next_ptr += 1;
        room.turn_deadline = now + LAST_SECS;
    }
}

/// Last Call: pass and keep your gift.
pub fn keep(room: &mut Room, seat: u8, now: i64) -> Result<(), RuleError> {
    if !in_last_call(room) {
        return Err(RuleError::NotLive);
    }
    if seat != room.actor {
        return Err(RuleError::NotYourTurn);
    }
    bump_event(room, EV_KEEP, seat, NONE, NONE);
    next_last(room, now);
    Ok(())
}

/// The shot clock ran out: open the first sealed box for whoever is up.
pub fn first_sealed(room: &Room) -> Option<usize> {
    (0..room.seat_count as usize).find(|&b| room.is_sealed(b))
}

pub fn timeout_due(room: &Room, now: i64) -> bool {
    room.status == STATUS_LIVE && now > room.turn_deadline
}

/// Final bell: value every gift at the live price and crown the biggest haul.
pub fn finish(room: &mut Room, prices: &[u64; NUM_ASSETS], now: i64) {
    let n = room.seat_count as usize;
    let mut best = 0u64;
    room.winner = NONE;
    for b in 0..n {
        let seat = room.owner[b];
        if seat == NONE {
            continue;
        }
        let a = room.asset[b] as usize;
        let price = price_for(room, prices, a).unwrap_or(0);
        let v = if price > 0 { usd_of(room.units[b], price, ASSETS[a].expo) } else { room.open_usd[b] };
        room.final_usd[seat as usize] = v;
        if v > best {
            best = v;
            room.winner = seat;
        }
    }
    room.status = STATUS_ENDED;
    room.ended_ts = now;
    room.actor = NONE;
    room.games_played = room.games_played.saturating_add(1);
    bump_event(room, EV_END, room.winner, NONE, NONE);
}

/// Clear the table for the next game.
pub fn reset(room: &mut Room) {
    room.status = STATUS_LOBBY;
    room.nonce = room.nonce.wrapping_add(1);
    room.seat_count = 0;
    room.seats = [anchor_lang::prelude::Pubkey::default(); MAX_SEATS];
    room.names = [[0; NAME_LEN]; MAX_SEATS];
    room.avatars = [0; MAX_SEATS];
    room.bots = 0;
    room.lobby_deadline = 0;
    room.commitment = [0; 32];
    room.randomness = [0; 32];
    room.order = [NONE; MAX_SEATS];
    room.actor = NONE;
    room.next_ptr = 0;
    room.forbidden = NONE;
    room.pending_box = NONE;
    room.opened_count = 0;
    room.owner = [NONE; MAX_SEATS];
    room.asset = [0; MAX_SEATS];
    room.units = [0; MAX_SEATS];
    room.open_usd = [0; MAX_SEATS];
    room.steals = [0; MAX_SEATS];
    room.final_usd = [0; MAX_SEATS];
    room.winner = NONE;
    room.settled = false;
    room.started_ts = 0;
    room.pick_slot = 0;
    room.ended_ts = 0;
    room.draw_requested_ts = 0;
}

#[cfg(test)]
mod tests {
    use super::*;
    use anchor_lang::prelude::Pubkey;

    fn room(n: u8) -> Room {
        let mut r = Room {
            id: 0,
            bump: 0,
            status: STATUS_LOBBY,
            nonce: 0,
            seat_count: n,
            seats: [Pubkey::default(); MAX_SEATS],
            names: [[0; NAME_LEN]; MAX_SEATS],
            avatars: [0; MAX_SEATS],
            bots: 0,
            lobby_deadline: 0,
            draw_requested_ts: 0,
            rng_source: 0,
            commitment: [0; 32],
            randomness: [0; 32],
            order: [NONE; MAX_SEATS],
            actor: NONE,
            next_ptr: 0,
            turn_deadline: 0,
            forbidden: NONE,
            pending_box: NONE,
            pick_slot: 0,
            opened_count: 0,
            started_ts: 0,
            ended_ts: 0,
            owner: [NONE; MAX_SEATS],
            asset: [0; MAX_SEATS],
            units: [0; MAX_SEATS],
            open_usd: [0; MAX_SEATS],
            steals: [0; MAX_SEATS],
            final_usd: [0; MAX_SEATS],
            winner: NONE,
            settled: false,
            ev_seq: 0,
            ev_kind: 0,
            ev_actor: 0,
            ev_box: 0,
            ev_victim: 0,
            last_price: [0; 8],
            total_yoinks: 0,
            games_played: 0,
            crank: Pubkey::default(),
        };
        for i in 0..n as usize {
            r.seats[i] = Pubkey::new_unique();
        }
        r
    }

    const PRICES: [u64; NUM_ASSETS] = [
        200 * 100_000_000,
        100_000 * 100_000_000,
        4_000 * 100_000_000,
        200_000,
        2 * 100_000_000,
        100_000_000,
        3_000_000,
        50_000_000,
    ];

    #[test]
    fn deal_adds_up_and_has_one_grail_and_coal() {
        for s in 0..200u8 {
            let rnd = [s; 32];
            for n in 2..=MAX_SEATS {
                let d = deal(&rnd, n);
                let total: u64 = d.usd[..n].iter().sum();
                assert_eq!(total, SEAT_USD_MICRO * n as u64);
                assert_ne!(d.grail, d.coal);
                let max = *d.usd[..n].iter().max().unwrap();
                assert_eq!(d.usd[d.grail], max);
                assert!(d.usd[..n].iter().all(|v| *v > 0));
            }
        }
    }

    #[test]
    fn order_is_a_permutation() {
        for s in 0..100u8 {
            let o = turn_order(&[s; 32], 6);
            let mut seen = [false; MAX_SEATS];
            for &x in &o[..6] {
                assert!(!seen[x as usize]);
                seen[x as usize] = true;
            }
            assert_eq!(&o[6..], &[NONE, NONE]);
        }
    }

    #[test]
    fn commitment_binds_contents() {
        let r = [7u8; 32];
        let d = deal(&r, 4);
        let c = commitment(&r, &d.asset, &d.usd, 1, 0);
        let mut usd = d.usd;
        usd[0] += 1;
        assert_ne!(c, commitment(&r, &d.asset, &usd, 1, 0));
        assert_ne!(c, commitment(&r, &d.asset, &d.usd, 2, 0));
    }

    #[test]
    fn full_game_with_yoinks_and_lock() {
        let mut r = room(4);
        let rnd = [9u8; 32];
        let d = deal(&rnd, 4);
        begin(&mut r, &rnd, 100);
        let p = PRICES;
        // first player opens box 0
        let a = r.actor;
        open(&mut r, a, 0, d.asset[0], d.usd[0], &p, 101, EV_OPEN).unwrap();
        assert_eq!(r.owner[0], a);
        assert!(r.units[0] > 0);
        // wrong player can't act
        let not_actor = (0..4).find(|s| *s != r.actor).unwrap();
        assert_eq!(open(&mut r, not_actor, 1, 0, 1, &p, 102, EV_OPEN), Err(RuleError::NotYourTurn));
        // second player yoinks box 0 from the first
        let b2 = r.actor;
        yoink(&mut r, b2, 0, 103).unwrap();
        assert_eq!(r.owner[0], b2);
        assert_eq!(r.actor, a, "victim goes next");
        // victim can't take it straight back
        assert_eq!(yoink(&mut r, a, 0, 104), Err(RuleError::NoYoinkBack));
        // victim opens box 1 instead; turn passes to the next fresh player
        open(&mut r, a, 1, d.asset[1], d.usd[1], &p, 105, EV_OPEN).unwrap();
        let c = r.actor;
        assert_ne!(c, a);
        assert_ne!(c, b2);
        // c yoinks box 0 (2nd steal -> locked)
        yoink(&mut r, c, 0, 106).unwrap();
        assert_eq!(r.steals[0], LOCK_AFTER);
        // b2 is up again; box 0 is locked and also forbidden
        assert_eq!(r.actor, b2);
        assert_eq!(yoink(&mut r, b2, 0, 107), Err(RuleError::Locked));
        assert_eq!(yoink(&mut r, b2, 2, 107), Err(RuleError::NotOpened));
        assert_eq!(yoink(&mut r, b2, 1, 107).map(|_| ()), Ok(()));
        // a lost box 1 and goes again: opens box 2
        assert_eq!(r.actor, a);
        open(&mut r, a, 2, d.asset[2], d.usd[2], &p, 108, EV_OPEN).unwrap();
        // last fresh player opens the last box -> Last Call
        let last = r.actor;
        let sealed = first_sealed(&r).unwrap();
        open(&mut r, last, sealed, d.asset[sealed], d.usd[sealed], &p, 109, EV_OPEN).unwrap();
        assert!(in_last_call(&r));
        assert_eq!(r.actor, r.order[0]);
        // first in order swaps for any unlocked gift that isn't theirs
        let first = r.actor;
        let mine = r.gift_of(first).unwrap();
        let target = (0..4).find(|&b| b != mine && r.steals[b] < LOCK_AFTER && r.steals[mine] < LOCK_AFTER);
        if let Some(t) = target {
            let victim = r.owner[t];
            yoink(&mut r, first, t, 110).unwrap();
            assert_eq!(r.owner[t], first);
            assert_eq!(r.owner[mine], victim, "victim gets the swapper's gift");
        } else {
            keep(&mut r, first, 110).unwrap();
        }
        assert_eq!(r.actor, r.order[1], "play moves down the order, not to the victim");
        while !bell_due(&r) {
            let a = r.actor;
            keep(&mut r, a, 111).unwrap();
        }
        finish(&mut r, &p, 112);
        assert_eq!(r.status, STATUS_ENDED);
        // everyone holds exactly one gift
        for s in 0..4u8 {
            assert!(r.gift_of(s).is_some(), "seat {s} has a gift");
        }
        let total: u64 = r.final_usd[..4].iter().sum();
        let expected = SEAT_USD_MICRO * 4;
        assert!(total.abs_diff(expected) < 2_000, "values at same prices add back up: {total}");
        assert_ne!(r.winner, NONE);
    }

    #[test]
    fn every_seat_ends_with_one_gift_under_random_play() {
        for s in 0..300u32 {
            let n = 2 + (s % 7) as u8;
            let mut r = room(n);
            let rnd = hash(&[&s.to_le_bytes()]);
            let d = deal(&rnd, n as usize);
            begin(&mut r, &rnd, 0);
            let mut t = 0i64;
            let mut steps = 0;
            while r.status == STATUS_LIVE {
                steps += 1;
                assert!(steps < 200, "game must terminate");
                t += 1;
                let h = hash(&[&rnd, &t.to_le_bytes()]);
                if bell_due(&r) {
                    finish(&mut r, &PRICES, t);
                    continue;
                }
                let a = r.actor;
                if in_last_call(&r) {
                    let b = h[1] as usize % n as usize;
                    if h[0] % 2 == 0 && yoink(&mut r, a, b, t).is_ok() {
                        continue;
                    }
                    keep(&mut r, a, t).unwrap();
                    continue;
                }
                // try a yoink half the time
                if h[0] % 2 == 0 {
                    let b = h[1] as usize % n as usize;
                    if yoink(&mut r, a, b, t).is_ok() {
                        continue;
                    }
                }
                let b = first_sealed(&r).unwrap();
                open(&mut r, a, b, d.asset[b], d.usd[b], &PRICES, t, EV_OPEN).unwrap();
            }
            for seat in 0..n {
                assert_eq!((0..n as usize).filter(|&b| r.owner[b] == seat).count(), 1);
            }
        }
    }

    /// Same vector as the web client's rules.test.ts, so the browser's Verify matches the chain.
    #[test]
    fn matches_web_client_vector() {
        let r = [7u8; 32];
        let d = deal(&r, 5);
        assert_eq!(&d.asset[..5], &[2, 3, 6, 4, 6]);
        assert_eq!(&d.usd[..5], &[3242424, 15515153, 606060, 3030303, 2606060]);
        assert_eq!((d.grail, d.coal), (1, 2));
        assert_eq!(&turn_order(&r, 5)[..5], &[2, 0, 1, 4, 3]);
        let c = commitment(&r, &d.asset, &d.usd, 3, 1);
        let hex: String = c.iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(hex, "614fff55b44278751f0c73a746fb0a03dd705fa028cf1d9144f568f6bca884b5");
    }

    #[test]
    fn pick_locks_the_choice() {
        let mut r = room(3);
        let rnd = [3u8; 32];
        begin(&mut r, &rnd, 0);
        let a = r.actor;
        pick(&mut r, a, 1, 10).unwrap();
        assert_eq!(pick(&mut r, a, 2, 10), Err(RuleError::Pending));
        let other = r.order[1];
        assert_eq!(pick(&mut r, other, 2, 10), Err(RuleError::NotYourTurn));
        // can't yoink while a pick is pending
        assert_eq!(yoink(&mut r, a, 0, 1), Err(RuleError::Pending));
    }

    #[test]
    fn missing_price_falls_back_to_last_known() {
        let mut r = room(2);
        let rnd = [1u8; 32];
        let d = deal(&rnd, 2);
        remember_prices(&mut r, &PRICES);
        begin(&mut r, &rnd, 0);
        let a = r.actor;
        open(&mut r, a, 0, d.asset[0], d.usd[0], &[0; NUM_ASSETS], 1, EV_OPEN).unwrap();
        assert!(r.units[0] > 0);
    }
}
