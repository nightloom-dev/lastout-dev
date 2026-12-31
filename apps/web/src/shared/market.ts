import { z } from 'zod';

const figure = z.number().nullish();

/** The part of the token list of the market that the pages read. The names of the fields are those of the Terminal API. */
const tokenList = z.object({
  tokens: z.array(z.object({
    mint: z.string(),
    symbol: z.string(),
    price: figure,
    change24h: figure,
    volume24h: figure,
    trendingRank: figure,
    stock: z.boolean().nullish(),
  })),
});
export type MarketToken = z.infer<typeof tokenList>['tokens'][number];

export const TOKENS_PATH = '/api/market/tokens';

export function parseTokens(json: unknown): MarketToken[] {
  const parsed = tokenList.safeParse(json);
  if (!parsed.success) throw new Error('The market sent data we cannot read.');
  return parsed.data.tokens;
}

/** Null when no token reports its volume: a zero would be a made-up number. */
export function marketVolume(tokens: MarketToken[]): number | null {
  const known = tokens.flatMap((t) => (typeof t.volume24h === 'number' ? [t.volume24h] : []));
  return known.length ? known.reduce((sum, v) => sum + v, 0) : null;
}
