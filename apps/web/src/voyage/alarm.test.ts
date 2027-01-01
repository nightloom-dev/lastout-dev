import type { TradeView } from '@lastout/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alarmOf, hornedShips, seatInDollars, untilAnswered } from './alarm';
import { followEvents } from './live';
import { at, now, voyage } from './voyage.fixture';

const trade = (wallet: string, side: 'buy' | 'sell', tokens: number, usdc: number, role: TradeView['role'] = 'passenger'): TradeView => ({
  signature: `${wallet}${side}${tokens}`, wallet, role, side, tokenAmount: String(tokens * 1e5), usdcAmount: String(usdc * 1e6), at: at(-300),
});
/** The horn sounded so many seconds ago; the captain is held for 60. */
const ship = (pda: string, ago: number) => ({ ...voyage, pda, hornAt: at(-ago) });
const mine = [trade('Me', 'buy', 10, 5)];
const facts = { wallets: ['Me'], watching: null, now };

describe('the ships that sound the alarm', () => {
  it('are those with a horn, the automatic one too, until the captain has left', () => {
    const voyages = [voyage, ship('Horn', 10), { ...voyage, pda: 'Auto', autoHornAt: at(-5) }, ship('Unlocked', 90), { ...ship('Left', 90), closedAt: at(-1) }];
    expect(hornedShips(voyages, now).map((v) => v.pda)).toEqual(['Horn', 'Auto', 'Unlocked']);
  });

  it('warn only who has a seat, by any of their wallets', () => {
    const facing = { ...facts, voyages: [ship('A', 10)] };
    expect(alarmOf({ ...facing, crews: { A: mine } })?.voyage.pda).toBe('A');
    expect(alarmOf({ ...facing, crews: { A: mine }, wallets: ['Other', 'Me'] })?.voyage.pda).toBe('A');
    expect(alarmOf({ ...facing, crews: { A: mine }, wallets: ['Other'] })).toBeNull();
    expect(alarmOf({ ...facing, crews: {} })).toBeNull();
    expect(alarmOf({ ...facing, crews: { A: [trade('Me', 'buy', 10, 5, 'captain')] } })).toBeNull();
  });

  it('stop once the seat is sold, and count only what is left of one sold in part', () => {
    const facing = { ...facts, voyages: [ship('A', 10)] };
    expect(alarmOf({ ...facing, crews: { A: [...mine, trade('Me', 'sell', 10, 4)] } })).toBeNull();
    expect(alarmOf({ ...facing, crews: { A: [...mine, trade('Me', 'sell', 4, 2)] } })?.seat).toEqual({ paid: 3e6, units: 600_000n });
  });

  it('leave out the ship on the screen', () => {
    const facing = { ...facts, voyages: [ship('A', 10), ship('B', 5)], crews: { A: mine, B: mine } };
    expect(alarmOf({ ...facing, watching: 'A' })?.voyage.pda).toBe('B');
    expect(alarmOf({ ...facing, voyages: [ship('A', 10)], watching: 'A' })).toBeNull();
  });

  it('put the least time left first and the ones already unlocked last', () => {
    const facing = { ...facts, voyages: [ship('Late', 90), ship('Long', 5), ship('Short', 50)], crews: { Late: mine, Long: mine, Short: mine } };
    expect(alarmOf(facing)?.voyage.pda).toBe('Short');
    expect(alarmOf({ ...facing, voyages: [ship('Late', 90)] })?.voyage.pda).toBe('Late');
  });
});

describe('what the seat is worth', () => {
  const seat = { paid: 3e6, units: 600_000n };
  it('follows the market and the multiplier of the token', () => {
    expect(seatInDollars(seat, 0.5, { decimals: 5, multiplier: 2 })).toEqual({ paid: 3, worth: 6 });
  });
  it('is not said without a price or the decimals', () => {
    expect(seatInDollars(seat, null, { decimals: 5, multiplier: 1 })).toBeUndefined();
    expect(seatInDollars(seat, 0.5, undefined)).toBeUndefined();
  });
});

describe('a reading that fails', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('is asked for again until it is answered, and then no more', async () => {
    const ask = vi.fn<() => Promise<number>>().mockRejectedValueOnce(new Error('RPC')).mockResolvedValue(5);
    const told: number[] = [];
    untilAnswered(ask, (n) => told.push(n));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(ask).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(told).toEqual([5]);
  });

  it('is given up when nobody waits for it any more', async () => {
    const ask = vi.fn<() => Promise<number>>().mockRejectedValue(new Error('RPC'));
    const stop = untilAnswered(ask, () => {});
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('the stream of events', () => {
  class Source {
    static readonly CLOSED = 2;
    static all: Source[] = [];
    readyState = 0;
    onerror = () => {};
    onopen = () => {};
    onmessage: (message: { data: string }) => void = () => {};
    close = vi.fn();
    constructor(readonly url: string) {
      Source.all.push(this);
    }
  }
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('EventSource', Source);
    Source.all = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('passes on what it understands and opens again after the browser gave up', () => {
    const on = { opened: vi.fn(), event: vi.fn() };
    const stop = followEvents('/api/stream', on);
    const [first] = Source.all;
    first!.onopen();
    first!.onmessage({ data: 'not json' });
    first!.onmessage({ data: '{"type":"unknown"}' });
    expect(on.event).not.toHaveBeenCalled();
    first!.onmessage({ data: JSON.stringify({ type: 'horn', pda: 'A', at: at(0), unlockAt: at(60), auto: false }) });
    expect(on.event).toHaveBeenCalledWith(expect.objectContaining({ type: 'horn', pda: 'A' }));

    first!.onerror();
    vi.advanceTimersByTime(10_000);
    expect(Source.all).toHaveLength(1);
    first!.readyState = Source.CLOSED;
    first!.onerror();
    vi.advanceTimersByTime(10_000);
    expect(Source.all).toHaveLength(2);
    Source.all[1]!.onopen();
    expect(on.opened).toHaveBeenCalledTimes(2);

    Source.all[1]!.readyState = Source.CLOSED;
    Source.all[1]!.onerror();
    stop();
    vi.advanceTimersByTime(10_000);
    expect(Source.all).toHaveLength(2);
  });
});
