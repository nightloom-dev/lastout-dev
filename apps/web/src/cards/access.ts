import { ApiError } from '@lastout/core';
import { cards } from '@lastout/core/db';
import { createCardsClient, VibedError, type CardsClient } from '@lastout/vibed/cards';
import { and, eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { getDb } from '../shared/db';
import { readSignedCookie, sessionWallet, signedCookie } from '../shared/session';

export type Card = typeof cards.$inferSelect;
const GUEST_COOKIE = 'lastout_guest';

const keyOf = (mode: Card['mode']) => (mode === 'live' ? process.env.VIBED_LIVE_KEY : process.env.VIBED_TEST_KEY);
/** Whether cards of each kind can be issued at all: without a key every order would fail. */
export const openModes = () => ({ live: Boolean(keyOf('live')), sandbox: Boolean(keyOf('sandbox')) });

export function clientFor(mode: Card['mode']): CardsClient {
  const key = keyOf(mode);
  if (!key) throw new ApiError(503, 'CARDS_OFF', mode === 'live' ? 'Live cards are not open yet.' : 'The sandbox is not open yet.');
  return createCardsClient(key);
}

/** Everyone the request can prove to be: a signed-in wallet, a sandbox guest, both, or nobody. */
export function owners(req: Request): string[] {
  const guest = readSignedCookie(req, GUEST_COOKIE);
  return [sessionWallet(req), guest && `guest:${guest}`].filter((o): o is string => Boolean(o));
}

/** The sandbox guest of the request; a new one comes with the cookie to set. */
export function guestOf(req: Request): { owner: string; cookie?: string } {
  const known = readSignedCookie(req, GUEST_COOKIE);
  if (known) return { owner: `guest:${known}` };
  const id = randomUUID();
  return { owner: `guest:${id}`, cookie: signedCookie(GUEST_COOKIE, id, 30 * 24 * 3600) };
}

/**
 * The only way to a card. Someone else's card and a missing card get the same answer, so ids cannot be tried out.
 */
export async function ownCard(req: Request, id: string): Promise<Card> {
  const who = owners(req);
  const [card] = who.length ? await getDb().select().from(cards).where(and(eq(cards.id, id), inArray(cards.owner, who))) : [];
  if (!card) throw GONE;
  return card;
}

const GONE = new ApiError(404, 'CARD_NOT_FOUND', 'No such card. A sandbox card disappears after a reset: issue a new one.');

const MESSAGES: Record<string, [status: number, message: string]> = {
  PHONE_REQUIRED: [400, 'This card needs a mobile number.'],
  BAD_PHONE: [400, 'This is not a valid mobile number. Use the international format: +14155550123.'],
  CARDHOLDER_REJECTED: [400, 'The card issuer refused this phone number. Try another one or an online card.'],
  BAD_AMOUNT: [400, 'This amount is below the minimum of the card.'],
  CARD_NOT_ACTIVE: [409, 'The card is switching on. This takes a few minutes after the first top-up.'],
  CARD_NOT_READY: [409, 'The card is not ready yet.'],
  WALLET_NOT_SUPPORTED: [409, 'An online card cannot be added to Apple Pay or Google Pay.'],
  RATE_LIMITED: [429, 'Too many card orders right now. Try again in 10 minutes.'],
};

/** Runs calls of the Cards API and turns its errors into ours. Its own text is not shown or logged. */
export async function callApi<T>(run: () => Promise<T>, card?: Card): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (!(e instanceof VibedError)) throw e;
    if (e.code === 'CARD_NOT_FOUND' && card?.mode === 'sandbox') {
      await getDb().delete(cards).where(eq(cards.id, card.id)); // the sandbox was reset
      throw GONE;
    }
    const known = MESSAGES[e.code];
    if (known) throw new ApiError(known[0], e.code, known[1]);
    console.error('cards: API answered', e.status, e.code);
    throw new ApiError(502, 'CARDS_UNAVAILABLE', 'The card service does not answer. Try again in a minute.');
  }
}
