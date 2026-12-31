/** The Postgres channel. The payload is the address of the voyage; the reader takes the fresh rows itself. */
export const VOYAGE_CHANNEL = 'voyage';

/** What the browser gets over SSE. Amounts are decimal strings in micro-USDC, times are ISO strings. */
export type StreamEvent =
  | { type: 'voyage_opened' | 'stake_added' | 'captain_exited'; pda: string; at: string }
  | { type: 'horn'; pda: string; at: string; unlockAt: string; auto: boolean }
  | { type: 'trade'; pda: string; wallet: string; side: 'buy' | 'sell'; usdc: string; at: string }
  | { type: 'capacity'; pda: string; impactBps: number; boardingOpen: boolean }
  | { type: 'payout'; wallet: string; amount: string; at: string };
