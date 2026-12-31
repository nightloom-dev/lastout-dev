import type { quoteInput, SubmitOutput, TradeQuote } from '@lastout/core';
import { MICRO_USDC } from '@lastout/core';
import { z } from 'zod';
import { VibedError } from '../cards';

export const TIMEFRAMES = ['1m', '5m', '15m', '1h', '4h', '1D'] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

const TIMEOUT_MS = 10_000;
/** `/submit` answers only after the transaction is confirmed. */
const SUBMIT_TIMEOUT_MS = 60_000;

const errorCode = z.object({ error: z.object({ code: z.string().regex(/^[A-Z][A-Z0-9_]{0,39}$/) }) });

const num = z.number().nullish();
const token = z.object({
  mint: z.string(), symbol: z.string(), name: z.string().nullish(), logo: z.string().nullish(), decimals: num, price: num,
  change24h: num, mcap: num, liquidity: num, volume24h: num, holders: num, trendingRank: num, stock: z.boolean().nullish(),
  listedAt: z.union([z.string(), z.number()]).nullish(), spark: z.array(z.number()).nullish(),
});
export type TerminalToken = z.infer<typeof token>;

const candle = z.object({ t: z.number(), o: z.number(), h: z.number(), l: z.number(), c: z.number(), v: z.number() });
const trade = z.object({
  id: z.coerce.string(), side: z.enum(['buy', 'sell']), usd: z.number(), amount: z.number(), price: z.number(),
  wallet: z.string(), tx: z.string(), at: z.string(),
});
const quoteShape = z.object({
  amountIn: z.string(), amountOut: z.string(), minAmountOut: z.string(), feeOut: z.string(), partnerFee: z.string(),
});
const quote: z.ZodType<TradeQuote> = quoteShape;
// The published example of a `/build` answer repeats only `amountOut` of the quote.
const buildAnswer = z.object({
  transaction: z.string(), fingerprint: z.string(), quote: quoteShape.partial().required({ amountOut: true }),
});
/** The other numbers of the quote may be missing here: `quote()` has all of them. */
type TerminalBuild = z.infer<typeof buildAnswer>;

type Order = z.infer<typeof quoteInput>;
// A buy is named in USD as a JSON number, a sell in base units of the token.
const orderBody = (order: Order) => ({
  wallet: order.wallet, mint: order.mint, side: order.side,
  ...(order.side === 'buy' ? { usd: Number(order.usdc) / Number(MICRO_USDC) } : { amount: order.amount }),
});

export type TerminalClient = ReturnType<typeof createTerminalClient>;

/** `key` is `pk_term_…`; `VIBED_TERMINAL_URL` replaces the address in the end-to-end tests. Errors are `VibedError`: a status and a code, never a part of the request. */
export function createTerminalClient(
  key = process.env.VIBED_TERMINAL_KEY, baseUrl = process.env.VIBED_TERMINAL_URL || 'https://vibed.cards/api/v1/terminal',
) {
  async function call<T extends z.ZodType>(path: string, answer: T, body?: object, timeout = TIMEOUT_MS): Promise<z.output<T>> {
    if (!key) throw new VibedError(0, 'NO_KEY');
    let res: Response;
    let json: unknown;
    try {
      res = await fetch(baseUrl + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'x-vibed-key': key.trim(), ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
      json = await res.json().catch(() => null);
    } catch {
      // The cause is dropped on purpose: a rejected header value would put the key into the message.
      throw new VibedError(0, 'NO_ANSWER');
    }
    if (!res.ok) {
      const wait = Number(res.headers.get('retry-after')) || undefined;
      throw new VibedError(res.status, errorCode.safeParse(json).data?.error.code ?? 'UNKNOWN', wait);
    }
    const parsed = answer.safeParse(json);
    if (!parsed.success) throw new VibedError(0, 'BAD_ANSWER');
    return parsed.data;
  }
  const at = (mint: string, rest = '') => `/tokens/${encodeURIComponent(mint)}${rest}`;
  const tokenList = z.object({ tokens: z.array(token) });

  return {
    tokens: () => call('/tokens', tokenList).then((r) => r.tokens),
    search: (q: string) => call(`/search?q=${encodeURIComponent(q)}`, tokenList).then((r) => r.tokens),
    token: (mint: string) => call(at(mint), token),
    /** Oldest first, `t` in seconds. */
    candles: (mint: string, tf: Timeframe) => call(at(mint, `/candles?tf=${tf}`), z.object({ candles: z.array(candle) })).then((r) => r.candles),
    /** Newest first. */
    trades: (mint: string) => call(at(mint, '/trades'), z.object({ trades: z.array(trade) })).then((r) => r.trades),
    quote: (order: Order) => call('/quote', z.object({ quote }), orderBody(order)).then((r) => r.quote),
    build: (order: Order): Promise<TerminalBuild> => call('/build', buildAnswer, orderBody(order)),
    submit: (input: { wallet: string; mint: string; fingerprint: string; signedTransaction: string }): Promise<SubmitOutput> =>
      call('/submit', z.object({ signature: z.string() }), {
        wallet: input.wallet, mint: input.mint, fingerprint: input.fingerprint, signed_transaction: input.signedTransaction,
      }, SUBMIT_TIMEOUT_MS),
  };
}
