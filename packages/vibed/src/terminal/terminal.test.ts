import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTerminalClient } from './index';

// The answers are the examples of the published description of the Terminal API.
const KEY = 'pk_term_test';
const wallet = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const bonk = { mint, symbol: 'BONK', name: 'Bonk', decimals: 5, price: 0.000021, change24h: 4.2, spark: [0.00002, 0.000021] };
const quote = { amountIn: '25000000', amountOut: '1180000000', minAmountOut: '1168200000', feeOut: '175000', partnerFee: '125000' };

function answer(body: unknown, init?: ResponseInit) {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(body, init));
  vi.stubGlobal('fetch', fetch);
  return () => {
    const [url, options] = fetch.mock.calls[0]!;
    return { url: String(url), method: options!.method, headers: options!.headers, body: options!.body && JSON.parse(String(options!.body)) };
  };
}
afterEach(() => vi.unstubAllGlobals());

const client = createTerminalClient(KEY);
const base = 'https://vibed.cards/api/v1/terminal';

describe('terminal client', () => {
  it('lists, searches and reads tokens with the key in the header', async () => {
    let sent = answer({ tokens: [bonk] });
    expect(await client.tokens()).toEqual([bonk]);
    expect(sent()).toMatchObject({ url: `${base}/tokens`, method: 'GET', headers: { 'x-vibed-key': KEY } });

    sent = answer({ tokens: [bonk] });
    expect(await client.search('bo nk')).toEqual([bonk]);
    expect(sent().url).toBe(`${base}/search?q=bo%20nk`);

    sent = answer(bonk);
    expect(await client.token(mint)).toEqual(bonk);
    expect(sent().url).toBe(`${base}/tokens/${mint}`);
  });

  it('reads candles and trades', async () => {
    const candles = [{ t: 1765800000, o: 0.00002, h: 0.000022, l: 0.00002, c: 0.000021, v: 15200 }];
    let sent = answer({ candles });
    expect(await client.candles(mint, '15m')).toEqual(candles);
    expect(sent().url).toBe(`${base}/tokens/${mint}/candles?tf=15m`);

    const trades = [{ id: '1', side: 'buy', usd: 120.5, amount: 5700000, price: 0.000021, wallet, tx: '5Ux', at: '2026-12-15T12:00:00Z' }];
    sent = answer({ trades });
    expect(await client.trades(mint)).toEqual(trades);
    expect(sent().url).toBe(`${base}/tokens/${mint}/trades`);
  });

  it('names a buy in USD and a sell in base units', async () => {
    const sent = answer({ quote: { ...quote, route: ['Raydium'] } });
    expect(await client.quote({ side: 'buy', wallet, mint, usdc: '25500000' })).toEqual(quote);
    expect(sent()).toMatchObject({ url: `${base}/quote`, method: 'POST', body: { wallet, mint, side: 'buy', usd: 25.5 } });

  });

  it('builds a transaction from an answer that repeats only the amount out', async () => {
    const built = { transaction: 'AQAB…', fingerprint: 'k3J…', quote: { amountOut: '1180000000' } };
    const sent = answer(built);
    expect(await client.build({ side: 'sell', wallet, mint, amount: '5700000' })).toEqual(built);
    expect(sent()).toMatchObject({ url: `${base}/build`, method: 'POST', body: { wallet, mint, side: 'sell', amount: '5700000' } });

    answer({ ...built, quote });
    expect((await client.build({ side: 'buy', wallet, mint, usdc: '25000000' })).quote).toEqual(quote);
  });

  it('refuses a built transaction without the amount out', async () => {
    answer({ transaction: 'AQAB', fingerprint: 'k3J', quote: {} });
    await expect(client.build({ side: 'sell', wallet, mint, amount: '5700000' })).rejects.toMatchObject({ code: 'BAD_ANSWER' });
  });

  it('submits the signed transaction as it is', async () => {
    const sent = answer({ signature: '5Ux', recorded: true });
    expect(await client.submit({ wallet, mint, fingerprint: 'k3J', signedTransaction: 'AQAB==' })).toEqual({ signature: '5Ux' });
    expect(sent().body).toEqual({ wallet, mint, fingerprint: 'k3J', signed_transaction: 'AQAB==' });
  });

  it('keeps only the status, the code and the wait of an error', async () => {
    answer({ error: { code: 'RATE_LIMITED', message: `slow down ${KEY}` } }, { status: 429, headers: { 'retry-after': '30' } });
    const error = await client.tokens().catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429, code: 'RATE_LIMITED', retryAfterSecs: 30, message: '429 RATE_LIMITED' });
  });

  it('hides the cause of a failed request, which may quote the key', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError(`invalid header value ${KEY}`); });
    const error = (await client.tokens().catch((e: unknown) => e)) as Error;
    expect(error).toMatchObject({ status: 0, code: 'NO_ANSWER' });
    expect(`${error.stack} ${String(error.cause)}`).not.toContain(KEY);
  });

  it('refuses an answer of another shape and a call without a key', async () => {
    answer({ items: [] });
    await expect(client.tokens()).rejects.toMatchObject({ code: 'BAD_ANSWER' });
    await expect(createTerminalClient('').tokens()).rejects.toMatchObject({ code: 'NO_KEY' });
  });
});
