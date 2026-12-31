import { z } from 'zod';

const at = z.iso.datetime();
const usdc = z.string().regex(/^\d+$/);

/** What the browser gets over SSE. `usdc` and `amount` are micro-USDC in a decimal string. */
export const streamEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['voyage_opened', 'stake_added', 'captain_exited']), pda: z.string(), at }),
  z.object({ type: z.literal('horn'), pda: z.string(), at, unlockAt: at, auto: z.boolean() }),
  z.object({ type: z.literal('trade'), pda: z.string(), wallet: z.string(), side: z.enum(['buy', 'sell']), usdc, at }),
  z.object({ type: z.literal('capacity'), pda: z.string(), impactBps: z.number().int(), boardingOpen: z.boolean() }),
  z.object({ type: z.literal('payout'), wallet: z.string(), amount: usdc, at }),
]);
export type StreamEvent = z.infer<typeof streamEventSchema>;
