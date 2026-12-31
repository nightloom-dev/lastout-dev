import { cards, ledger, payouts, trades, users } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { eq } from 'drizzle-orm';
import { beforeEach, expect, test, vi } from 'vitest';
import { getDb } from '../shared/db';
import { route } from '../shared/http';
import { returnCardPayouts, settleTopup } from '../shared/payouts';
import { sessionCookie } from '../shared/session';
import { earnings, requestPayout } from './index';

const card = (id: string, over: Partial<typeof cards.$inferInsert> = {}) => ({ id, owner: 'w', mode: 'live', type: 'online', status: 'active', ...over }) as const;
const pay = (cardId = 'pp_1', wallet = 'w') => route(requestPayout)(
  new Request('http://x/api/me/payout', { method: 'POST', body: JSON.stringify({ cardId }), headers: { cookie: sessionCookie(wallet) } }));
const credit = (amount: bigint, ref = 's1', wallet = 'w') => getDb().insert(ledger).values({ wallet, amount, kind: 'fee_share', ref });
const balance = async () => (await getDb().select().from(ledger)).reduce((n, r) => n + r.amount, 0n);
const code = async (res: Response) => [res.status, (await res.json()).error?.code];

describeDb('ledger', () => {
  beforeEach(async () => {
    vi.stubEnv('SESSION_SECRET', 'test-secret-of-at-least-32-characters');
    const { db } = await testDb();
    Object.assign(globalThis, { lastoutDb: db });
    await db.insert(users).values([{ wallet: 'w' }, { wallet: 'other' }]);
    await db.insert(cards).values(card('pp_1'));
  });

  test('two requests at once pay the balance out once', async () => {
    await credit(5_209_999n);
    const answers = await Promise.all([pay(), pay(), pay()]);
    expect(answers.map((r) => r.status).sort()).toEqual([202, 409, 409]);
    expect(await getDb().select().from(payouts)).toMatchObject([{ wallet: 'w', cardId: 'pp_1', amount: 5_200_000n, status: 'created' }]);
    expect(await balance()).toBe(9_999n);
  });

  test('keeps the minimum of each card', async () => {
    await credit(4_999_999n);
    expect(await code(await pay())).toEqual([409, 'PAYOUT_TOO_SMALL']);
    await credit(4_990_001n, 's2'); // $9.99 now
    await getDb().update(cards).set({ type: 'standard', activationPending: true });
    expect(await code(await pay())).toEqual([409, 'PAYOUT_TOO_SMALL']);
    await getDb().update(cards).set({ activationPending: false });
    expect((await pay()).status).toBe(202);
  });

  test('pays only to the own live card that works, and only a signed-in wallet', async () => {
    await credit(20_000_000n);
    await credit(20_000_000n, 's2', 'other');
    await getDb().insert(cards).values([card('box', { mode: 'sandbox' }), card('dead', { status: 'failed' })]);
    expect(await code(await pay('pp_1', 'other'))).toEqual([404, 'CARD_NOT_FOUND']);
    for (const id of ['box', 'dead', 'none']) expect(await code(await pay(id))).toEqual([404, 'CARD_NOT_FOUND']);
    expect((await route(requestPayout)(new Request('http://x', { method: 'POST' }))).status).toBe(401);
    expect(await getDb().select().from(payouts)).toEqual([]);
  });

  test('a repeated webhook changes nothing, and a failed top-up returns the money once', async () => {
    const settle = (ok: boolean, amount?: bigint) => getDb().transaction((tx) => settleTopup(tx, { cardId: 'pp_1', ok, amount }));
    const sent = () => getDb().update(payouts).set({ status: 'processing' }).where(eq(payouts.status, 'created'));
    await credit(6_000_000n);
    await pay();
    await sent();
    await settle(true, 1n); // the amount of some other top-up
    expect((await getDb().select().from(payouts))[0]!.status).toBe('processing');
    await Promise.all([settle(false), settle(false)]);
    await settle(true);
    expect([(await getDb().select().from(payouts))[0]!.status, await balance()]).toEqual(['failed', 6_000_000n]);

    await pay();
    await sent();
    await settle(true, 6_000_000n);
    await settle(false);
    expect([(await getDb().select().from(payouts)).map((p) => p.status).sort(), await balance()]).toEqual([['completed', 'failed'], 0n]);
  });

  test('a cancelled card gives every payout back, once', async () => {
    await credit(6_000_000n);
    await pay();
    await getDb().update(payouts).set({ status: 'processing' });
    await getDb().transaction((tx) => settleTopup(tx, { cardId: 'pp_1', ok: true }));
    for (let i = 0; i < 2; i++) await getDb().transaction((tx) => returnCardPayouts(tx, 'pp_1'));
    expect(await balance()).toBe(6_000_000n);
  });

  test('earnings show the own balance with the transactions behind it', async () => {
    await getDb().insert(trades).values({ signature: 's1', pda: 'v', wallet: 'p', role: 'passenger', side: 'buy', status: 'confirmed', partnerFee: 10_000n, blockTime: new Date(0) });
    await credit(8_000n);
    await credit(1n, 's2', 'other');
    const res = await route(earnings)(new Request('http://x', { headers: { cookie: sessionCookie('w') } }));
    expect(await res.json()).toEqual({
      balance: '8000', payouts: [], cards: [{ id: 'pp_1', type: 'online', last4: null, minimum: '5000000' }],
      shares: [{ signature: 's1', amount: '8000', fee: '10000', pda: 'v', at: '1970-01-01T00:00:00.000Z' }],
    });
  });
});
