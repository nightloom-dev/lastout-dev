import * as schema from '@lastout/core/db';
import { VibedError, type CardsClient } from '@lastout/vibed/cards';
import { and, eq, inArray, notInArray, or } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

const { cards } = schema;
type Db = NodePgDatabase<typeof schema>;
type Mode = typeof cards.$inferSelect.mode;
const POLL_MS = 30_000;
const SANDBOX_LOW = 100_000_000n;

/** Asks about cards that are not settled yet: there is no webhook for the moment when a card switches on. */
export async function pollCards(db: Db, mode: Mode, client: CardsClient) {
  const waiting = await db.select().from(cards)
    .where(and(eq(cards.mode, mode), or(eq(cards.activationPending, true), notInArray(cards.status, ['active', 'frozen', 'failed', 'closed']))));
  for (const card of waiting) {
    try {
      const now = await client.get(card.id);
      // Only while the row is as we read it: a webhook may have cancelled the card in the meantime.
      await db.update(cards).set({ status: now.status, activationPending: now.activationPending && now.status !== 'failed', last4: now.last4 ?? card.last4 })
        .where(and(eq(cards.id, card.id), eq(cards.status, card.status)));
    } catch (e) {
      if (mode === 'sandbox' && e instanceof VibedError && e.code === 'CARD_NOT_FOUND') await db.delete(cards).where(eq(cards.id, card.id));
      else console.error('cards: not read', card.id, e instanceof VibedError ? e.message : 'error');
    }
  }
}

/** All guests share one sandbox balance. When it runs low, the sandbox starts over and its cards are gone. */
export async function refillSandbox(db: Db, client: CardsClient) {
  if (await client.balance() >= SANDBOX_LOW) return;
  const old = await db.select({ id: cards.id }).from(cards).where(eq(cards.mode, 'sandbox'));
  await client.sandbox.reset();
  if (old.length) await db.delete(cards).where(inArray(cards.id, old.map((c) => c.id)));
}

export function startCards({ db, live, sandbox }: { db: Db; live?: CardsClient; sandbox?: CardsClient }) {
  const step = async () => {
    if (live) await pollCards(db, 'live', live);
    if (sandbox) {
      await refillSandbox(db, sandbox);
      await pollCards(db, 'sandbox', sandbox);
    }
  };
  let running = Promise.resolve();
  let busy = false;
  const run = () => {
    if (busy) return;
    busy = true;
    running = step().catch((e: Error) => console.error('cards: failed, next try soon:', e.name)).finally(() => { busy = false; });
  };
  run();
  const timer = setInterval(run, POLL_MS);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
