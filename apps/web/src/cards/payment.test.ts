import { cards } from '@lastout/core/db';
import { cardPaymentOutput } from '@lastout/core';
import { describeDb, testDb } from '@lastout/core/testing';
import { fakeCardsApi } from '@lastout/vibed/cards/testing';
import { randomUUID } from 'node:crypto';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { POST } from '../../app/api/cards/payment/route';
import { getDb } from '../shared/db';
import { sessionCookie } from '../shared/session';

let api: Awaited<ReturnType<typeof fakeCardsApi>>;
let wallet: string;
const pay = (cardId: string, maxPay: string, key: string = randomUUID(), who: string | null = wallet) => POST(new Request('http://x/api/cards/payment', {
  method: 'POST', body: JSON.stringify({ cardId, maxPay }), headers: { 'idempotency-key': key, ...(who && { cookie: sessionCookie(who) }) },
}));
const code = async (res: Response) => [res.status, (await res.json()).error?.code];

describeDb('card payment', () => {
  beforeEach(async () => {
    wallet = `w${randomUUID()}`; // the request limit counts by wallet and outlives a test
    api = await fakeCardsApi();
    onTestFinished(() => void api.close());
    const { db } = await testDb();
    Object.assign(globalThis, { lastoutDb: db });
    for (const [name, value] of Object.entries({ SESSION_SECRET: 'test-secret-of-at-least-32-characters', VIBED_API_URL: api.url, VIBED_LIVE_KEY: 'vbd_live_x' })) vi.stubEnv(name, value);
    const add = (id: string, over: Partial<typeof cards.$inferInsert> = {}) => {
      const row = { id, owner: wallet, mode: 'live', type: 'online', status: 'active', ...over } as const;
      api.cards.set(id, { id, status: row.status, type: row.type, wallet_method: 'none', balance_usd: 0, frozen: false, activation_pending: false, transactions: [] });
      return db.insert(cards).values(row);
    };
    await add('online');
    await add('foreign', { owner: 'other' });
    await add('box', { mode: 'sandbox' });
    await add('dead', { status: 'failed' });
  });

  test.each([0, 1, 3])('loads the most the sale can pay for with our fee of %i%%', async (fee) => {
    api.state.feePercent = fee;
    for (const max of [5_600_001n, 10_000_000n, 99_999_999n, 1_234_567_891n]) {
      const answer = cardPaymentOutput.parse(await (await pay('online', String(max))).json());
      expect(BigInt(answer.payAmount) <= max).toBe(true);
      // Two cents more on the card would not fit any more.
      expect((Number(answer.cardAmount) + 20_000) * (1.038 + fee / 100) + 100_000).toBeGreaterThan(Number(max));
      expect(api.state.payments.at(-1)).toMatchObject({ card: 'online', amount: Number(answer.cardAmount) / 1e6, pay: Number(answer.payAmount) / 1e6 });
    }
  });

  test('repeats, also at the same time and after a lost answer, end at one payment', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.state.dropAnswers = 1;
    expect((await pay('online', '20000000', 'key-12345')).status).toBe(502);
    const answers = await Promise.all([1, 2, 3].map(async () => (await pay('online', '20000000', 'key-12345')).json()));
    expect(new Set(answers.map((a) => a.id)).size).toBe(1);
    expect(new Set(api.state.payments.map((p) => p.key)).size).toBe(api.state.payments.length);
    // A smaller sale under the same key never gets a payment it cannot pay.
    expect(Number((await (await pay('online', '6000000', 'key-12345')).json()).payAmount)).toBeLessThanOrEqual(6_000_000);
    expect((await (await pay('online', '20000000', 'key-67890')).json()).id).not.toBe(answers[0].id);
  });

  test('pays only to the own live card of a signed-in wallet', async () => {
    expect(await code(await pay('online', '20000000', undefined, null))).toEqual([401, 'SIGN_IN_REQUIRED']);
    expect(await code(await pay('online', '20000000', undefined, 'other'))).toEqual([404, 'CARD_NOT_FOUND']);
    for (const [id, answer] of [['foreign', [404, 'CARD_NOT_FOUND']], ['none', [404, 'CARD_NOT_FOUND']], ['box', [403, 'LIVE_CARD_ONLY']], ['dead', [409, 'CARD_NOT_READY']]] as const) {
      expect(await code(await pay(id, '20000000'))).toEqual(answer);
    }
    expect(api.state.calls).toEqual([]);
  });

  test('refuses a small sale, a missing key and an address on another network', async () => {
    expect(await code(await pay('online', '5000000'))).toEqual([409, 'SALE_TOO_SMALL']);
    await getDb().update(cards).set({ type: 'standard', activationPending: true });
    expect(await code(await pay('online', '10000000'))).toEqual([409, 'SALE_TOO_SMALL']);
    expect(await code(await pay('online', '20000000', ''))).toEqual([400, 'BAD_REQUEST']);
    expect(await code(await pay('online', '-1'))).toEqual([400, 'BAD_REQUEST']);
    expect(api.state.payments).toEqual([]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.state.intercept = (_, path) => (path === '/payments' ? [200, { id: 'p', status: 'waiting', pay_amount: 10, pay_currency: 'USDC', pay_network: 'ethereum', pay_address: '0x0', amount_usd: 10, expires_at: '2030-01-01T00:00:00Z' }] : undefined);
    expect(await code(await pay('online', '20000000'))).toEqual([502, 'CARDS_UNAVAILABLE']);
  });
});
