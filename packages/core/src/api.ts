import { z } from 'zod';
import { RPC_METHODS } from './constants.ts';

// Requests are checked with these schemas on the server. Amounts travel as decimal strings: JSON numbers lose precision.

/** A Solana address or a program account. */
export const addressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'Not a Solana address');
export const signatureSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/, 'Not a transaction signature');
const amountSchema = z.string().regex(/^[1-9]\d{0,19}$/, 'Not a positive whole number');

export const ERROR_CODES = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'RATE_LIMITED',
  'BOARDING_CLOSED',
  'STAKE_OUT_OF_RANGE',
  'NONCE_INVALID',
  'HANDLE_TAKEN',
  'BALANCE_TOO_LOW',
  'PAYOUT_TOO_SMALL',
  'LIVE_CARDS_CLOSED',
  'PHONE_REQUIRED',
  'BAD_PHONE',
  'CARDHOLDER_REJECTED',
  'UPSTREAM_ERROR',
  'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export interface ApiError {
  error: { code: ErrorCode; message: string };
}

// Trades

const tradeBase = { wallet: addressSchema, mint: addressSchema };
/** A buy spends micro-USDC, a sell spends base units of the token. */
export const quoteRequestSchema = z.discriminatedUnion('side', [
  z.object({ ...tradeBase, side: z.literal('buy'), usdc: amountSchema }),
  z.object({ ...tradeBase, side: z.literal('sell'), amount: amountSchema }),
]);
/** The voyage may not be on the chain yet when `role` is `captain`: the purchase comes before the lock. */
export const buildRequestSchema = z.intersection(
  quoteRequestSchema,
  z.object({ pda: addressSchema, role: z.enum(['captain', 'passenger']) }),
);
export const submitRequestSchema = z.object({
  wallet: addressSchema,
  mint: addressSchema,
  fingerprint: z.string().min(1).max(200),
  signedTransaction: z.base64().max(4_000),
});
export type QuoteRequest = z.infer<typeof quoteRequestSchema>;
export type BuildRequest = z.infer<typeof buildRequestSchema>;
export type SubmitRequest = z.infer<typeof submitRequestSchema>;

/** Amounts out are in what the user receives: the token for a buy, USDC for a sell. Fees are in micro-USDC. */
export interface TradeQuote {
  amountIn: string;
  amountOut: string;
  minAmountOut: string;
  feeOut: string;
  partnerFee: string;
}
export interface BuildResponse {
  /** Base64, to be signed without any change. */
  transaction: string;
  fingerprint: string;
  quote: TradeQuote;
}
export interface SubmitResponse {
  signature: string;
}

export const rpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]),
  method: z.enum(RPC_METHODS),
  params: z.array(z.unknown()).optional(),
});

// Voyages

export interface VoyageView {
  pda: string;
  voyageId: string;
  captain: string;
  captainHandle: string | null;
  isGenesis: boolean;
  mint: string;
  mode: 'blitz' | 'conviction';
  initialAmount: string;
  totalStaked: string;
  headstartSecs: number;
  createdAt: string;
  maxExpiryAt: string;
  hornAt: string | null;
  autoHornAt: string;
  closedAt: string | null;
  entryPrice: string | null;
  impactBps: number | null;
  boardingOpen: boolean;
}
/** `chainTime` is the time of the last block: the browser corrects its timers by it. */
export interface VoyageListResponse {
  voyages: VoyageView[];
  chainTime: string;
}
export interface VoyageResponse {
  voyage: VoyageView;
  trades: TradeView[];
  chainTime: string;
}
export interface TradeView {
  signature: string;
  wallet: string;
  role: 'captain' | 'passenger';
  side: 'buy' | 'sell';
  tokenAmount: string;
  usdcAmount: string;
  at: string;
}

export const syncRequestSchema = z.object({ signature: signatureSchema });

// Accounts and money

export const nonceRequestSchema = z.object({ wallet: addressSchema, purpose: z.enum(['login', 'card_details']) });
export const verifyRequestSchema = z.object({ wallet: addressSchema, nonce: z.string().min(16).max(128), signature: z.base64() });
export const profileRequestSchema = z.object({ handle: z.string().regex(/^[a-z0-9_]{3,20}$/, '3-20 letters, digits or _') });
export const payoutRequestSchema = z.object({ cardId: z.string().min(1).max(100), amount: amountSchema });

export interface StatsResponse {
  voyages: number;
  passengers: number;
  volumeUsdc: string;
  captainEarningsUsdc: string;
}
export interface EarningsResponse {
  balance: string;
  earned: string;
  paidOut: string;
}

export const scanRequestSchema = z.object({ wallet: addressSchema });
