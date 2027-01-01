/**
 * What a trade costs and who gets it. Every number about fees in the interface
 * comes from here.
 */

/** Our fee, a share of every trade. */
export const FEE = 0.01
/** What Vibed takes on top of it. */
export const VIBED = 0.002
/** What a trader pays in all. */
export const TRADE_FEE = FEE + VIBED
/** The captain's part of our fee. Their own trades do not count. */
export const CAPTAIN_SHARE = 0.8

/** What the captain earns when their crew trades for so many dollars. */
export const captainCut = (volume: number) => volume * FEE * CAPTAIN_SHARE

/** Crew trades it takes to earn so much. */
export const volumeFor = (earned: number) => earned / (FEE * CAPTAIN_SHARE)

/** Solana keeps this much SOL while a wallet holds a token. Paid once per token, comes back when the account is closed. */
export const ACCOUNT_RENT = 0.002

/** Losing more than this when everyone leaves at once closes the boarding, percent. */
export const EXIT_LIMIT = 5
/** From here on it is open, but tight. */
export const EXIT_TIGHT = 2

export const cents = (n: number) => Math.round(n * 100) / 100
