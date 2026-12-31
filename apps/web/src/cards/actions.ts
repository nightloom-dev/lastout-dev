import { ApiError, topupInput } from '@lastout/core';
import { cards } from '@lastout/core/db';
import { and, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getDb } from '../shared/db';
import { readBody } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { requireWallet } from '../shared/session';
import { checkProof } from '../shared/wallet-proof';
import { callApi, clientFor, openModes, ownCard, owners, type Card } from './access';

/** JSON for the browser: micro-USDC as strings, and never kept by a cache. */
const answer = (body: unknown) => new Response(
  JSON.stringify(body, (_, v) => (typeof v === 'bigint' ? String(v) : v)),
  { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } },
);

export async function listCards(req: Request) {
  const who = owners(req);
  return answer({ cards: who.length ? await getDb().select().from(cards).where(inArray(cards.owner, who)) : [], open: openModes() });
}

export async function getCard(req: Request, id: string) {
  const card = await ownCard(req, id);
  const now = await callApi(() => clientFor(card.mode).get(id), card);
  await getDb().update(cards)
    .set({ status: now.status, activationPending: now.activationPending, last4: now.last4 ?? card.last4 })
    .where(and(eq(cards.id, id), eq(cards.status, card.status))); // a webhook may have cancelled the card in the meantime
  return answer({ card: { ...now, mode: card.mode } });
}

const proofInput = z.object({ nonce: z.string().max(64), signature: z.string().max(200) });
// All guests share one play balance, so one of them may not empty it at once. A card is loaded in whole cents.
const playMoney = topupInput.shape.amount.transform(BigInt)
  .refine((n) => n <= 100_000_000n && n % 10_000n === 0n, 'up to $100, in whole cents');
const playTopupInput = z.object({ amount: playMoney });
const purchaseInput = z.object({
  amount: playMoney, merchant: z.string().trim().min(1).max(40), outcome: z.enum(['approved', 'declined']),
});

/** Details and wallet links open the card itself: a live card asks for a fresh signature each time. The sandbox has nothing to protect. */
async function requireFreshSignature(req: Request, card: Card) {
  if (card.mode === 'sandbox') return;
  const wallet = requireWallet(req);
  await checkProof(getDb(), 'card_details', { wallet, ...(await readBody(req, proofInput)) });
}

/** Simulated money. A live card is loaded from our balance, and only a payout may do that. */
function sandboxOnly(req: Request, card: Card) {
  if (card.mode !== 'sandbox') throw new ApiError(403, 'SANDBOX_ONLY', 'This works only with sandbox cards.');
  limit(req, 'sandbox', 30);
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
    sandboxOnly(req, card);
    const { amount } = await readBody(req, playTopupInput);
    return clientFor('sandbox').topup(card.id, amount, randomUUID());
  },
  activate: async (req, card) => {
    sandboxOnly(req, card);
    await clientFor('sandbox').sandbox.activate(card.id);
    return { ok: true };
  },
  purchase: async (req, card) => {
    sandboxOnly(req, card);
    const { amount, merchant, outcome } = await readBody(req, purchaseInput);
    await clientFor('sandbox').sandbox.purchase(card.id, amount, merchant, outcome);
    return { ok: true };
  },
};

/** For the access test: it tries every action there is. */
export const actionNames = { GET: Object.keys(GET), POST: Object.keys(POST) };

/** `/api/cards/:id/:action`. The owner is checked here, before any action runs. */
export async function cardAction(req: Request, id: string, action: string) {
  const actions = req.method === 'GET' ? GET : POST;
  const card = await ownCard(req, id);
  const run = Object.hasOwn(actions, action) ? actions[action] : undefined;
  if (!run) throw new ApiError(404, 'NOT_FOUND', 'No such action.');
  return answer(await callApi(() => run(req, card), card));
}
