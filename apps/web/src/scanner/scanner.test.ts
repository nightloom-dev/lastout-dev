import { USDC_MINT } from '@lastout/core';
import { scans } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { Keypair, type VersionedTransactionResponse } from '@solana/web3.js';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, onTestFinished, test, vi } from 'vitest';
import { route } from '../shared/http';
import { analyze, changeAfter, matchTrades, readSwaps, type Swap } from './analyze';
import { getScan, startScan } from './index';

const wallet = Keypair.generate().publicKey.toBase58();
type Move = [mint: string, before: string, after: string];
const raw = (at: number, moves: Move[], sol = 0) => ({
  blockTime: at,
  meta: {
    err: null, fee: 5000, preBalances: [1e9], postBalances: [1e9 + sol - 5000],
    preTokenBalances: moves.map(([mint, amount]) => ({ owner: wallet, mint, uiTokenAmount: { amount } })),
    postTokenBalances: moves.map(([mint, , amount]) => ({ owner: wallet, mint, uiTokenAmount: { amount } })),
  },
  transaction: { message: { staticAccountKeys: [{ toBase58: () => wallet }] } },
}) as unknown as VersionedTransactionResponse;

test('finds trades for USDC, SOL and another token, and leaves transfers out', () => {
  const swaps = (moves: Move[], sol?: number) => readSwaps(raw(1, moves, sol), wallet).map((s) => [s.mint, s.side, s.amount]);
  expect(swaps([['A', '0', '7'], [USDC_MINT, '9', '1']])).toEqual([['A', 'buy', 7n]]);
  expect(swaps([['A', '7', '0']], 50_000_000)).toEqual([['A', 'sell', 7n]]);
  expect(swaps([['A', '7', '0'], ['B', '0', '3']])).toEqual([['A', 'sell', 7n], ['B', 'buy', 3n]]);
  expect(swaps([['A', '7', '0']])).toEqual([]); // sent to someone
  expect(swaps([['A', '0', '7']], -2_039_280)).toEqual([]); // received, only the rent was paid
});

test('sells the first purchase first and closes it when it is sold', () => {
  const s = (side: Swap['side'], amount: bigint, at: number): Swap => ({ mint: 'A', side, amount, at });
  expect(matchTrades([s('buy', 100n, 0), s('buy', 100n, 50), s('sell', 60n, 100), s('sell', 90n, 200), s('sell', 50n, 300)]).holds).toEqual([200, 250]);
  expect(matchTrades([s('sell', 5n, 1)]).holds).toEqual([]); // bought before the history begins
  expect(matchTrades([s('buy', 1000n, 0), s('sell', 995n, 10)]).holds).toEqual([10]);
});

test('compares the minute of the exit with the minute 120 seconds later', () => {
  const candles = [{ t: 600, c: 2 }, { t: 660, c: 3 }, { t: 720, c: 1 }];
  expect(changeAfter(630, candles)).toBe(-50);
  expect(changeAfter(700, candles)).toBeNull();
});

test('sums up a wallet and counts what it could not compare', async () => {
  const txs = [
    raw(600, [['A', '0', '10'], [USDC_MINT, '9', '0']]), raw(660, [['A', '10', '0'], [USDC_MINT, '0', '9']]),
    raw(600, [['B', '0', '10'], [USDC_MINT, '9', '0']]), raw(4200, [['B', '10', '0'], [USDC_MINT, '0', '9']]),
  ];
  const candles = async (mint: string) => { if (mint === 'B') throw new Error('429'); return [{ t: 660, c: 4 }, { t: 780, c: 3 }]; };
  expect(await analyze(txs, wallet, candles)).toEqual({
    transactions: 4, trades: 4, closed: 2, medianHoldSecs: 1830, closedWithin5MinPercent: 50, compared: 1, withoutCandles: 1, fellAfterExit: 1, medianChangePercent: -25,
  });
});

/** A Solana node that answers each JSON-RPC method with what the test says. */
async function fakeNode(answer: (method: string) => object) {
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { id, method } = JSON.parse(body);
    res.setHeader('content-type', 'application/json').end(JSON.stringify({ jsonrpc: '2.0', id, ...answer(method) }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  onTestFinished(() => void server.close());
  vi.stubEnv('RPC_URL', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

describeDb('scan', () => {
  test('one scan for requests at once, then the stored result for a day', async () => {
    const { db } = await testDb();
    Object.assign(globalThis, { lastoutDb: db });
    const calls = vi.fn();
    let broken = true;
    await fakeNode(() => {
      calls();
      return broken ? { error: { code: -1, message: 'x' } } : { result: [] };
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const post = async () => (await route(startScan)(new Request('http://x/api/scan', { method: 'POST', body: JSON.stringify({ wallet }) }))).json();
    const get = async () => (await route(getScan)(new Request('http://x'), wallet)).json();
    expect((await get()).error.code).toBe('NOT_FOUND');
    expect((await post()).status).toBe('pending');
    await vi.waitFor(async () => expect((await get()).status).toBe('failed'));

    broken = false;
    calls.mockClear();
    await Promise.all([post(), post(), post()]);
    await vi.waitFor(async () => expect(await get()).toMatchObject({ status: 'done', result: { transactions: 0, medianHoldSecs: null } }));
    expect((await post()).status).toBe('done');
    expect(calls).toHaveBeenCalledTimes(1);

    await db.update(scans).set({ updatedAt: new Date(Date.now() - 25 * 3600_000) });
    expect((await post()).status).toBe('pending');
    await vi.waitFor(async () => expect((await get()).status).toBe('done'));
    const answers: string[] = [];
    for (let i = 0; i < 5; i++) {
      await db.update(scans).set({ status: 'failed' });
      answers.push((await post()).error?.code);
      // A scan that started writes its status later, over the 'failed' that the next turn sets.
      await vi.waitFor(async () => expect((await get()).status).not.toBe('pending'));
    }
    expect(answers.at(-1)).toBe('RATE_LIMITED');
  });

  test.each([
    ['prices the exit with the minute candles of the market', () => Response.json({ candles: [600, 720].map((t) => ({ t, o: 1, h: 4, l: 1, c: t === 600 ? 4 : 3, v: 1 })) }), { compared: 1, withoutCandles: 0, medianChangePercent: -25 }],
    ['finishes without prices when the market limits us', () => Response.json({ error: { code: 'RATE_LIMITED' } }, { status: 429 }), { compared: 0, withoutCandles: 1 }],
  ])('%s', async (_, market, expected) => {
    Object.assign(globalThis, { lastoutDb: (await testDb()).db });
    const mint = Keypair.generate().publicKey.toBase58();
    const seller = Keypair.generate().publicKey.toBase58(); // a new one: the limit of scans is counted per address of the caller
    const balance = (m: string, amount: string) => ({ accountIndex: 0, owner: seller, mint: m, uiTokenAmount: { amount, decimals: 6, uiAmount: null } });
    const answers: Record<string, unknown> = {
      getSignaturesForAddress: [{ signature: 's1', slot: 1, err: null, memo: null }],
      getTransaction: {
        slot: 1, blockTime: 610, version: 'legacy',
        meta: {
          err: null, fee: 5000, preBalances: [9000], postBalances: [4000], innerInstructions: [],
          preTokenBalances: [balance(mint, '10'), balance(USDC_MINT, '0')], postTokenBalances: [balance(mint, '0'), balance(USDC_MINT, '9')],
        },
        transaction: { signatures: ['s1'], message: { accountKeys: [seller], header: { numRequiredSignatures: 1, numReadonlySignedAccounts: 0, numReadonlyUnsignedAccounts: 0 }, instructions: [], recentBlockhash: seller } },
      },
    };
    await fakeNode((method) => ({ result: answers[method] }));
    vi.stubEnv('VIBED_TERMINAL_KEY', 'pk_term_x');
    const asked = vi.fn<typeof fetch>(async () => market());
    vi.stubGlobal('fetch', asked); // the node client keeps the real one
    onTestFinished(() => void vi.unstubAllGlobals());

    await route(startScan)(new Request('http://x/api/scan', { method: 'POST', body: JSON.stringify({ wallet: seller }), headers: { 'fly-client-ip': seller } }));
    await vi.waitFor(async () => expect(await (await route(getScan)(new Request('http://x'), seller)).json()).toMatchObject({ status: 'done', result: { trades: 1, ...expected } }));
    expect(asked.mock.calls.map(([url]) => String(url))).toEqual([`https://vibed.cards/api/v1/terminal/tokens/${mint}/candles?tf=1m`]);
  });
});
