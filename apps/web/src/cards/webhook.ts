import { ApiError } from '@lastout/core';
import { cards, webhookEvents } from '@lastout/core/db';
import { readWebhook, type CardWebhook } from '@lastout/vibed/cards';
import { and, eq, ne, sql } from 'drizzle-orm';
import { getDb, type Db } from '../shared/db';
import { returnCardPayouts, settleTopup } from '../shared/payouts';

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
const MAX_BYTES = 64 * 1024;

/**
 * `POST /api/webhooks/vibed`. The event and everything it changes are one transaction: after a failure the answer is 500, nothing
 * is left behind, and Vibed sends the event again. The body is never stored or logged, it can hold a one-time code.
 */
export async function webhook(req: Request) {
  if (Number(req.headers.get('content-length')) > MAX_BYTES) throw new ApiError(413, 'TOO_LARGE', 'The body is too large.');
  const raw = new Uint8Array(await req.arrayBuffer());
  const event = readWebhook(raw, req.headers.get('x-vibed-signature'), process.env.VIBED_WEBHOOK_SECRET ?? '');
  if (!event) throw new ApiError(401, 'BAD_SIGNATURE', 'The signature does not match.');

  await getDb().transaction(async (tx) => {
    // A second copy of the event waits here for the first one and then finds its row.
    const [fresh] = await tx.insert(webhookEvents)
      .values({ id: event.id, type: event.type, cardId: event.cardId, handledAt: sql`now()` }).onConflictDoNothing().returning();
    if (fresh) await handle(tx, event);
  });
  return Response.json({ ok: true });
}

async function handle(tx: Tx, { type, cardId, status, amount }: CardWebhook) {
  if (type === 'balance.low') console.warn('cards: the balance of the Cards API is low, add funds');
  if (!cardId) return;
  // Events come in any order: a cancelled card stays cancelled.
  if (type === 'card.issued') await tx.update(cards).set({ status: status ?? 'active' }).where(and(eq(cards.id, cardId), ne(cards.status, 'failed')));
  if (type === 'card.failed') {
    await tx.update(cards).set({ status: 'failed', activationPending: false }).where(eq(cards.id, cardId));
    await returnCardPayouts(tx, cardId);
  }
  if (type === 'topup.completed' || type === 'topup.failed') {
    // The error rolls the event back, and Vibed sends it again in a minute.
    if (!await settleTopup(tx, { cardId, amount, ok: type === 'topup.completed' })) throw new ApiError(503, 'PAYOUT_NOT_SENT', 'Send this event again later.');
  }
  // Only the id travels: whoever listens reads the rest from the API for the owner of the card.
  if (type === 'card.otp') await tx.execute(sql`select pg_notify('card_otp', ${cardId})`);
  await tx.execute(sql`select pg_notify('card', ${cardId})`);
}
