import type { TradeView } from '@lastout/core';
import { describe, expect, it } from 'vitest';
import { crewOf, hornCall, lockEnd, sceneOf, tabTitle } from './scene';
import { at, now, voyage } from './voyage.fixture';

const mint = { decimals: 5, multiplier: 1 };
const ms = (secs: number) => now + secs * 1000;
let n = 0;
const trade = (wallet: string, side: 'buy' | 'sell', secs: number, tokens: number, usdc: number, role: TradeView['role'] = 'passenger'): TradeView => ({
  signature: `s${n++}`, wallet, role, side, tokenAmount: String(tokens * 1e5), usdcAmount: String(usdc * 1e6), at: at(secs),
});
const facts = { voyage, trades: [] as TradeView[], candles: [], mint, now };

describe('the voyage as the stage draws it', () => {
  it('maps the times to ms and leaves out what is not known', () => {
    const scene = sceneOf({ ...facts, candles: [{ t: 1_700_000_000, o: 1, h: 3, l: 1, c: 2 }] });
    expect(scene).toMatchObject({
      address: 'PdaOne', frame: 300_000, paid: null, you: null, hornAt: null, end: null, headstart: 60,
      openedAt: ms(-600), autoHornAt: ms(3600), candles: [{ t: 1_700_000_000_000, o: 1, h: 3, l: 1, c: 2 }],
    });
    expect(sceneOf({ ...facts, voyage: { ...voyage, entryPrice: '0.5' } }).paid).toBe(0.5);
  });

  it('gives a seat to every boarding of a passenger, with more windows for more money, and none to the captain', () => {
    const trades = [trade('Cap', 'buy', -600, 100, 50, 'captain'), trade('A', 'buy', -500, 10, 5), trade('B', 'buy', -400, 1, 0.5), trade('A', 'buy', -300, 40, 20)];
    expect(sceneOf({ ...facts, trades }).seats).toEqual([
      { wallet: 'A', places: 1, at: ms(-500) }, { wallet: 'B', places: 1, at: ms(-400) }, { wallet: 'A', places: 4, at: ms(-300) },
    ]);
  });

  it('empties the seats of the seller from the oldest on, and a seat sold in part stays taken', () => {
    const trades = [trade('A', 'buy', -500, 10, 5), trade('B', 'buy', -450, 10, 5), trade('A', 'buy', -400, 10, 5), trade('A', 'sell', -100, 15, 9)];
    const { seats } = sceneOf({ ...facts, trades });
    expect(seats.map((s) => s.out?.at)).toEqual([ms(-100), undefined, undefined]);
  });

  it('knows the average price of the visitor only while they are aboard and the mint is read', () => {
    const trades = [trade('A', 'buy', -500, 10, 5), trade('A', 'buy', -400, 10, 15)];
    expect(sceneOf({ ...facts, trades, wallet: 'A' }).you).toEqual({ at: ms(-500), price: 1 });
    expect(sceneOf({ ...facts, trades, wallet: 'A', mint: { decimals: 5, multiplier: 2 } }).you?.price).toBe(0.5);
    expect(sceneOf({ ...facts, trades, wallet: 'A', mint: undefined }).you).toBeNull();
    expect(sceneOf({ ...facts, trades, wallet: 'B' }).you).toBeNull();
    expect(sceneOf({ ...facts, trades: [...trades, trade('A', 'sell', -10, 20, 9)], wallet: 'A' }).you).toBeNull();
  });

  it('takes the horn from the row, or from its own hour once that has come', () => {
    expect(sceneOf({ ...facts, voyage: { ...voyage, hornAt: at(-5) } }).hornAt).toBe(ms(-5));
    expect(sceneOf({ ...facts, voyage: { ...voyage, autoHornAt: at(-3) } }).hornAt).toBe(ms(-3));
    expect(lockEnd({ ...voyage, hornAt: at(-5) })).toBe(ms(55));
  });

  it('tells a captain who sold from one who kept the coins', () => {
    const closed = { ...voyage, hornAt: at(-500), closedAt: at(-5) };
    expect(sceneOf({ ...facts, voyage: closed }).end).toEqual({ at: ms(-5), kept: true });
    expect(sceneOf({ ...facts, voyage: closed, trades: [trade('Cap', 'sell', -5, 1, 1, 'captain')] }).end).toEqual({ at: ms(-5), kept: false });
  });
});

describe('the night', () => {
  it('counts who was aboard at the horn, who still is, and at what price the others left', () => {
    const trades = [
      trade('Early', 'buy', -500, 10, 5), trade('A', 'buy', -400, 10, 5), trade('B', 'buy', -300, 10, 5),
      trade('Early', 'sell', -100, 10, 5), trade('A', 'sell', -20, 10, 8),
    ];
    const scene = sceneOf({ ...facts, trades, voyage: { ...voyage, hornAt: at(-30) } });
    expect(crewOf(scene, trades, mint)).toEqual({ aboard: 2, left: 1, exits: [{ wallet: 'A', at: ms(-20), price: 0.8 }] });
    expect(crewOf(scene, trades).exits[0]!.price).toBeNull();
  });

  it('is called out at 60, 30 and 10 seconds and at the end, but never at a mark that is most of the head start', () => {
    expect(hornCall('BONK', 300, 290_000)).toBe('The crew has 5 minutes to leave the BONK ship.');
    expect(hornCall('BONK', 300, 60_000)).toBe('1 minute left to leave the BONK ship.');
    expect(hornCall('BONK', 60, 45_000)).toBe('The crew has 1 minute to leave the BONK ship.');
    expect(hornCall('BONK', 60, 30_000)).toBe('30 seconds left to leave the BONK ship.');
    expect(hornCall('BONK', 60, 9_000)).toBe('10 seconds left to leave the BONK ship.');
    expect(hornCall('BONK', 60, 0)).toBe('Time is up. The BONK captain can sell now.');
  });

  it('puts the countdown first in the title of the tab', () => {
    expect(tabTitle('BONK', 42_000, 'LastOut')).toBe('0:42 to leave BONK · LastOut');
    expect(tabTitle('BONK', 0, 'LastOut')).toBe('The captain can sell BONK · LastOut');
  });
});
