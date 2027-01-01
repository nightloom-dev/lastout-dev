import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTerminalClient, sellImpactBps } from './index';

const wallet = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const mint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
// The shape of an answer of Jupiter recorded on 31.12.2026, without the route.
const jupiterAnswer = (inAmount: string, outAmount: string) => ({
  inputMint: mint, inAmount, outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', outAmount,
  otherAmountThreshold: outAmount, swapMode: 'ExactIn', slippageBps: 50, platformFee: null, priceImpactPct: '0.006',
});

// A volume of 1,000,000 base units; the whole sale brings $100, so about $5 of it is 50,000.
const WHOLE = 1_000_000n;
const client = createTerminalClient('pk_term_test');
const impact = (amount = WHOLE) => sellImpactBps(client, { wallet, mint, amount });

const upstream = vi.fn<typeof fetch>();
const asked: string[] = [];
type Source = (amount: string) => string | Response;

function sources(terminal: Source, jupiter: Source = () => new Response(null, { status: 500 })) {
  upstream.mockImplementation(async (url, init) => {
    const viaJupiter = String(url).includes('jup.ag');
    const amount = viaJupiter ? new URL(String(url)).searchParams.get('amount')! : (JSON.parse(String(init!.body)) as { amount: string }).amount;
    asked.push(`${viaJupiter ? 'jupiter' : 'terminal'} ${amount}`);
    const out = (viaJupiter ? jupiter : terminal)(amount);
    if (out instanceof Response) return out;
    return Response.json(viaJupiter ? jupiterAnswer(amount, out)
      : { quote: { amountIn: amount, amountOut: out, minAmountOut: out, feeOut: '0', partnerFee: '0' } });
  });
}
const priced = (whole: string, small: string): Source => (amount) => (amount === String(WHOLE) ? whole : small);
const refused = () => Response.json({ error: { code: 'INSUFFICIENT_BALANCE' } }, { status: 400 });

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal('fetch', upstream);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sellImpactBps', () => {
  // Before any impact one base unit brings 100 micro-USDC, so the small sale brings a hundred times its size.
  it.each([
    ['2%', '98000000', 51_020n, '5102000', 200n],
    ['exactly 5%', '95000000', 52_631n, '5263100', 500n],
    ['a hair above 5%', '94999999', 52_631n, '5263100', 501n],
    ['nothing, when the whole sale gets the better price', '101000000', 49_504n, '4950400', 0n],
  ])('measures %s', async (_, whole, part, small, bps) => {
    sources(priced(whole, small));
    expect(await impact()).toBe(bps);
    expect(asked).toEqual([`terminal ${WHOLE}`, `terminal ${part}`]);
  });

  it.each([
    ['refuses the whole volume', (amount: string) => (amount === String(WHOLE) ? refused() : '5000000')],
    ['refuses the small part', (amount: string) => (amount === String(WHOLE) ? '90000000' : refused())],
    ['prices nothing', () => '0'],
  ])('takes both prices from Jupiter when the Terminal API %s', async (_, terminal) => {
    sources(terminal, priced('100000000', '5263158'));
    expect(await impact()).toBe(501n);
    expect(asked.filter((a) => a.startsWith('jupiter'))).toEqual([`jupiter ${WHOLE}`, 'jupiter 50000']);
  });

  it('fails when neither source can price the sale', async () => {
    sources(refused);
    await expect(impact()).rejects.toMatchObject({ status: 500, code: 'REFUSED' });
    upstream.mockRejectedValue(new TypeError('offline'));
    await expect(impact()).rejects.toMatchObject({ status: 0, code: 'NO_ANSWER' });
  });

  // The bodies of refusals of Jupiter recorded on 01.01.2027.
  const jupiterRefuses = (errorCode: string, status = 400) => Response.json({ error: 'refused', errorCode }, { status });
  const NO_BUYERS = ['ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT', 'NO_ROUTES_FOUND'];

  it.each(NO_BUYERS)('counts the price as gone when Jupiter answers %s to the whole volume', async (code) => {
    sources(refused, () => jupiterRefuses(code));
    expect(await impact()).toBe(10_000n);
    expect(asked).toEqual([`terminal ${WHOLE}`, `jupiter ${WHOLE}`]);
  });

  it.each(NO_BUYERS)('fails when Jupiter answers %s to the small part only', async (code) => {
    sources(refused, (amount) => (amount === String(WHOLE) ? '100000000' : jupiterRefuses(code)));
    await expect(impact()).rejects.toMatchObject({ status: 400, code });
  });

  it.each([
    ['a token it does not trade', () => jupiterRefuses('TOKEN_NOT_TRADABLE')],
    ['no known code', () => new Response('bad request', { status: 400 })],
    ['too many requests', () => jupiterRefuses('NO_ROUTES_FOUND', 429)],
    ['a server failure', () => jupiterRefuses('NO_ROUTES_FOUND', 503)],
  ])('fails when Jupiter refuses the whole volume with %s', async (_, answer) => {
    sources(refused, answer);
    await expect(impact()).rejects.toMatchObject({ code: 'REFUSED' });
  });

  it('finds no impact in a volume worth less than the small part', async () => {
    sources(() => '4000000');
    expect(await impact()).toBe(0n);
    expect(asked).toEqual([`terminal ${WHOLE}`]);
  });

  it('asks nothing about an empty volume', async () => {
    sources(refused);
    expect(await impact(0n)).toBe(0n);
    expect(asked).toEqual([]);
  });
});
