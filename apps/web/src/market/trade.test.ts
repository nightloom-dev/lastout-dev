import type { ErrorBody } from '@lastout/core';
import { tradeIntents, trades, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { createTerminalClient } from '@lastout/vibed/terminal';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTrade } from './trade';

const captain = 'So11111111111111111111111111111111111111112';
const passenger = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const pda = 'GooGLMvZtJZXHdNZy95RUrAMCCKxV6ghK3qE5ddBgVm5';
const signature = '5'.repeat(88);
const quote = { amountIn: '10000000', amountOut: '1000', minAmountOut: '990', feeOut: '5', partnerFee: '4' };
const transaction = 'AQID+/8=';

const upstream = vi.fn<typeof fetch>();
let db: Awaited<ReturnType<typeof testDb>>['db'];
let api: ReturnType<typeof createTrade>;
let ip = 0;

function vibed(built: object = quote) {
  upstream.mockImplementation(async (url) => {
    const path = String(url).split('/').pop();
    if (path === 'quote') return Response.json({ quote });
    if (path === 'build') return Response.json({ transaction, fingerprint: 'print', quote: built });
    return Response.json({ signature });
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T12:00:00Z') });
  vi.stubGlobal('fetch', upstream);
  upstream.mockReset();
  vibed();
  api = createTrade(createTerminalClient('pk_term_secret'));
  ip += 1;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (globalThis as { lastoutDb?: unknown }).lastoutDb;
});

async function database(voyage?: Partial<typeof voyages.$inferInsert>) {
  ({ db } = await testDb());
  (globalThis as { lastoutDb?: unknown }).lastoutDb = db;
  if (!voyage) return;
  await db.insert(voyages).values({
    pda, voyageId: '1', captain, mint, mode: 'blitz', initialAmount: '100', totalStaked: '100', headstartSecs: 60,
    createdAt: new Date('2027-01-02T11:00:00Z'), maxExpiryAt: new Date('2027-01-03T11:00:00Z'),
    autoHornAt: new Date('2027-01-03T10:59:00Z'), ...voyage,
  });
}

const post = (body: object) => new Request('http://site/api/trade', {
  method: 'POST', body: JSON.stringify(body), headers: { 'fly-client-ip': `198.51.100.${ip}` },
});
const buy = (wallet: string, usdc: string, role = 'passenger') => api.build(post({ side: 'buy', wallet, mint, usdc, pda, role }));
const sell = () => api.build(post({ side: 'sell', wallet: passenger, mint, amount: '500', pda, role: 'passenger' }));
const send = (wallet = passenger) => api.submit(post({ wallet, mint, fingerprint: 'print', signedTransaction: transaction }));
const outcome = async (res: Response) => [res.status, ((await res.json()) as Partial<ErrorBody>).error?.code];

describeDb('/api/trade', () => {
  test('passes the price of a trade through', async () => {
    const res = await api.quote(post({ side: 'buy', wallet: passenger, mint, usdc: '10000000' }));
    expect(await res.json()).toEqual(quote);
  });

  test('records the intent and returns the transaction unchanged', async () => {
    await database({});
    const res = await buy(passenger, '10000000');
    expect(await res.json()).toEqual({ transaction, fingerprint: 'print', quote });
    expect(await db.select().from(tradeIntents)).toMatchObject([{ fingerprint: 'print', pda, wallet: passenger, side: 'buy', role: 'passenger' }]);
  });

  test('completes a short quote without promising more than the transaction expects', async () => {
    await database({});
    vibed({ amountOut: '500' });
    const body = await (await buy(passenger, '10000000')).json();
    expect(body.quote).toEqual({ ...quote, amountOut: '500', minAmountOut: '495' });
  });

  test.each([
    ['is refused', () => Response.json({}, { status: 429 })],
    ['expects nothing', () => Response.json({ quote: { ...quote, amountOut: '0' } })],
  ])('returns a sale even when the second quote %s', async (_, answer) => {
    await database({ hornAt: new Date('2027-01-02T11:59:30Z') });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    upstream.mockImplementation(async (url) =>
      String(url).endsWith('/quote') ? answer() : Response.json({ transaction, fingerprint: 'print', quote: { amountOut: '700' } }));
    const res = await sell();
    expect(await res.json()).toEqual({
      transaction, fingerprint: 'print', quote: { amountIn: '500', amountOut: '700', minAmountOut: '0', feeOut: '0', partnerFee: '0' },
    });
    expect(await db.select().from(tradeIntents)).toMatchObject([{ fingerprint: 'print', side: 'sell' }]);
  });

  test('does not build a purchase from a quote that expects nothing', async () => {
    await database({});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    upstream.mockImplementation(async (url) => Response.json(String(url).endsWith('/quote')
      ? { quote: { ...quote, amountOut: '0' } }
      : { transaction, fingerprint: 'print', quote: { amountOut: '700' } }));
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([502, 'MARKET_UNAVAILABLE']);
    expect(await db.select().from(tradeIntents)).toEqual([]);
  });

  test.each([
    ['the horn has sounded', { hornAt: new Date('2027-01-02T11:59:30Z') }],
    ['the position is unlocked', { hornAt: new Date('2027-01-02T11:00:00Z') }],
    ['the voyage is closed', { closedAt: new Date('2027-01-02T11:30:00Z') }],
  ])('refuses a captain purchase when %s', async (_, voyage) => {
    await database(voyage);
    expect(await outcome(await buy(captain, '10000000', 'captain'))).toEqual([409, 'BOARDING_CLOSED']);
    expect(upstream).not.toHaveBeenCalled();
  });

  test('writes one pending trade however often it is submitted', async () => {
    await database({});
    await buy(passenger, '10000000');
    for (const res of [await send(), await send()]) expect(await res.json()).toEqual({ signature });
    expect(await db.select().from(trades)).toEqual([{
      signature, pda, wallet: passenger, role: 'passenger', side: 'buy', status: 'pending',
      tokenAmount: null, usdcAmount: null, partnerFee: null, blockTime: null,
    }]);
  });

  test('does not send a transaction that was not built for this wallet', async () => {
    await database({});
    await buy(passenger, '10000000');
    upstream.mockClear();
    expect(await outcome(await send(captain))).toEqual([404, 'UNKNOWN_TRADE']);
    expect(upstream).not.toHaveBeenCalled();
  });

  test('warns that a trade without an answer may have been sent', async () => {
    await database({});
    await buy(passenger, '10000000');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    upstream.mockRejectedValue(new Error('timeout'));
    expect(await outcome(await send())).toEqual([502, 'TRADE_UNCONFIRMED']);
    expect(await db.select().from(trades)).toEqual([]);
  });

  test.each([
    ['boarding is closed', { boardingOpen: false }],
    ['the horn has sounded', { hornAt: new Date('2027-01-02T11:59:30Z') }],
    ['the position is unlocked', { hornAt: new Date('2027-01-02T11:00:00Z') }],
    ['the voyage is closed', { closedAt: new Date('2027-01-02T11:30:00Z') }],
  ])('refuses a passenger purchase but not a sale when %s', async (_, voyage) => {
    await database(voyage);
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([409, 'BOARDING_CLOSED']);
    expect(upstream).not.toHaveBeenCalled();
    expect((await sell()).status).toBe(200);
  });

  test('lets the captain buy before the voyage exists, a passenger not', async () => {
    await database();
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([409, 'BOARDING_CLOSED']);
    expect((await buy(captain, '10000000', 'captain')).status).toBe(200);
    expect(await db.select().from(tradeIntents)).toMatchObject([{ wallet: captain, role: 'captain' }]);
  });

  test('takes the role of an existing voyage from its row, not from the request', async () => {
    await database({ boardingOpen: false });
    expect(await outcome(await buy(passenger, '10000000', 'captain'))).toEqual([403, 'NOT_CAPTAIN']);
    expect((await buy(captain, '10000000')).status).toBe(200);
    expect(await db.select().from(tradeIntents)).toMatchObject([{ role: 'captain' }]);
  });

  test('keeps a purchase within the limits', async () => {
    await database({});
    expect(await outcome(await buy(passenger, '999999'))).toEqual([400, 'BELOW_MINIMUM']);
    expect((await buy(passenger, '1000000')).status).toBe(200);
    for (const usdc of ['9999999', '500000001']) expect(await outcome(await buy(captain, usdc, 'captain'))).toEqual([400, 'STAKE_LIMIT']);
    for (const usdc of ['10000000', '500000000']) expect((await buy(captain, usdc, 'captain')).status).toBe(200);
  });

  test('refuses a purchase of another token than the one of the voyage', async () => {
    await database({ mint: captain });
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([400, 'BAD_REQUEST']);
  });

  // The ship carries 900,000 base units and the purchase brings 100,000 more. All of them sold at once bring `whole`;
  // before any impact one base unit brings 100 micro-USDC.
  function market(whole: string, terminalQuotes = true, jupiterQuotes = true) {
    const price = (amount: string) => (amount === '1000000' ? whole : String(BigInt(amount) * 100n));
    upstream.mockImplementation(async (url, init) => {
      const { pathname, searchParams, hostname } = new URL(String(url));
      if (hostname.endsWith('jup.ag')) {
        return jupiterQuotes ? Response.json({ outAmount: price(searchParams.get('amount')!) }) : new Response(null, { status: 503 });
      }
      if (pathname.endsWith('/build')) return Response.json({ transaction, fingerprint: 'print', quote: { ...quote, amountOut: '100000' } });
      if (!terminalQuotes) return Response.json({ error: { code: 'INSUFFICIENT_BALANCE' } }, { status: 400 });
      const { amount } = JSON.parse(String(init!.body)) as { amount: string };
      return Response.json({ quote: { ...quote, amountOut: price(amount) } });
    });
  }
  const loaded = () => database({ totalStaked: '900000' });

  test.each([
    ['2% by the Terminal API', '98000000', true, 200],
    ['exactly 5% by the Terminal API', '95000000', true, 200],
    ['exactly 5% by Jupiter', '95000000', false, 200],
    ['6% by Jupiter', '94000000', false, 409],
  ])('answers a passenger purchase at %s', async (_, whole, terminalQuotes, status) => {
    await loaded();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    market(whole, terminalQuotes);
    expect((await buy(passenger, '10000000')).status).toBe(status);
  });

  test('refuses a purchase that would push the exit of the ship above 5%, but not a sale', async () => {
    await loaded();
    market('94000000');
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([409, 'BOARDING_CLOSED']);
    expect(await db.select().from(tradeIntents)).toEqual([]);
    upstream.mockClear();
    expect((await sell()).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  test('refuses a passenger purchase when the exit of the ship cannot be sold at once', async () => {
    await loaded();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    market('50000000', false);
    const answered = upstream.getMockImplementation()!;
    upstream.mockImplementation(async (url, init) => String(url).includes('jup.ag')
      ? Response.json({ errorCode: 'NO_ROUTES_FOUND' }, { status: 400 })
      : answered(url, init));
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([409, 'BOARDING_CLOSED']);
    expect(await db.select().from(tradeIntents)).toEqual([]);
  });

  test('does not measure a purchase of the captain', async () => {
    await loaded();
    market('50000000');
    expect((await buy(captain, '10000000', 'captain')).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  test('goes by the last state of the boarding when no source can price the exit', async () => {
    await loaded();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    market('50000000', false, false);
    expect((await buy(passenger, '10000000')).status).toBe(200);
    expect(logged.mock.calls).toEqual([['price impact not measured', '503 REFUSED']]);
    await db.update(voyages).set({ boardingOpen: false });
    expect(await outcome(await buy(passenger, '10000000'))).toEqual([409, 'BOARDING_CLOSED']);
  });

  test('allows one address sixty calls a minute', async () => {
    const ask = () => api.quote(post({ side: 'sell', wallet: passenger, mint, amount: '1' }));
    for (let i = 0; i < 60; i++) expect((await ask()).status).toBe(200);
    expect(await outcome(await ask())).toEqual([429, 'RATE_LIMITED']);
  });
});
