import { USDC_MINT, type BuildOutput } from '@lastout/core';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readHoldings, tokens, type Mint } from './chain';
import { Chart, placeMarks } from './chart';
import { afterHorn, startClock, watchVoyage } from './live';
import { exitSale, keepExitReady, prepareExit, sendTrade, toMicroUsdc, type Order, type Ready } from './trade';
import { countdown, hornedAt, isBoardingOpen, phaseOf, tradeState } from './view';
import { at, now, voyage } from './voyage.fixture';
import { capacityText } from './voyage-screen';

const built: BuildOutput = {
  transaction: '', fingerprint: 'f', quote: { amountIn: '1', amountOut: '1', minAmountOut: '1', feeOut: '0', partnerFee: '0' },
};

class Source {
  static readonly CLOSED = 2;
  static last: Source;
  readyState = 0;
  onerror = () => {};
  onopen = () => {};
  onmessage: (message: { data: string }) => void = () => {};
  close = vi.fn();
  constructor(readonly url: string) {
    Source.last = this;
  }
  send(event: object) {
    this.onmessage({ data: JSON.stringify(event) });
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now });
  vi.stubGlobal('EventSource', Source);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('timer', () => {
  it('runs by the time of the chain, not by the clock of the browser', () => {
    const seen: string[] = [];
    const stop = startClock(-30_000, (t) => seen.push(countdown({ ...voyage, hornAt: at(-60) }, t)));
    vi.advanceTimersByTime(30_000);
    stop();
    vi.advanceTimersByTime(5_000);
    expect(seen[0]).toBe('Captain unlocks in 0m 30s');
    expect(seen.at(-1)).toBe('The captain can leave');
    expect(seen).toHaveLength(31);
  });
});

describe('events of the voyage', () => {
  it('reads the voyage again on every connection', () => {
    const reread = vi.fn();
    const balances = vi.fn();
    const stop = watchVoyage('PdaOne', { reread, balances, holders: () => [], horn: () => {} });
    expect(Source.last.url).toBe('/api/stream?pda=PdaOne');
    Source.last.onopen();
    Source.last.onopen();
    expect(reread).toHaveBeenCalledTimes(2);
    expect(balances).toHaveBeenCalledTimes(2);
    stop();
    expect(Source.last.close).toHaveBeenCalled();
  });

  it('reads the balances again when a shown wallet trades or the lock changes, not on the trades of others', () => {
    const balances = vi.fn();
    let holders = ['Own', 'Captain'];
    watchVoyage('PdaOne', { reread: () => {}, balances, holders: () => holders, horn: () => {} });
    const trade = (wallet: string) => Source.last.send({ type: 'trade', pda: 'PdaOne', wallet, side: 'buy', usdc: '1', at: at(1) });
    Source.last.send({ type: 'capacity', pda: 'PdaOne', impactBps: 10, boardingOpen: true });
    trade('Stranger');
    expect(balances).not.toHaveBeenCalled();
    trade('Own');
    trade('Captain');
    expect(balances).toHaveBeenCalledTimes(2);
    Source.last.send({ type: 'stake_added', pda: 'PdaOne', amount: '1', at: at(2) });
    Source.last.send({ type: 'captain_exited', pda: 'PdaOne', at: at(3) });
    expect(balances).toHaveBeenCalledTimes(4);
    holders = ['Stranger', 'Captain'];
    trade('Stranger');
    expect(balances).toHaveBeenCalledTimes(5);
  });

  it('opens a new stream after the browser gives up, and none after a break it repairs itself', () => {
    const stop = watchVoyage('PdaOne', { reread: () => {}, balances: () => {}, holders: () => [], horn: () => {} });
    const first = Source.last;
    first.onerror();
    vi.advanceTimersByTime(10_000);
    expect(Source.last).toBe(first);

    first.readyState = Source.CLOSED;
    first.onerror();
    vi.advanceTimersByTime(2_000);
    const second = Source.last;
    expect(second).not.toBe(first);
    expect(second.url).toBe('/api/stream?pda=PdaOne');

    second.readyState = Source.CLOSED;
    second.onerror();
    stop();
    vi.advanceTimersByTime(10_000);
    expect(Source.last).toBe(second);
  });

  it('closes boarding on the horn even while the browser is behind the block', () => {
    let heard: string | undefined;
    const reread = vi.fn();
    watchVoyage('PdaOne', { reread, balances: () => {}, holders: () => [], horn: (time) => { heard = time; } });
    Source.last.onmessage({ data: 'not json' });
    Source.last.send({ type: 'horn', pda: 'Other', at: at(2), unlockAt: at(62), auto: false });
    expect(heard).toBeUndefined();
    expect(isBoardingOpen(voyage, now)).toBe(true);

    Source.last.send({ type: 'horn', pda: 'PdaOne', at: at(2), unlockAt: at(62), auto: false });
    const after = afterHorn(voyage, now, heard);
    expect(phaseOf(after.voyage, after.now)).toBe('horn');
    expect(isBoardingOpen(after.voyage, after.now)).toBe(false);
    expect(reread).toHaveBeenCalledTimes(1);
  });
});

describe('exit', () => {
  it('is built for the whole balance from the moment the horn is heard', async () => {
    const orders: unknown[] = [];
    vi.stubGlobal('fetch', async (path: string, init: { body: string }) => {
      orders.push([path, JSON.parse(init.body)]);
      return Response.json(built);
    });
    let heard: string | undefined;
    watchVoyage('PdaOne', { reread: () => {}, balances: () => {}, holders: () => [], horn: (time) => { heard = time; } });
    const prepare = () => {
      const seen = afterHorn(voyage, now, heard);
      const { leaving } = tradeState(seen.voyage, seen.now);
      return prepareExit({ leaving, wallet: 'W', held: '500', mint: 'Mint', pda: 'PdaOne' }, () => {});
    };
    expect(prepare()).toBeUndefined();

    Source.last.send({ type: 'horn', pda: 'PdaOne', at: at(0), unlockAt: at(60), auto: false });
    const stop = prepare();
    await vi.advanceTimersByTimeAsync(30_000);
    stop!();
    const sale = ['/api/trade/build', { side: 'sell', wallet: 'W', mint: 'Mint', amount: '500', pda: 'PdaOne', role: 'passenger' }];
    expect(orders).toEqual([sale, sale]);
  });

  it('is not prepared without a balance', () => {
    const order = { leaving: true, wallet: 'W', mint: 'Mint', pda: 'PdaOne' };
    expect(prepareExit({ ...order, held: '0' }, () => {})).toBeUndefined();
    expect(prepareExit(order, () => {})).toBeUndefined();
  });

  it('is built at once and again every 30 seconds until stopped', async () => {
    const build = vi.fn(async () => built);
    let sale: Ready | undefined;
    const stop = keepExitReady('500', build, (s) => { sale = s; });
    await vi.advanceTimersByTimeAsync(0);
    expect(sale).toEqual({ amount: '500', built, at: now });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(build).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sale!.at).toBe(now + 30_000);
    stop();
    expect(sale).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('uses the prepared sale without waiting, and builds the whole balance when it does not fit', async () => {
    const ready = { amount: '500', built, at: now };
    const read = vi.fn(async () => '700');
    const build = vi.fn(async () => built);
    expect(await exitSale(ready, '500', read, build)).toBe(ready);
    expect(read).not.toHaveBeenCalled();

    expect(await exitSale(ready, '700', read, build)).toEqual({ amount: '700', built });
    expect(build).toHaveBeenLastCalledWith('700');

    vi.advanceTimersByTime(46_000);
    await exitSale(ready, '700', read, build);
    expect(build).toHaveBeenCalledTimes(2);
  });

  it('falls back to a fresh prepared sale when the balance cannot be read, and refuses to sell nothing', async () => {
    const ready = { amount: '500', built, at: now };
    const down = async () => Promise.reject(new Error('down'));
    expect(await exitSale(ready, undefined, down, async () => built)).toBe(ready);
    await expect(exitSale(undefined, undefined, down, async () => built)).rejects.toThrow('down');
    await expect(exitSale(undefined, '500', async () => '0', async () => built)).rejects.toThrow('none of this token');
  });

  it('signs the transaction of the server and sends it with its fingerprint', async () => {
    const owner = Keypair.generate();
    const message = new TransactionMessage({
      payerKey: owner.publicKey, recentBlockhash: USDC_MINT,
      instructions: [SystemProgram.transfer({ fromPubkey: owner.publicKey, toPubkey: owner.publicKey, lamports: 1 })],
    }).compileToV0Message();
    const transaction = Buffer.from(new VersionedTransaction(message).serialize()).toString('base64');
    const calls: [string, Record<string, string>][] = [];
    vi.stubGlobal('fetch', async (path: string, init: { body: string }) => {
      calls.push([path, JSON.parse(init.body)]);
      return Response.json({ signature: 'Sig' });
    });
    const order: Order = { side: 'sell', wallet: owner.publicKey.toBase58(), mint: 'Mint', amount: '500' };
    const signature = await sendTrade({ ...built, transaction }, order, async (tx) => {
      tx.sign([owner]);
      return tx;
    });

    expect(signature).toBe('Sig');
    expect(calls.map(([path]) => path)).toEqual(['/api/trade/submit', '/api/voyages/sync']);
    const sent = VersionedTransaction.deserialize(Buffer.from(calls[0]![1].signedTransaction!, 'base64'));
    expect(sent.message.serialize()).toEqual(message.serialize());
    expect(sent.signatures[0]!.some((byte) => byte !== 0)).toBe(true);
    expect(calls[0]![1].fingerprint).toBe('f');
  });
});

describe('chain reads', () => {
  const mint: Mint = { address: USDC_MINT, program: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', decimals: 6, multiplier: 1 };
  const wallet = Keypair.generate().publicKey.toBase58();
  const account = (amount: string) => ({ lamports: 2_039_280, data: { parsed: { info: { tokenAmount: { amount } } } } });
  const node = (value: unknown[]) => vi.stubGlobal('fetch', async () => Response.json({ result: { value } }));
  const read = () => readHoldings(mint, wallet, wallet, wallet);

  it('names the rent of a token account only before the wallet has one', async () => {
    node([account('900'), null, null]);
    expect(await read()).toEqual({ vault: '900', captain: '0', own: '0', rent: 2_039_280 });
    node([account('900'), account('5'), account('7')]);
    expect(await read()).toEqual({ vault: '900', captain: '5', own: '7', rent: undefined });
  });

  it('shows base units, scaled for stocks', () => {
    expect(tokens('0', mint)).toBe('0');
    expect(tokens('1234500000', mint)).toBe('1,234.5');
    expect(tokens('1500000', { ...mint, multiplier: 2 })).toBe('3');
  });
});

describe('small figures of the screen', () => {
  it('marks the automatic horn too, and no horn after the captain has left', () => {
    expect(hornedAt(voyage, now)).toBeNull();
    expect(hornedAt({ ...voyage, autoHornAt: at(-10) }, now)).toBe(at(-10));
    expect(hornedAt({ ...voyage, hornAt: at(-20) }, now)).toBe(at(-20));
    expect(hornedAt({ ...voyage, autoHornAt: at(-10), closedAt: at(-30) }, now)).toBeNull();
  });

  it('reads an amount of USDC without floating point', () => {
    expect(toMicroUsdc('1')).toBe(1_000_000n);
    expect(toMicroUsdc('0.000001')).toBe(1n);
    for (const bad of ['', 'one', '-1', '1.0000001', '1e3']) expect(toMicroUsdc(bad)).toBeNull();
  });

  it('says the capacity in words', () => {
    expect(capacityText(null)).toBe('Not measured yet');
    expect(capacityText(200)).toContain('Room');
    expect(capacityText(201)).toContain('Tight');
    expect(capacityText(501)).toContain('Full');
    expect(capacityText(10_000)).toBe('✕ Full: the market would not take the whole crew selling at once right now');
  });

  it('puts a mark on its candle and drops those before the chart', () => {
    const candles = [{ t: now / 1000, o: 1, h: 1, l: 1, c: 1 }];
    expect(placeMarks([{ at: at(400), text: 'b' }, { at: at(-1), text: 'old' }, { at: at(10), text: 'a' }], candles))
      .toEqual([{ time: now / 1000, text: 'a' }, { time: now / 1000 + 300, text: 'b' }]);
  });

  it('names the chart without hiding the link the chart library puts inside it', () => {
    const html = renderToStaticMarkup(<Chart candles={[]} marks={[]} />);
    expect(html).toContain('role="group" aria-label="Price chart, 5 minute candles"');
    expect(html).not.toContain('role="img"');
  });
});
