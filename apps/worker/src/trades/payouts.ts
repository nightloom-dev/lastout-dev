import { ledger, payouts } from '@lastout/core/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './settle';

/** The one call of the Cards API that a payout needs. A refusal is an error with the HTTP `status` and the `code` of the API. */
export type Topup = (cardId: string, amount: bigint, idempotencyKey: string) => Promise<{ status: string }>;
type Payout = typeof payouts.$inferSelect;

/**
 * Answers that mean "nothing was charged" and that a repeat will hardly change; the captain gets the money back and may ask
 * again. `CARD_NOT_READY` is a card that is closed, cancelled or still being made. Everything else is unclear or temporary and
 * is repeated.
 */
const FINAL = ['CARD_NOT_FOUND', 'CARD_NOT_READY', 'CARD_RETIRED', 'BAD_AMOUNT', 'BAD_REQUEST'];

/**
 * Sends one payout to its card. The key comes from the payout id and never changes: after a crash or a lost answer the same
 * call is made again, and the API loads the card once.
 */
export async function sendPayout(db: Db, topup: Topup, payout: Payout) {
  // Only forward: the webhook may finish the payout before this call returns.
  const open = and(eq(payouts.id, payout.id), inArray(payouts.status, ['created', 'no_funds']));
  try {
    const { status } = await topup(payout.cardId, payout.amount, `payout-${payout.id}`);
    await db.transaction(async (t) => {
      await t.update(payouts).set({ status: status === 'completed' ? 'completed' : 'processing' }).where(open);
      if (status === 'completed') await t.execute(sql`select pg_notify('payout', ${payout.id})`);
    });
  } catch (e) {
    const { status, code } = e as { status?: number; code?: string };
    console.error('payouts:', payout.id, 'not sent:', status ?? 'error', code ?? '');
    if (status === 402) await db.update(payouts).set({ status: 'no_funds' }).where(open);
    else if (status && FINAL.includes(code ?? '')) {
      await db.transaction(async (t) => {
        const failed = await t.update(payouts).set({ status: 'failed' }).where(open).returning();
        for (const p of failed) await t.insert(ledger).values({ wallet: p.wallet, amount: p.amount, kind: 'payout_reversal', ref: p.id });
      });
    }
  }
}
