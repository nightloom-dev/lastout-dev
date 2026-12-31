import { ApiError, MIN_FIRST_STANDARD_PAYOUT, MIN_PAYOUT, payoutInput } from '@lastout/core';
import { cards, ledger, payouts, trades, users } from '@lastout/core/db';
import { and, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { getDb, type Db } from '../shared/db';
import { readBody } from '../shared/http';
import { requireWallet } from '../shared/session';
import type { EarningsView } from './view';

const CENT = 10_000n;
type Card = Pick<typeof cards.$inferSelect, 'type' | 'activationPending'>;

/** A new `standard` card is not active until its first top-up, which has a higher minimum. */
const minimum = (card: Card) =>
  card.type === 'standard' && card.activationPending ? MIN_FIRST_STANDARD_PAYOUT : MIN_PAYOUT[card.type];

const liveCards = (wallet: string) => and(eq(cards.owner, wallet), eq(cards.mode, 'live'), ne(cards.status, 'failed'));

async function balanceOf(db: Pick<Db, 'select'>, wallet: string) {
  const [row] = await db.select({ sum: sql<string>`coalesce(sum(${ledger.amount}), 0)` }).from(ledger).where(eq(ledger.wallet, wallet));
  return BigInt(row!.sum);
}

export async function earnings(req: Request) {
  const wallet = requireWallet(req);
  const db = getDb();
  const [balance, shares, sent, mine] = await Promise.all([
    balanceOf(db, wallet),
    db.select({ signature: ledger.ref, amount: ledger.amount, fee: trades.partnerFee, pda: trades.pda, at: trades.blockTime })
      .from(ledger).innerJoin(trades, eq(trades.signature, ledger.ref))
      .where(and(eq(ledger.wallet, wallet), eq(ledger.kind, 'fee_share'))).orderBy(desc(ledger.id)).limit(100),
    db.select().from(payouts).where(eq(payouts.wallet, wallet)).orderBy(desc(payouts.createdAt)).limit(20),
    db.select().from(cards).where(liveCards(wallet)),
  ]);
  return Response.json({
    balance: String(balance),
    shares: shares.map((s) => ({ ...s, amount: String(s.amount), fee: String(s.fee), at: s.at!.toISOString() })),
    payouts: sent.map((p) => ({ id: p.id, amount: String(p.amount), status: p.status, at: p.createdAt.toISOString() })),
    cards: mine.map((c) => ({ id: c.id, type: c.type, last4: c.last4, minimum: String(minimum(c)) })),
  } satisfies EarningsView, { headers: { 'cache-control': 'no-store' } });
}

/** Pays out the whole balance. Only the debit happens here; the worker sends the money and repeats it until it is clear. */
export async function requestPayout(req: Request) {
  const wallet = requireWallet(req);
  const { cardId } = await readBody(req, payoutInput);
  const payout = await getDb().transaction(async (tx) => {
    // The lock makes two requests at once go one after another; the second one sees the first debit.
    await tx.select().from(users).where(eq(users.wallet, wallet)).for('update');
    const [card] = await tx.select().from(cards).where(and(eq(cards.id, cardId), liveCards(wallet)));
    if (!card) throw new ApiError(404, 'CARD_NOT_FOUND', 'You have no such live card.');
    const [open] = await tx.select().from(payouts)
      .where(and(eq(payouts.wallet, wallet), inArray(payouts.status, ['created', 'processing', 'no_funds'])));
    if (open) throw new ApiError(409, 'PAYOUT_IN_PROGRESS', 'Your previous payout is still on its way.');
    const balance = await balanceOf(tx, wallet);
    const amount = balance - (balance % CENT); // a card is loaded in whole cents, the rest stays in the balance
    if (amount < minimum(card)) throw new ApiError(409, 'PAYOUT_TOO_SMALL', `A payout to this card starts at $${minimum(card) / 1_000_000n}.`);

    const [row] = await tx.insert(payouts).values({ wallet, cardId, amount }).returning();
    await tx.insert(ledger).values({ wallet, amount: -amount, kind: 'payout', ref: row!.id });
    await tx.execute(sql`select pg_notify('payout', ${row!.id})`);
    return row!;
  });
  return Response.json({ payout: { id: payout.id, amount: String(payout.amount), status: payout.status } }, { status: 202 });
}
