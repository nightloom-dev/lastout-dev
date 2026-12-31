import { ApiError, topupInput } from '@lastout/core';
import { cards } from '@lastout/core/db';
import { eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../shared/db';
import { readBody } from '../shared/http';
import { requireWallet } from '../shared/session';
import { checkProof } from '../shared/wallet-proof';
import { cardError, clientFor, ownCard, owners, type Card } from './access';

/** JSON for the browser: micro-USDC as strings, and never kept by a cache. */
const answer = (body: unknown) => new Response(
  JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? String(v) : v)),
  { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } },
);

export async function listCards(req: Request) {
  const who = owners(req);
  return answer({ cards: who.length ? await getDb().select().from(cards).where(inArray(cards.owner, who)) : [] });
}

export async function getCard(req: Request, id: string) {
  const card = await ownCard(req, id);
  const now = await clientFor(card.mode).get(id).catch((e) => { throw cardError(e); });
  await getDb().update(cards)
    .set({ status: now.status, activationPending: now.activationPending, last4: now.last4 ?? card.last4 }).where(eq(cards.id, id));
  return answer({ card: { ...now, mode: card.mode } });
}

const proofInput = z.object({ nonce: z.string().max(64), signature: z.string().max(200) });
const purchaseInput = z.object({
  amount: topupInput.shape.amount, merchant: z.string().trim().min(1).max(40), outcome: z.enum(['approved', 'declined']),
});

/** Details and wallet links open the card itself: a live card asks for a fresh signature each time. The sandbox has nothing to protect. */
async function requireFreshSignature(req: Request, card: Card) {
  if (card.mode === 'sandbox') return;
  const wallet = requireWallet(req);
  await checkProof(getDb(), 'card_details', { wallet, ...(await readBody(req, proofInput)) });
}

function sandboxOnly(card: Card) {
  if (card.mode !== 'sandbox') throw new ApiError(403, 'SANDBOX_ONLY', 'This works only with sandbox cards.');
}

const GET: Record<string, (req: Request, card: Card) => Promise<unknown>> = {
  transactions: async (_, card) => ({ transactions: await clientFor(card.mode).transactions(card.id) }),
  codes: async (_, card) => ({ codes: await clientFor(card.mode).codes(card.id) }),
};
const POST: typeof GET = {
  details: async (req, card) => {
    await requireFreshSignature(req, card);
    return { details: await clientFor(card.mode).reveal(card.id) };
  },
  'wallet-link': async (req, card) => {
    await requireFreshSignature(req, card);
    return { walletLink: await clientFor(card.mode).walletLink(card.id, randomUUID()) };
  },
  freeze: async (_, card) => clientFor(card.mode).freeze(card.id, true, randomUUID()).then(() => ({ frozen: true })),
  unfreeze: async (_, card) => clientFor(card.mode).freeze(card.id, false, randomUUID()).then(() => ({ frozen: false })),
  topup: async (req, card) => {
    sandboxOnly(card); // a live card is loaded from our balance: only a payout may do that
    const { amount } = await readBody(req, topupInput);
    return clientFor('sandbox').topup(card.id, BigInt(amount), randomUUID());
  },
  activate: async (_, card) => {
    sandboxOnly(card);
    await clientFor('sandbox').sandbox.activate(card.id);
    return { ok: true };
  },
  purchase: async (req, card) => {
    sandboxOnly(card);
    const { amount, merchant, outcome } = await readBody(req, purchaseInput);
    await clientFor('sandbox').sandbox.purchase(card.id, BigInt(amount), merchant, outcome);
    return { ok: true };
  },
};

/** `/api/cards/:id/:action`. The owner is checked here, before any action runs. */
export async function cardAction(req: Request, id: string, action: string) {
  const actions = req.method === 'GET' ? GET : POST;
  const card = await ownCard(req, id);
  const run = Object.hasOwn(actions, action) ? actions[action] : undefined;
  if (!run) throw new ApiError(404, 'NOT_FOUND', 'No such action.');
  return answer(await run(req, card).catch((e) => { throw cardError(e); }));
}
