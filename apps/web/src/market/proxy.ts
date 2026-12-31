import { ApiError, scanInput } from '@lastout/core';
import { VibedError } from '@lastout/vibed/cards';
import { createTerminalClient, TIMEFRAMES, type TerminalClient, type TerminalToken } from '@lastout/vibed/terminal';
import { route } from '../shared/http';
import { createCache } from './cache';
import { readImage } from './image';
import { createIpLimit } from './limit';

const TTL_MS = { tokens: 10_000, search: 30_000, token: 5_000, candles: 10_000, trades: 3_000 };
const MAX_LOGOS = 5_000;

const tooMany = (secs: number) =>
  Response.json(new ApiError(429, 'RATE_LIMITED', 'Too many requests, wait a little').body, { status: 429, headers: { 'retry-after': String(secs) } });

const fromVibed = (error: VibedError) => {
  if (error.status === 429) return new ApiError(429, 'RATE_LIMITED', 'The market is busy, try again in a minute');
  if (error.status === 400 || error.status === 404) return new ApiError(error.status, error.code, 'The market refused the request');
  return new ApiError(502, 'MARKET_UNAVAILABLE', 'Market data is not available right now');
};

function mintOf(value: string): string {
  const mint = scanInput.shape.wallet.safeParse(value);
  if (!mint.success) throw new ApiError(400, 'BAD_REQUEST', 'mint: not a Solana address');
  return mint.data;
}

/** The handlers of `/api/market`. */
export function createMarket(terminal: TerminalClient = createTerminalClient(), image: typeof readImage = readImage) {
  const cached = createCache();
  const dataLimit = createIpLimit(240);
  const logoLimit = createIpLimit(600); // one list of tokens asks for dozens of pictures
  /** Where the picture of a token really is. The browser only ever names a mint. */
  const logos = new Map<string, string>();

  function proxied(token: TerminalToken): TerminalToken {
    if (!token.logo) return token;
    logos.set(token.mint, token.logo);
    if (logos.size > MAX_LOGOS) logos.delete(logos.keys().next().value!);
    return { ...token, logo: `/api/market/${token.mint}/logo` };
  }

  const answer = (request: Request, limit: typeof dataLimit, handle: () => Promise<Response>) =>
    route(async (req) => {
      const wait = limit(req);
      if (wait) return tooMany(wait);
      try {
        return await handle();
      } catch (error) {
        if (!(error instanceof VibedError)) throw error;
        const answered = fromVibed(error);
        if (answered.status >= 500) console.error(req.method, new URL(req.url).pathname, error.status, error.code);
        throw answered;
      }
    })(request);

  /** `Age` tells how old the data is, which matters when the upstream refuses new requests. */
  const data = <T>(request: Request, key: () => string, ttl: number, load: () => Promise<T>, body: (value: T) => unknown) =>
    answer(request, dataLimit, async () => {
      const { value, ageSecs } = await cached(key(), ttl, load);
      return Response.json(body(value), { headers: { age: String(ageSecs), 'cache-control': 'no-store' } });
    });
  const query = (request: Request, name: string) => new URL(request.url).searchParams.get(name)?.trim();
  const listed = (tokens: TerminalToken[]) => ({ tokens: tokens.map(proxied) });

  return {
    tokens: (request: Request) => data(request, () => 'tokens', TTL_MS.tokens, terminal.tokens, listed),

    search: (request: Request) => {
      const q = query(request, 'q') ?? '';
      return data(request, () => {
        if (q.length < 2 || q.length > 64) throw new ApiError(400, 'BAD_REQUEST', 'q: 2 to 64 characters');
        return `search:${q}`;
      }, TTL_MS.search, () => terminal.search(q), listed);
    },

    token: (request: Request, mint: string) =>
      data(request, () => `token:${mintOf(mint)}`, TTL_MS.token, () => terminal.token(mint), proxied),

    candles: (request: Request, mint: string) => {
      const asked = query(request, 'tf') ?? '5m';
      const tf = TIMEFRAMES.find((t) => t === asked);
      return data(request, () => {
        if (!tf) throw new ApiError(400, 'BAD_REQUEST', `tf: one of ${TIMEFRAMES.join(', ')}`);
        return `candles:${mintOf(mint)}:${tf}`;
      }, TTL_MS.candles, () => terminal.candles(mint, tf!), (candles) => ({ candles }));
    },

    trades: (request: Request, mint: string) =>
      data(request, () => `trades:${mintOf(mint)}`, TTL_MS.trades, () => terminal.trades(mint), (trades) => ({ trades })),

    logo: (request: Request, mint: string) =>
      answer(request, logoLimit, async () => {
        mintOf(mint);
        // After a restart the browser may ask for a picture before anyone has asked for the list.
        if (!logos.has(mint)) listed((await cached('tokens', TTL_MS.tokens, terminal.tokens)).value);
        const source = logos.get(mint);
        const picture = source ? await image(source) : null;
        if (!picture) throw new ApiError(404, 'NO_LOGO', 'This token has no picture');
        return new Response(picture.bytes, {
          headers: { 'content-type': picture.type, 'x-content-type-options': 'nosniff', 'cache-control': 'public, max-age=3600' },
        });
      }),
  };
}

// Next may load this file once per route, and the routes must share one cache and one set of counters.
const shared = globalThis as { lastoutMarket?: ReturnType<typeof createMarket> };
export const market = (shared.lastoutMarket ??= createMarket());
