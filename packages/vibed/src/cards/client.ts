import { z } from 'zod';

const TIMEOUT_MS = 20_000;

/** Carries only the status and the code: an answer of this API may hold card details and must not reach a log. */
export class VibedError extends Error {
  override name = 'VibedError';
  /** Status 0: no answer, so nobody knows whether the call worked. Repeat it with the same key. */
  constructor(readonly status: number, readonly code: string, readonly retryAfterSecs?: number) {
    super(`${status} ${code}`);
  }
}

// The API speaks USD in JSON numbers. They become micro-USDC here, at the border, and nowhere else.
const micro = z.number().transform((usd) => BigInt(Math.round(usd * 1e6)));
const toUsd = (amount: bigint) => Number(amount) / 1e6;

const text = z.string().nullish().transform((v) => v ?? null);
const rawCard = z.object({
  id: z.string(),
  status: z.string(),
  type: z.enum(['standard', 'online']).catch('standard'),
  last4: text,
  activation_pending: z.boolean().nullish(),
  frozen: z.boolean().default(false),
  balance_usd: micro.nullish().transform((v) => v ?? null),
  wallet_method: z.enum(['link', 'none']).catch('none'),
});
const toCard = (c: z.output<typeof rawCard>) => ({
  id: c.id, status: c.status, type: c.type, last4: c.last4, activationPending: c.activation_pending ?? false, frozen: c.frozen,
  balance: c.balance_usd, walletMethod: c.wallet_method,
});
const card = rawCard.transform(toCard);
// The answer to an order does not say that a `standard` card is switched on only after its first top-up.
const issued = z.object({ card: rawCard })
  .transform(({ card: c }) => toCard({ ...c, activation_pending: c.activation_pending ?? c.type === 'standard' }));
const details = z.object({ number: text, cvv: text, expiry: text, billing_address: text, name: text, details_url: text }).transform((d) => ({
  number: d.number, cvv: d.cvv, expiry: d.expiry, billingAddress: d.billing_address, name: d.name, detailsUrl: d.details_url,
}));
const transaction = z.object({
  id: z.coerce.string(), description: text, amount_usd: micro, status: z.string(), decline_reason: text, date: text,
}).transform((t) => ({
  id: t.id, description: t.description, amount: t.amount_usd, status: t.status, declineReason: t.decline_reason, date: t.date,
}));
const payment = z.object({
  id: z.string(), status: z.string(), pay_amount: micro, pay_address: z.string(), pay_currency: z.literal('USDC'), pay_network: z.literal('solana'), amount_usd: micro, expires_at: z.string(),
}).transform((p) => ({
  id: p.id, status: p.status, payAmount: p.pay_amount, payAddress: p.pay_address, amount: p.amount_usd, expiresAt: p.expires_at,
}));

// Rates are kept in millionths: 3.8% is 38,000.
const topupPrice = z.object({ topup_fee_percent: z.number().min(0).max(50), topup_fixed_fee_usd: micro.default(0n) })
  .transform((p) => ({ ratePpm: BigInt(Math.round(p.topup_fee_percent * 1e4)), fixed: p.topup_fixed_fee_usd }));
const pricing = z.intersection(topupPrice, z.object({ online_card: topupPrice }))
  .transform(({ online_card: online, ...standard }) => ({ standard: { ratePpm: standard.ratePpm, fixed: standard.fixed }, online }));

export type CardsClient = ReturnType<typeof createCardsClient>;

/**
 * `key` is `vbd_live_…` or `vbd_test_…`; every call that changes something takes an idempotency key. `VIBED_API_URL` points a
 * local run at the fake server.
 */
export function createCardsClient(key: string, baseUrl = process.env.VIBED_API_URL || 'https://vibed.cards/api/v1') {
  async function call<T extends z.ZodType>(method: 'GET' | 'POST', path: string, answer: T, body?: object, idempotencyKey?: string): Promise<z.output<T>> {
    let res: Response;
    let json: unknown;
    try {
      res = await fetch(baseUrl + path, {
        method,
        headers: {
          authorization: `Bearer ${key}`,
          ...(body && { 'content-type': 'application/json' }),
          ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      json = await res.json().catch(() => null);
    } catch {
      throw new VibedError(0, 'NO_ANSWER');
    }
    if (!res.ok) {
      const code = z.object({ error: z.object({ code: z.string().regex(/^[A-Z_]{1,40}$/) }) }).safeParse(json);
      throw new VibedError(res.status, code.data?.error.code ?? 'UNKNOWN', Number(res.headers.get('retry-after')) || undefined);
    }
    const parsed = answer.safeParse(json);
    if (!parsed.success) throw new VibedError(0, 'BAD_ANSWER');
    return parsed.data;
  }
  const at = (id: string, rest = '') => `/cards/${encodeURIComponent(id)}${rest}`;

  return {
    issue: (input: { type: 'online' } | { type: 'standard'; phone: string }, clientRef: string, idempotencyKey: string) =>
      call('POST', '/cards', issued, { ...input, client_ref: clientRef }, idempotencyKey),
    list: (clientRef: string) => call('GET', `/cards?client_ref=${encodeURIComponent(clientRef)}`, z.object({ data: z.array(card) })).then((r) => r.data),
    get: (id: string) => call('GET', at(id), card),
    /** For the cardholder's screen only. Never store or log the result. */
    reveal: (id: string) => call('GET', at(id, '?reveal=true'), details),
    transactions: (id: string) => call('GET', at(id, '/transactions'), z.object({ data: z.array(transaction) })).then((r) => r.data),
    codes: (id: string) => call('GET', at(id, '/codes'), z.object({ codes: z.array(z.object({ code: z.string(), kind: z.string(), received_at: z.string() })) }))
      .then((r) => r.codes.map((c) => ({ code: c.code, kind: c.kind, receivedAt: c.received_at }))),
    walletLink: (id: string, idempotencyKey: string) =>
      call('POST', at(id, '/wallet-code'), z.object({ status: z.string(), wallet_link: text }), {}, idempotencyKey).then((r) => r.wallet_link),
    /** `amount` lands on the card, the fee comes on top. A repeat with the same key loads the card once. */
    topup: (id: string, amount: bigint, idempotencyKey: string) =>
      call('POST', at(id, '/topup'), z.object({ status: z.string() }), { amount: toUsd(amount) }, idempotencyKey),
    freeze: (id: string, frozen: boolean, idempotencyKey: string) =>
      call('POST', at(id, frozen ? '/freeze' : '/unfreeze'), z.unknown(), {}, idempotencyKey),
    balance: () => call('GET', '/balance', z.object({ balance_usd: micro })).then((r) => r.balance_usd),
    /** What a top-up costs on each type of card, before our own fee. */
    topupPrices: () => call('GET', '/pricing', pricing),
    createTopupPayment: (cardId: string, amount: bigint, clientRef: string, idempotencyKey: string) =>
      call('POST', '/payments', payment, { type: 'topup', card_id: cardId, amount_usd: toUsd(amount), client_ref: clientRef }, idempotencyKey),
    sandbox: {
      activate: (id: string) => call('POST', `/sandbox/cards/${encodeURIComponent(id)}/activate`, z.unknown(), {}, crypto.randomUUID()),
      purchase: (id: string, amount: bigint, merchant: string, outcome: 'approved' | 'declined') =>
        call('POST', `/sandbox/cards/${encodeURIComponent(id)}/transactions`, z.unknown(), { amount_usd: toUsd(amount), merchant, outcome }, crypto.randomUUID()),
      reset: () => call('POST', '/sandbox/reset', z.unknown(), {}, crypto.randomUUID()),
    },
  };
}
