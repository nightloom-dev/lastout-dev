import type { cards, payouts } from '@lastout/core/db';

/** The answer of `GET /api/me/earnings`. Amounts are micro-USDC in decimal strings. */
export interface EarningsView {
  balance: string;
  /** The last 100 shares; each one is a transaction anyone can open. */
  shares: { signature: string; amount: string; fee: string; pda: string; at: string }[];
  payouts: { id: string; amount: string; status: typeof payouts.$inferSelect.status; at: string }[];
  /** Live cards a payout can go to, each with its own minimum. */
  cards: { id: string; type: typeof cards.$inferSelect.type; last4: string | null; minimum: string }[];
}
