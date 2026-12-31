import type { ErrorBody } from '@lastout/core';
import { createTerminalClient } from '@lastout/vibed/terminal';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMarket } from './proxy';

const KEY = 'pk_term_secret';
const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const bonk = { mint, symbol: 'BONK', logo: 'https://img.example/bonk.png' };
const picture = { type: 'image/png', bytes: new Uint8Array([1, 2, 3]) };

const upstream = vi.fn<typeof fetch>();
const image = vi.fn(async () => picture);
const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
let market: ReturnType<typeof createMarket>;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2027-01-02T12:00:00Z') });
  vi.stubGlobal('fetch', upstream);
  upstream.mockReset().mockImplementation(async () => Response.json({ tokens: [bonk] }));
  image.mockClear();
  logged.mockClear();
  market = createMarket(createTerminalClient(KEY), image);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const get = (path: string, ip = '203.0.113.7') => new Request(`http://site/api/market${path}`, { headers: { 'fly-client-ip': ip } });
const limited = () => Response.json({ error: { code: 'RATE_LIMITED', message: 'wait' } }, { status: 429 });
const code = async (res: Response) => ((await res.json()) as ErrorBody).error.code;

describe('/api/market', () => {
  it('answers from the cache and points pictures at our own route', async () => {
    const [first, second] = await Promise.all([market.tokens(get('/tokens')), market.tokens(get('/tokens'))]);
    expect(await first.json()).toEqual({ tokens: [{ ...bonk, logo: `/api/market/${mint}/logo` }] });
    expect(second.status).toBe(200);
    vi.advanceTimersByTime(9_000);
    expect((await market.tokens(get('/tokens'))).headers.get('age')).toBe('9');
    expect(upstream).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1_000);
    expect((await market.tokens(get('/tokens'))).headers.get('age')).toBe('0');
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it('serves the last data with its age on 429 and leaves the upstream alone for a minute', async () => {
    await market.tokens(get('/tokens'));
    upstream.mockImplementation(async () => limited());
    vi.advanceTimersByTime(20_000);
    const stale = await market.tokens(get('/tokens'));
    expect(stale.status).toBe(200);
    expect(stale.headers.get('age')).toBe('20');
    vi.advanceTimersByTime(30_000);
    expect((await market.tokens(get('/tokens'))).headers.get('age')).toBe('50');
    const unknown = await market.token(get(`/${mint}`), mint);
    expect([unknown.status, await code(unknown)]).toEqual([429, 'RATE_LIMITED']);
    expect(upstream).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(30_000);
    await market.tokens(get('/tokens'));
    expect(upstream).toHaveBeenCalledTimes(3);
  });

  it('passes candles and trades under their names', async () => {
    const candles = [{ t: 1765800000, o: 1, h: 2, l: 1, c: 2, v: 3 }];
    upstream.mockImplementation(async () => Response.json({ candles }));
    expect(await (await market.candles(get(`/${mint}/candles?tf=1h`), mint)).json()).toEqual({ candles });
    expect(String(upstream.mock.calls[0]![0])).toContain('tf=1h');
    upstream.mockImplementation(async () => Response.json({ trades: [] }));
    expect(await (await market.trades(get(`/${mint}/trades`), mint)).json()).toEqual({ trades: [] });
  });

  it('refuses bad input without calling the upstream', async () => {
    for (const res of [
      await market.search(get('/search?q=a')),
      await market.token(get('/x'), '../config'),
      await market.candles(get(`/${mint}/candles?tf=2m`), mint),
      await market.trades(get('/x/trades'), 'x'),
    ]) expect([res.status, await code(res)]).toEqual([400, 'BAD_REQUEST']);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('never lets the key into an answer or a log', async () => {
    upstream.mockImplementation(async () => Response.json({ error: { code: 'BAD_KEY', message: `bad key ${KEY}` } }, { status: 401 }));
    const res = await market.tokens(get('/tokens'));
    const text = await res.text();
    expect(res.status).toBe(502);
    expect(JSON.parse(text)).toMatchObject({ error: { code: 'MARKET_UNAVAILABLE' } });
    expect(logged).toHaveBeenCalled();
    expect(text + JSON.stringify(logged.mock.calls)).not.toContain(KEY);
  });

  it('limits one address and not the others', async () => {
    const ip = '203.0.113.9'; // the counters live as long as the process, so this address is used nowhere else
    for (let i = 0; i < 239; i++) await market.tokens(get('/tokens', ip));
    expect((await market.tokens(get('/tokens', ip))).status).toBe(200);
    const refused = await market.tokens(get('/tokens', ip));
    expect([refused.status, await code(refused)]).toEqual([429, 'RATE_LIMITED']);
    expect((await market.tokens(get('/tokens', '203.0.113.8'))).status).toBe(200);
    vi.advanceTimersByTime(60_000);
    expect((await market.tokens(get('/tokens', ip))).status).toBe(200);
  });

  it('serves the picture of a known token only', async () => {
    const res = await market.logo(get(`/${mint}/logo`), mint);
    expect(image).toHaveBeenCalledWith(bonk.logo);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(picture.bytes);
    const other = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
    expect((await market.logo(get(`/${other}/logo`), other)).status).toBe(404);
  });
});
