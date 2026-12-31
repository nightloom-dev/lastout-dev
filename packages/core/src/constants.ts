export const APP_NAME = 'LastOut';

/** Money is a bigint in micro-USDC everywhere; JSON carries it as a decimal string. */
export const MICRO_USDC = 1_000_000n;
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/** The captain's part of our partner fee. */
export const CAPTAIN_SHARE_BPS = 8_000n;
export const MIN_PAYOUT = { online: 5n * MICRO_USDC, standard: 9n * MICRO_USDC } as const;
/** The first top-up of a `standard` card. */
export const MIN_FIRST_STANDARD_PAYOUT = 10n * MICRO_USDC;

/** The limits of `open_voyage` in the program. */
export const HEADSTART_SECS = { min: 60, max: 600 } as const;
export const DURATION_SECS = { min: 900, max: 604_800 } as const;
/** The stake limit lives only here and on the server: the program does not know prices. */
export const STAKE = { min: 10n * MICRO_USDC, max: 500n * MICRO_USDC } as const;
export const MIN_BOARDING = 1n * MICRO_USDC;

/** Boarding closes above this impact of the whole crew leaving at once; above the warning level the gauge is yellow. */
export const MAX_IMPACT_BPS = 500;
export const WARN_IMPACT_BPS = 200;

/** Stocks the program accepts in spite of their Token-2022 extensions. The same list is built into the program. */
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

/** `NOTIFY voyage, '<pda>'`: something about this voyage changed, read the fresh rows. */
export const VOYAGE_CHANNEL = 'voyage';
