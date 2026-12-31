export const APP_NAME = 'LastOut';

export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const USDC_DECIMALS = 6;

/** Our fee on a trade and the captain's share of it, in basis points. */
export const PARTNER_FEE_BPS = 100;
export const CAPTAIN_SHARE_BPS = 8_000;

/** Limits of a voyage. The program checks the times itself; the stake limit exists only on the site and the server. */
export const HEADSTART_SECS = { min: 60, max: 600 } as const;
export const VOYAGE_SECS = { min: 900, max: 604_800 } as const;
export const STAKE_MICRO_USDC = { min: 10_000_000n, max: 500_000_000n } as const;
export const BOARDING_MIN_MICRO_USDC = 1_000_000n;

/** The shortest allowed voyage for a headstart: the horn must leave time to act. */
export function minVoyageSecs(headstartSecs: number): number {
  return Math.max(VOYAGE_SECS.min, 2 * headstartSecs);
}

/** Price impact of the whole crew leaving at once: yellow from `warn`, boarding closes above `close`. */
export const IMPACT_BPS = { warn: 200, close: 500 } as const;

/** The smallest payout to a card, by card type. */
export const PAYOUT_MIN_MICRO_USDC = { online: 5_000_000n, standard: 9_000_000n } as const;

/** Tokenized stocks the program accepts in spite of their Token-2022 extensions. The same list is built into the program. */
export const STOCK_MINTS = {
  GOOGL: 'GooGLMvZtJZXHdNZy95RUrAMCCKxV6ghK3qE5ddBgVm5',
  AAPL: 'AAPLEDt8RpzPgXyhvFzkMBofvFSQw9gpeMCoUdPdLnB8',
  NKE: 'NKEda5nHhNGgjrE9nDdMvaEmkmJ96qqxzBVZEcKmjSg',
} as const;

/** JSON-RPC methods the browser may call through our proxy. */
export const RPC_METHODS = [
  'simulateTransaction',
  'sendTransaction',
  'getLatestBlockhash',
  'getSignatureStatuses',
  'getAccountInfo',
  'getMultipleAccounts',
  'getTokenAccountBalance',
] as const;
