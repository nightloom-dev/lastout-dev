import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

// A signed event is never lost because of a field we do not know: it may carry a payout.
const optional = <T extends z.ZodType>(type: T) => type.optional().catch(undefined);
const text = optional(z.string());

const webhook = z.object({
  id: z.string().min(1).max(200),
  type: z.string().max(100),
  data: z.object({ card_id: text, status: text, amount_usd: optional(z.number()), code: text, kind: text }).catch({}),
}).transform(({ id, type, data }) => ({
  id, type, cardId: data.card_id, status: data.status, code: data.code, kind: data.kind,
  amount: data.amount_usd === undefined ? undefined : BigInt(Math.round(data.amount_usd * 1e6)),
}));
export type CardWebhook = z.output<typeof webhook>;

/** The event, or null when the signature or the shape is wrong. The signature covers the raw bytes, so it is checked before parsing. */
export function readWebhook(raw: Uint8Array, signature: string | null, secret: string): CardWebhook | null {
  if (!secret) throw new Error('VIBED_WEBHOOK_SECRET is not set');
  const expected = createHmac('sha256', secret).update(raw).digest();
  const given = Buffer.from(signature ?? '', 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return webhook.parse(JSON.parse(Buffer.from(raw).toString('utf8')));
  } catch {
    return null;
  }
}
