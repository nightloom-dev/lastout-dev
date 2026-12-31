import { ApiError, issueCardInput } from '@lastout/core';
import { cards, users } from '@lastout/core/db';
import type { CardsClient } from '@lastout/vibed/cards';
import { and, count, eq } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import { getDb } from '../shared/db';
import { readBody } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { requireWallet } from '../shared/session';
import { callApi, clientFor, guestOf, type Card } from './access';

type Input = z.output<typeof issueCardInput>;
type Issued = Awaited<ReturnType<CardsClient['issue']>>;
const MAX_GUEST_CARDS = 3;

const row = (card: Issued, owner: string, mode: Card['mode']) => ({
  id: card.id, owner, mode, type: card.type, status: card.status, activationPending: card.activationPending, last4: card.last4,
});

/** `POST /api/cards?mode=live` for a listed wallet; without the mode it is a sandbox card for anyone. */
export async function issue(req: Request) {
  const live = new URL(req.url).searchParams.get('mode') === 'live';
  const input = await readBody(req, issueCardInput);
  if (live) return Response.json({ card: await callApi(() => issueLive(req, input)) }, { status: 201 });

  limit(req, 'sandbox-issue', 5, 10 * 60_000);
  const { owner, cookie } = guestOf(req);
  const [mine] = await getDb().select({ n: count() }).from(cards).where(eq(cards.owner, owner));
  if ((mine?.n ?? 0) >= MAX_GUEST_CARDS) throw new ApiError(409, 'TOO_MANY_CARDS', 'You already have three sandbox cards.');
  const issued = await callApi(() => clientFor('sandbox').issue(input, owner, randomUUID()));
  const [card] = await getDb().insert(cards).values(row(issued, owner, 'sandbox')).returning();
  return Response.json({ card }, { status: 201, headers: cookie ? { 'set-cookie': cookie } : undefined });
}

/** A live card costs real money. The lock on the user keeps it to one per wallet, whatever happens in between. */
async function issueLive(req: Request, input: Input): Promise<Card> {
  const wallet = requireWallet(req);
  const client = clientFor('live');
  return getDb().transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.wallet, wallet)).for('update');
    if (!user?.liveCardAllowed) throw new ApiError(403, 'LIVE_CARDS_CLOSED', 'Live cards are open to invited captains only.');
    const mine = await tx.select().from(cards).where(and(eq(cards.owner, wallet), eq(cards.mode, 'live')));
    if (mine.some((c) => c.status !== 'failed')) throw new ApiError(409, 'CARD_EXISTS', 'You already have a live card.');

    // A card may exist there and not here: the answer to an earlier order was lost. Take it instead of buying another.
    const known = new Set(mine.map((c) => c.id));
    const lost = (await client.list(wallet)).find((c) => c.status !== 'failed' && !known.has(c.id));
    let card = lost && await client.get(lost.id); // the list leaves out most of the fields
    if (!card) {
      // Three refusals in ten minutes stop orders for everyone, so one wallet may not use them all.
      limit(req, 'live-issue', 2, 10 * 60_000, wallet);
      // The same order repeats the same key. A new one appears only for other input or after a failed card.
      const order = createHash('sha256').update(JSON.stringify([wallet, input, known.size])).digest('hex');
      card = await client.issue(input, wallet, `card-${order.slice(0, 40)}`);
    }
    return (await tx.insert(cards).values(row(card, wallet, 'live')).returning())[0]!;
  });
}

