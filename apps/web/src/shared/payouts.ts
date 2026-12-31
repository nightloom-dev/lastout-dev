import { MIN_FIRST_STANDARD_PAYOUT, MIN_PAYOUT } from '@lastout/core';
import { type cards, ledger, payouts } from '@lastout/core/db';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from './db';

/** A new `standard` card is not active until its first top-up, which has a higher minimum. */
export const minTopup = (card: Pick<typeof cards.$inferSelect, 'type' | 'activationPending'>) =>
  card.type === 'standard' && card.activationPending ? MIN_FIRST_STANDARD_PAYOUT : MIN_PAYOUT[card.type];

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

// The last step of a payout belongs to the webhook of the Cards API. Call these inside the transaction that marks the event as
// handled. Both change only what is still open, so a repeated event does nothing.

/**
 * `topup.completed` and `topup.failed`. The event does not name the payout; a wallet has one open payout, so the card is enough.
 * False: the payout is not known to be sent. The event may belong to an earlier top-up, or the answer to the call was lost. The
 * event has to come again after the worker has made the call; to believe it now could close a payout that never leaves.
 */
export async function settleTopup(tx: Tx, { cardId, amount, ok }: { cardId: string; amount?: bigint; ok: boolean }): Promise<boolean> {
  const [open] = await tx.select().from(payouts)
    .where(and(eq(payouts.cardId, cardId), inArray(payouts.status, ['created', 'processing', 'no_funds']), amount === undefined ? undefined : eq(payouts.amount, amount)))
    .orderBy(asc(payouts.createdAt)).limit(1).for('update');
  if (!open) return true;
  if (open.status !== 'processing') return false;
  if (!ok) {
    await giveBack(tx, [open.id]);
    return true;
  }
  await tx.update(payouts).set({ status: 'completed' }).where(eq(payouts.id, open.id));
  await tx.execute(sql`select pg_notify('payout', ${open.id})`);
  return true;
}

/** `card.failed`: the card is cancelled and every top-up went back to our balance, so the captain gets all of them back too. */
export async function returnCardPayouts(tx: Tx, cardId: string) {
  const rows = await tx.select({ id: payouts.id }).from(payouts).where(eq(payouts.cardId, cardId)).for('update');
  await giveBack(tx, rows.map((r) => r.id));
}

async function giveBack(tx: Tx, ids: string[]) {
  if (!ids.length) return;
  const failed = await tx.update(payouts).set({ status: 'failed' })
    .where(and(inArray(payouts.id, ids), sql`${payouts.status} <> 'failed'`)).returning();
  for (const p of failed) await tx.insert(ledger).values({ wallet: p.wallet, amount: p.amount, kind: 'payout_reversal', ref: p.id });
}
