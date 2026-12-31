import { z } from 'zod';
import { RPC_METHODS } from './constants';

// Inputs of the HTTP API. Money and token amounts travel as decimal strings: JSON numbers lose digits.
const address = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'not a Solana address');
const signature = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{64,88}$/, 'not a transaction signature');
const units = z.string().regex(/^[1-9]\d{0,19}$/, 'not a positive whole number');
const cardId = z.string().regex(/^[\w-]{1,64}$/, 'not a card id');
const base64 = z.base64().max(4096);

export const errorSchema = z.object({ error: z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]*$/), message: z.string() }) });
export type ErrorBody = z.infer<typeof errorSchema>;

/** Thrown anywhere in a route; the shared handler turns it into an `ErrorBody`. */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
  get body(): ErrorBody {
    return { error: { code: this.code, message: this.message } };
  }
}

// Sign-in. `card_details` is the fresh signature that opens the details of one card.
export const noncePurpose = z.enum(['login', 'card_details']);
export const nonceInput = z.object({ wallet: address, purpose: noncePurpose });
export const verifyInput = z.object({ wallet: address, nonce: z.string().min(16).max(64), signature: base64 });
export const profileInput = z.object({ handle: z.string().regex(/^[a-z0-9_]{3,20}$/, '3-20 characters: a-z, 0-9, _') });

// Trades. A buy names USDC to spend, a sell names tokens in base units.
const order = z.discriminatedUnion('side', [
  z.object({ side: z.literal('buy'), wallet: address, mint: address, usdc: units }),
  z.object({ side: z.literal('sell'), wallet: address, mint: address, amount: units }),
]);
export const quoteInput = order;
/** `pda` of the captain's purchase is derived before the voyage exists. */
export const buildInput = z.intersection(order, z.object({ pda: address, role: z.enum(['captain', 'passenger']) }));
export const submitInput = z.object({ wallet: address, mint: address, fingerprint: z.string().min(1).max(256), signedTransaction: base64 });
export const syncInput = z.object({ signature });
export const rpcInput = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]),
  method: z.enum(RPC_METHODS),
  params: z.array(z.unknown()).optional(),
});

/** `amountOut` and `minAmountOut` are the token for a buy and USDC for a sell. */
export interface TradeQuote {
  amountIn: string;
  amountOut: string;
  minAmountOut: string;
  feeOut: string;
  partnerFee: string;
}
/** `transaction` is base64 and is signed without any change. */
export interface BuildOutput {
  transaction: string;
  fingerprint: string;
  quote: TradeQuote;
}
export interface SubmitOutput {
  signature: string;
}

// Voyages. Times are ISO strings, amounts are decimal strings.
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
export interface TradeView {
  signature: string;
  wallet: string;
  role: 'captain' | 'passenger';
  side: 'buy' | 'sell';
  tokenAmount: string;
  usdcAmount: string;
  at: string;
}
/** `chainTime` is the time of the last block: the browser corrects its timers by it. */
export interface VoyageListOutput {
  voyages: VoyageView[];
  chainTime: string;
}
export interface VoyageOutput {
  voyage: VoyageView;
  trades: TradeView[];
  chainTime: string;
}

// Cards and payouts.
export const issueCardInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('online') }),
  z.object({ type: z.literal('standard'), phone: z.string().regex(/^\+[1-9]\d{7,14}$/, 'use the international format: +14155550123') }),
]);
export const topupInput = z.object({ amount: units });
export const payoutInput = z.object({ cardId });
/** `maxPay` is `minAmountOut` of the passenger's sale: the payment never asks for more. */
export const cardPaymentInput = z.object({ cardId, maxPay: units });
/** The client sends exactly `payAmount` to `payAddress`, both as they are here. */
export const cardPaymentOutput = z.object({ id: z.string(), payAddress: address, payAmount: units, cardAmount: units, expiresAt: z.iso.datetime() });
export type CardPayment = z.infer<typeof cardPaymentOutput>;

export const scanInput = z.object({ wallet: address });
