import { ApiError, cardPaymentInput, cardPaymentOutput } from '@lastout/core';
import { createHash } from 'node:crypto';
import { readBody } from '../shared/http';
import { minTopup } from '../shared/payouts';
import { limit } from '../shared/rate-limit';
import { requireWallet } from '../shared/session';
import { callApi, clientFor, ownCard } from './access';

const CENT = 10_000n;
const PPM = 1_000_000n;
const MAX_TRIES = 4;

/**
 * `POST /api/cards/payment`: an address and an exact sum in USDC that load the most a sale can pay for onto the own live card.
 * The final price has our own fee, which only the answer shows, so the first payment is a question and a too expensive one is
 * left unpaid: it costs nothing. Every step has a fixed key and depends only on the answers before it, so a repeat of the
 * request walks the same steps and ends at the same payment.
 */
export async function createPayment(req: Request) {
  const wallet = requireWallet(req);
  limit(req, 'card-payment', 10, 60_000, wallet);
  const key = req.headers.get('idempotency-key') ?? '';
  if (!/^[\w-]{8,64}$/.test(key)) throw new ApiError(400, 'BAD_REQUEST', 'Idempotency-Key: 8-64 letters, digits, _ or -');
  const { cardId, maxPay: max } = await readBody(req, cardPaymentInput);
  const maxPay = BigInt(max);
  const card = await ownCard(req, cardId);
  // The address of a sandbox payment is made up: real USDC sent there would be lost.
  if (card.mode !== 'live') throw new ApiError(403, 'LIVE_CARD_ONLY', 'Money from a sale can go only to a live virtual card.');
  if (card.status === 'failed') throw new ApiError(409, 'CARD_NOT_READY', 'This card was cancelled.');

  const client = clientFor('live');
  const id = createHash('sha256').update(JSON.stringify([wallet, cardId, key])).digest('hex').slice(0, 40);
  const { ratePpm, fixed } = (await callApi(() => client.topupPrices()))[card.type];
  const minimum = minTopup(card);
  let amount = wholeCents((maxPay - fixed) * PPM / (PPM + ratePpm));
  for (let step = 1; step <= MAX_TRIES; step++) {
    if (amount < minimum) throw new ApiError(409, 'SALE_TOO_SMALL', `This sale is too small: a top-up of this card starts at $${minimum / PPM}, plus fees.`);
    const asked = amount;
    const payment = await callApi(() => client.createTopupPayment(cardId, asked, wallet, `card-payment-${id}-${step}`));
    if (payment.payAmount <= maxPay) {
      if (Date.parse(payment.expiresAt) <= Date.now()) throw new ApiError(409, 'PAYMENT_EXPIRED', 'This payment has expired. Start again.');
      const answer = cardPaymentOutput.parse({
        id: payment.id, payAddress: payment.payAddress, payAmount: String(payment.payAmount), cardAmount: String(payment.amount), expiresAt: payment.expiresAt,
      });
      return Response.json(answer, { headers: { 'cache-control': 'no-store' } });
    }
    // The answer shows the real rate. A cent less than before at least, or rounding could stop the search.
    const next = wholeCents((maxPay - fixed) * payment.amount / (payment.payAmount - fixed));
    amount = next < payment.amount ? next : payment.amount - CENT;
  }
  throw new ApiError(502, 'CARDS_UNAVAILABLE', 'The card service does not give a price. Try again in a minute.');
}

const wholeCents = (amount: bigint) => amount - (amount % CENT);
