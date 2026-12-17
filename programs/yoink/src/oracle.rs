//! Reads MagicBlock's pricing oracle (Pyth Lazer feeds republished on the Ephemeral Rollup).
//!
//! Feed accounts are owned by `PriCems…` and hold Pyth's `PriceUpdateV2` layout after an 8-byte
//! discriminator. The exponent stored in the account is not reliable, so each asset pins its own
//! exponent from the Pyth Lazer feed list. Layout and addresses follow PNL Royale (Blitz v10).
use anchor_lang::prelude::*;

use crate::YoinkError;

pub const ORACLE_PROGRAM_ID: Pubkey = pubkey!("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");
/// Token amounts use 8 decimals for every asset.
pub const UNIT_DECIMALS: u32 = 8;
/// A price older than this (upstream publish time) is refused.
pub const MAX_PRICE_AGE_SECS: i64 = 600;

pub struct Asset {
    pub symbol: &'static str,
    pub feed: Pubkey,
    /// Price = raw × 10^expo.
    pub expo: i32,
}

pub const NUM_ASSETS: usize = 8;

pub const ASSETS: [Asset; NUM_ASSETS] = [
    Asset { symbol: "SOL", feed: pubkey!("ENYwebBThHzmzwPLAQvCucUTsjyfBSZdD9ViXksS4jPu"), expo: -8 },
    Asset { symbol: "BTC", feed: pubkey!("71wtTRDY8Gxgw56bXFt2oc6qeAbTxzStdNiC425Z51sr"), expo: -8 },
    Asset { symbol: "ETH", feed: pubkey!("5vaYr1hpv8yrSpu8w3K95x22byYxUJCCNCSYJtqVWPvG"), expo: -8 },
    Asset { symbol: "BONK", feed: pubkey!("4WWpu2fva3uZjmZS95fezYFfoydmYi3PU7ApnqG9cYss"), expo: -10 },
    Asset { symbol: "WIF", feed: pubkey!("Cy6KSY9DCcJ5HiKL3H4ir6XiSC1PczCCJj7LEe9Y8A7x"), expo: -8 },
    Asset { symbol: "JUP", feed: pubkey!("G2kZYbT2e2qig54RH8FY6G5ihq1QsxTZsNVuAZMV7AW2"), expo: -8 },
    Asset { symbol: "PENGU", feed: pubkey!("4guYu7di8tSfFgt7hWntxr2v4ZJLf6yp4X8Dq7ECEbqW"), expo: -8 },
    Asset { symbol: "POPCAT", feed: pubkey!("AuiyyRtjbTfrnoALr48n8yzXTNYN96Q2Rrh9bBirLHdc"), expo: -8 },
];

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub enum VerificationLevel {
    Partial { num_signatures: u8 },
    Full,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct PriceFeedMessage {
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
    pub prev_publish_time: i64,
    pub ema_price: i64,
    pub ema_conf: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug)]
pub struct OraclePriceUpdate {
    pub write_authority: Pubkey,
    pub verification_level: VerificationLevel,
    pub price_message: PriceFeedMessage,
    pub posted_slot: u64,
}

/// Decode a feed and check address, owner, feed id, freshness and sign.
pub fn read_price(info: &AccountInfo, asset: usize, now: i64) -> Result<u64> {
    let a = &ASSETS[asset];
    require_keys_eq!(*info.key, a.feed, YoinkError::OracleWrongAccount);
    require_keys_eq!(*info.owner, ORACLE_PROGRAM_ID, YoinkError::OracleWrongAccount);
    let data = info.try_borrow_data()?;
    require!(data.len() > 8, YoinkError::OracleInvalid);
    let mut body: &[u8] = &data[8..];
    let u = OraclePriceUpdate::deserialize(&mut body).map_err(|_| error!(YoinkError::OracleInvalid))?;
    require!(u.price_message.feed_id == a.feed.to_bytes(), YoinkError::OracleWrongAccount);
    require!(u.posted_slot > 0 && u.price_message.price > 0, YoinkError::OracleInvalid);
    require!(now - u.price_message.publish_time <= MAX_PRICE_AGE_SECS, YoinkError::OracleStale);
    Ok(u.price_message.price as u64)
}

/// Find the feed for `asset` among `feeds` and read it.
pub fn price_from(feeds: &[AccountInfo], asset: usize, now: i64) -> Result<u64> {
    let info = feeds.iter().find(|f| *f.key == ASSETS[asset].feed).ok_or(error!(YoinkError::OracleWrongAccount))?;
    read_price(info, asset, now)
}

/// How many token units (8 decimals) `usd_micro` buys at `price` (raw, scaled by 10^expo).
///
/// units = usd × 10^8 / (price × 10^expo) = usd_micro × 10^(2 − expo) / price
pub fn units_for(usd_micro: u64, price: u64, expo: i32) -> u64 {
    if price == 0 {
        return 0;
    }
    let scale = 10u128.pow((2 - expo) as u32);
    ((usd_micro as u128 * scale) / price as u128).min(u64::MAX as u128) as u64
}

/// USD value (micro) of `units` at `price`.
pub fn usd_of(units: u64, price: u64, expo: i32) -> u64 {
    let scale = 10u128.pow((2 - expo) as u32);
    ((units as u128 * price as u128) / scale).min(u64::MAX as u128) as u64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn units_round_trip() {
        // BTC at $100,000 (expo -8): $5 buys 0.00005 BTC = 5,000 units.
        let p = 100_000u64 * 100_000_000;
        assert_eq!(units_for(5_000_000, p, -8), 5_000);
        assert_eq!(usd_of(5_000, p, -8), 5_000_000);
        // BONK at $0.00002 (expo -10): $5 buys 250,000 BONK.
        let p = 200_000u64;
        let u = units_for(5_000_000, p, -10);
        assert_eq!(u, 250_000 * 100_000_000);
        assert_eq!(usd_of(u, p, -10), 5_000_000);
    }

    #[test]
    fn feeds_are_oracle_pdas() {
        let ids: [u16; NUM_ASSETS] = [6, 1, 2, 9, 10, 92, 97, 130];
        for (i, id) in ids.iter().enumerate() {
            let (pda, _) = Pubkey::find_program_address(
                &[b"price_feed", b"pyth-lazer", id.to_string().as_bytes()],
                &ORACLE_PROGRAM_ID,
            );
            assert_eq!(pda, ASSETS[i].feed, "{}", ASSETS[i].symbol);
        }
    }
}
