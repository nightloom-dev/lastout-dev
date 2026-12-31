import { trades, users, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { expect, test } from 'vitest';
import { route } from '../shared/http';
import type { CaptainProfile, CaptainView } from './captains';
import { getCaptain, listCaptains } from './index';
import { captainMetrics } from './metrics';

const T = (min: number) => new Date(Date.UTC(2027, 0, 2, 12, min));
const voyage = (over: Partial<typeof voyages.$inferSelect> = {}): typeof voyages.$inferSelect => ({
  pda: 'v', voyageId: '1', captain: 'cap', mint: 'm', mode: 'blitz', initialAmount: '1000', totalStaked: '1000', headstartSecs: 60, createdAt: T(0),
  maxExpiryAt: T(60), autoHornAt: T(59), hornAt: T(10), closedAt: T(12), entryPrice: null, impactBps: null, boardingOpen: true, ...over,
});
let n = 0;
const trade = (wallet: string, side: 'buy' | 'sell', tokens: number, usdc: number, min: number, over: Partial<typeof trades.$inferSelect> = {}): typeof trades.$inferSelect => ({
  signature: `t${++n}`, pda: 'v', wallet, role: wallet === 'cap' ? 'captain' : 'passenger', side, status: 'confirmed',
  tokenAmount: String(tokens), usdcAmount: BigInt(usdc), partnerFee: 0n, blockTime: T(min), ...over,
});

test('matches a voyage counted by hand', () => {
  // a buys 100 for 100 and 100 for 300: the average is 2. Sells 100 for 260 after the horn: +60 on a cost of 200.
  // b buys 100 for 200 and sells everything for 150 before the horn: -50 on a cost of 200. Together +10 on 400.
  const rows = [
    trade('a', 'buy', 100, 100, 1), trade('a', 'buy', 100, 300, 2), trade('b', 'buy', 100, 200, 3), trade('b', 'sell', 100, 150, 5),
    trade('a', 'sell', 100, 260, 11), trade('cap', 'buy', 1000, 900, 0), trade('cap', 'sell', 1000, 2500, 12),
    trade('a', 'sell', 100, 9999, 11, { status: 'pending' }),
  ];
  const [log] = captainMetrics([voyage()], rows, T(20)).voyages;
  expect(log).toMatchObject({ crew: 2, crewRoiPercent: 2.5, exit: 'clean', skinPercent: null }); // the crew got 2.6 after the horn, the captain 2.5
  // The same open voyage: a still holds 100 next to the 1000 of the captain.
  expect(captainMetrics([voyage({ closedAt: null })], rows, T(20)).voyages[0]).toMatchObject({ exit: null, phase: 'unlocked', skinPercent: 90.9 });
});

test('weighs voyages by money and leaves unverified exits out of the rate', () => {
  const small = voyage({ pda: 'small' });
  const big = voyage({ pda: 'big' });
  const rows = [
    trade('a', 'buy', 10, 100, 1, { pda: 'small' }), trade('a', 'sell', 10, 200, 11, { pda: 'small' }), trade('cap', 'sell', 10, 300, 12, { pda: 'small' }),
    trade('a', 'buy', 10, 900, 1, { pda: 'big' }), trade('a', 'sell', 10, 900, 11, { pda: 'big' }),
  ];
  expect(captainMetrics([small, big], rows, T(20))).toMatchObject({
    crewRoiPercent: 10, cleanExitPercent: 0, verifiedExits: 1, closedVoyages: 2, isNew: true,
    voyages: [{ exit: 'not_clean' }, { exit: 'unverified' }],
  });
});

test('tokens brought from outside do not add profit', () => {
  const rows = [trade('a', 'buy', 100, 100, 1), trade('a', 'sell', 400, 400, 11)];
  expect(captainMetrics([voyage()], rows, T(20)).crewRoiPercent).toBe(0);
});

describeDb('captains', () => {
  test('a place needs three closed voyages; a profile opens by name and by wallet', async () => {
    const { db } = await testDb();
    Object.assign(globalThis, { lastoutDb: db });
    await db.insert(users).values({ wallet: 'cap', handle: 'ahab', isGenesis: true });
    await db.insert(voyages).values([
      ...['1', '2', '3'].map((pda) => voyage({ pda })), voyage({ pda: '4', captain: 'rookie', closedAt: null }),
    ]);
    await db.insert(trades).values([
      trade('a', 'buy', 10, 100, 1, { pda: '1' }), trade('a', 'sell', 10, 90, 11, { pda: '1' }),
      trade('a', 'buy', 10, 100, 1, { pda: '4' }), trade('a', 'sell', 10, 500, 11, { pda: '4' }),
    ]);
    const { captains } = await (await route(listCaptains)(new Request('http://x'))).json() as { captains: CaptainView[] };
    expect(captains.map((c) => [c.handle, c.place, c.isNew, c.crewRoiPercent])).toEqual([['ahab', 1, false, -10], [null, null, true, 400]]);
    const profile = async (h: string) => (await route(getCaptain)(new Request('http://x'), h)).json() as Promise<CaptainProfile>;
    expect(await profile('ahab')).toMatchObject({ wallet: 'cap', isGenesis: true, unlocked: [] });
    expect(await profile('rookie')).toMatchObject({ wallet: 'rookie', unlocked: [{ mint: 'm', amount: null }] });
    expect(await profile('nobody')).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});
