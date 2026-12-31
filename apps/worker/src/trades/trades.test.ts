import { USDC_MINT } from '@lastout/core';
import { ledger, payouts, trades, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { Keypair, type Connection } from '@solana/web3.js';
import { expect, onTestFinished, test, vi } from 'vitest';
import { startPayouts, startTrades } from './index';
import { sendPayout } from './payouts';
import { settleTrade } from './settle';

const [captain, passenger, feeWallet, mint] = Array.from({ length: 4 }, () => Keypair.generate().publicKey.toBase58()) as [string, string, string, string];
type Move = [owner: string, mint: string, before: string, after: string];

/** A transaction as the node returns it; only the parts that are read. An empty `before` is an account that did not exist. */
const chainTx = (signer: string, moves: Move[], err: unknown = null) => {
  const side = (i: 2 | 3) => moves.filter((m) => m[i]).map((m) => ({ owner: m[0], mint: m[1], uiTokenAmount: { amount: m[i], decimals: m[1] === USDC_MINT ? 6 : 5 } }));
  return {
    blockTime: 1_798_900_000, meta: { err, preTokenBalances: side(2), postTokenBalances: side(3) },
    transaction: { message: { header: { numRequiredSignatures: 1 }, staticAccountKeys: [signer, feeWallet, captain].map((k) => ({ toBase58: () => k })) } },
  };
};
const buy = (wallet: string, fee = '10007'): Move[] => [
  [wallet, mint, '', '4700000'], [wallet, USDC_MINT, '5000000', '4000000'], [feeWallet, USDC_MINT, '100', String(100 + Number(fee))],
];

describeDb('trades', () => {
  const setup = async (tx: unknown, trade: Partial<typeof trades.$inferInsert> = {}) => {
    const { db } = await testDb();
    const row = { signature: 's', pda: 'v', wallet: passenger, role: 'passenger', side: 'buy', ...trade } as const;
    await db.insert(trades).values(row);
    const addVoyage = () => db.insert(voyages).values({
      pda: 'v', voyageId: '1', captain, mint, mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 60,
      createdAt: new Date(), maxExpiryAt: new Date(), autoHornAt: new Date(),
    });
    const rpc = { getTransaction: vi.fn(async () => tx) } as unknown as Connection;
    const settle = async () => settleTrade(db, rpc, feeWallet, (await db.select().from(trades))[0]!);
    return { db, rpc, addVoyage, settle, trade: async () => (await db.select().from(trades))[0], shares: () => db.select().from(ledger) };
  };

  test('credits 80% of what reached the fee wallet, rounded down, once', async () => {
    const { db, addVoyage, settle, trade, shares, rpc } = await setup(chainTx(passenger, buy(passenger)));
    await addVoyage();
    const [row] = await db.select().from(trades);
    await Promise.all([1, 2, 3].map(() => settleTrade(db, rpc, feeWallet, row!)));
    await settle();
    expect(await trade()).toMatchObject({ status: 'confirmed', tokenAmount: '4700000', usdcAmount: 1_000_000n, partnerFee: 10_007n });
    expect(await shares()).toMatchObject([{ wallet: captain, amount: 8_005n, kind: 'fee_share', ref: 's' }]);
  });

  test('a sell is read the other way round', async () => {
    const { addVoyage, settle, trade } = await setup(
      chainTx(passenger, [[passenger, mint, '4700000', '0'], [passenger, USDC_MINT, '', '990000'], [feeWallet, USDC_MINT, '0', '10000']]), { side: 'sell' });
    await addVoyage();
    await settle();
    expect(await trade()).toMatchObject({ status: 'confirmed', tokenAmount: '4700000', usdcAmount: 990_000n, partnerFee: 10_000n });
  });

  test('the captain earns nothing on the own trade, even under another role, and sets the entry price', async () => {
    const { db, addVoyage, settle, shares } = await setup(chainTx(captain, buy(captain)), { wallet: captain, role: 'passenger' });
    expect(await settle()).toBe(false); // the purchase comes before the voyage
    await addVoyage();
    expect(await settle()).toBe(true);
    expect(await shares()).toEqual([]);
    expect(Number((await db.select().from(voyages))[0]!.entryPrice)).toBeCloseTo(1 / 47, 12); // $1 for 47 tokens
  });

  test.each([
    ['a failed transaction', chainTx(passenger, buy(passenger), {})],
    ['a trade signed by someone else', chainTx(captain, buy(passenger))],
    ['a transaction without the token', chainTx(passenger, buy(passenger).slice(1))],
    ['a sell reported as a buy', chainTx(passenger, [[passenger, mint, '5', '0'], [passenger, USDC_MINT, '0', '5'], [feeWallet, USDC_MINT, '0', '9']])],
  ])('%s brings nothing', async (_, tx) => {
    const { addVoyage, settle, trade, shares } = await setup(tx);
    await addVoyage();
    await settle();
    expect(await trade()).toMatchObject({ status: 'failed', usdcAmount: null });
    expect(await shares()).toEqual([]);
  });

  test('the loop finds pending trades itself', async () => {
    const { db, rpc, addVoyage, trade } = await setup(chainTx(passenger, buy(passenger)));
    await addVoyage();
    onTestFinished(startTrades({ db, rpc, feeWallet }));
    await vi.waitFor(async () => expect((await trade())!.status).toBe('confirmed'));
  });
});

/** Loads a card once per key, like the Cards API, and can lose the answer after the work is done. */
class FakeApi {
  loaded = new Map<string, bigint>();
  keys: string[] = [];
  loseAnswers = 0;
  refuse?: { status: number; code: string };
  topup = async (_: string, amount: bigint, key: string) => {
    this.keys.push(key);
    if (this.refuse) throw Object.assign(new Error('refused'), this.refuse);
    this.loaded.set(key, amount);
    if (this.loseAnswers-- > 0) throw Object.assign(new Error('timeout'), { status: 0, code: 'NO_ANSWER' });
    return { status: 'processing' };
  };
}

describeDb('payouts', () => {
  const setup = async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { db, pool, url } = await testDb();
    const [payout] = await db.insert(payouts).values({ wallet: captain, cardId: 'pp_1', amount: 5_000_000n }).returning();
    await db.insert(ledger).values({ wallet: captain, amount: -5_000_000n, kind: 'payout', ref: payout!.id });
    const read = async () => (await db.select().from(payouts))[0]!;
    const api = new FakeApi();
    return { db, pool, url, api, read, send: async () => sendPayout(db, api.topup, await read()), key: `payout-${payout!.id}` };
  };

  test('a payout left by a crash before or during the call is sent again with the same key', async () => {
    const { db, url, api, read, key } = await setup();
    api.loseAnswers = 1;
    await sendPayout(db, api.topup, await read()); // the card is loaded, but the process never learns it
    expect((await read()).status).toBe('created');
    // A new process finds the row and repeats the call.
    onTestFinished(startPayouts({ db, topup: api.topup, databaseUrl: url }));
    await vi.waitFor(async () => expect((await read()).status).toBe('processing'));
    expect(api.keys).toEqual([key, key]);
    expect([...api.loaded]).toEqual([[key, 5_000_000n]]);
  });

  test('a new payout is sent as soon as it is announced', async () => {
    const { db, pool, url, api, read } = await setup();
    await db.update(payouts).set({ status: 'completed' });
    onTestFinished(startPayouts({ db, topup: api.topup, databaseUrl: url }));
    await new Promise((r) => setTimeout(r, 300));
    await db.update(payouts).set({ status: 'created' });
    await pool.query(`select pg_notify('payout', 'x')`);
    await vi.waitFor(async () => expect((await read()).status).toBe('processing'), 2000);
  });

  test('without money on our side the payout waits and then goes with the same key', async () => {
    const { api, read, send, key } = await setup();
    api.refuse = { status: 402, code: 'INSUFFICIENT_BALANCE' };
    await send();
    expect((await read()).status).toBe('no_funds');
    api.refuse = undefined;
    await send();
    expect([(await read()).status, api.keys]).toEqual(['processing', [key, key]]);
  });

  test('a final refusal returns the money once; an unclear one does not', async () => {
    const { db, api, read, send } = await setup();
    for (const refuse of [{ status: 500, code: 'INTERNAL' }, { status: 502, code: 'TOPUP_FAILED' }, { status: 429, code: 'RATE_LIMITED' }]) {
      api.refuse = refuse;
      await send();
      expect((await read()).status).toBe('created');
    }
    const before = await read();
    api.refuse = { status: 404, code: 'CARD_NOT_FOUND' };
    await Promise.all([sendPayout(db, api.topup, before), sendPayout(db, api.topup, before)]);
    expect((await read()).status).toBe('failed');
    expect((await db.select().from(ledger)).reduce((n, r) => n + r.amount, 0n)).toBe(0n);
  });

  test('a payout to a closed card comes back instead of waiting forever', async () => {
    const { db, api, read, send } = await setup();
    api.refuse = { status: 409, code: 'CARD_NOT_READY' };
    await send();
    expect((await read()).status).toBe('failed');
    expect((await db.select().from(ledger)).reduce((n, r) => n + r.amount, 0n)).toBe(0n);
  });

  test('a late answer does not undo what the webhook has finished', async () => {
    const { db, api, read } = await setup();
    const before = await read();
    await db.update(payouts).set({ status: 'completed' });
    await sendPayout(db, api.topup, before);
    expect((await read()).status).toBe('completed');
  });
});
