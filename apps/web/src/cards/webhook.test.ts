import { cards, ledger, payouts, users, webhookEvents } from '@lastout/core/db';
import { listen } from '@lastout/core/listen';
import { describeDb, testDb } from '@lastout/core/testing';
import { FAKE_SECRETS, signedWebhook } from '@lastout/vibed/cards/testing';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { POST } from '../../app/api/webhooks/vibed/route';
import { getDb } from '../shared/db';

const SECRET = 'whsec';
let url: string;
const send = ({ body, signature }: ReturnType<typeof signedWebhook>) =>
  POST(new Request('http://x/api/webhooks/vibed', { method: 'POST', body, headers: { 'x-vibed-signature': signature } }));
const event = (type: string, data: object = {}, id = 'e1') => signedWebhook(SECRET, { id, type, data: { card_id: 'pp_1', ...data } });
const card = async () => (await getDb().select().from(cards))[0]!;
const payout = async () => (await getDb().select().from(payouts))[0]!.status;
const balance = async () => (await getDb().select().from(ledger)).reduce((n, r) => n + r.amount, 0n);

describeDb('card webhooks', () => {
  beforeEach(async () => {
    vi.stubEnv('VIBED_WEBHOOK_SECRET', SECRET);
    const made = await testDb();
    url = made.url;
    Object.assign(globalThis, { lastoutDb: made.db });
    await made.db.insert(users).values({ wallet: 'w' });
    await made.db.insert(cards).values({ id: 'pp_1', owner: 'w', mode: 'live', type: 'standard', status: 'issuing', activationPending: true });
    const [row] = await made.db.insert(payouts).values({ wallet: 'w', cardId: 'pp_1', amount: 10_000_000n, status: 'processing' }).returning();
    await made.db.insert(ledger).values([
      { wallet: 'w', amount: 10_000_000n, kind: 'fee_share', ref: 's' }, { wallet: 'w', amount: -10_000_000n, kind: 'payout', ref: row!.id },
    ]);
  });

  test('refuses a wrong signature and changes nothing', async () => {
    const good = event('topup.failed');
    for (const bad of [{ ...good, signature: '' }, { ...good, body: `${good.body} ` }, signedWebhook('other', { id: 'e1', type: 'card.failed', data: { card_id: 'pp_1' } })]) {
      expect((await send(bad)).status).toBe(401);
    }
    expect([await getDb().select().from(webhookEvents), await payout()]).toEqual([[], 'processing']);
  });

  test('copies of one event at once and later act once', async () => {
    const answers = await Promise.all([1, 2, 3].map(() => send(event('topup.failed', { amount_usd: 10 }))));
    expect(answers.map((r) => r.status)).toEqual([200, 200, 200]);
    // The same id must be skipped even when there is a new payout it could match.
    await getDb().insert(payouts).values({ wallet: 'w', cardId: 'pp_1', amount: 10_000_000n });
    await send(event('topup.failed', { amount_usd: 10 }));
    expect((await getDb().select().from(payouts)).map((p) => p.status).sort()).toEqual(['created', 'failed']);
    expect(await balance()).toBe(10_000_000n);
    expect(await getDb().select().from(webhookEvents)).toMatchObject([{ id: 'e1', type: 'topup.failed', cardId: 'pp_1', handledAt: expect.any(Date) }]);
  });

  test('completes a payout and follows the state of the card', async () => {
    await send(event('card.issued', { status: 'active' }, 'a'));
    expect(await card()).toMatchObject({ status: 'active', activationPending: true });
    await send(event('topup.completed', { amount_usd: 10 }, 'b'));
    expect([await payout(), await balance()]).toEqual(['completed', 0n]);
    // The card did not switch on: Vibed cancels it and returns every top-up.
    await send(event('card.failed', { status: 'failed', refunded_usd: 30.4 }, 'c'));
    expect(await card()).toMatchObject({ status: 'failed', activationPending: false });
    expect([await payout(), await balance()]).toEqual(['failed', 10_000_000n]);
  });

  test('a late card.issued does not bring a cancelled card back', async () => {
    await send(event('card.failed', { status: 'failed' }, 'b'));
    expect((await send(event('card.issued', { status: 'active' }, 'a'))).status).toBe(200);
    expect(await card()).toMatchObject({ status: 'failed' });
  });

  test('a failure answers 500 and leaves the event for the next attempt', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await getDb().execute('alter table ledger rename to ledger_away');
    expect((await send(event('topup.failed'))).status).toBe(500);
    await getDb().execute('alter table ledger_away rename to ledger');
    expect([await getDb().select().from(webhookEvents), await payout()]).toEqual([[], 'processing']);
    expect((await send(event('topup.failed'))).status).toBe(200);
    expect(await payout()).toBe('failed');
  });

  test('a payment code goes neither to the database, nor to the log, nor to a channel', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const heard: string[] = [];
    await new Promise<void>((connected) => {
      onTestFinished(listen(url, ['card', 'card_otp'], (channel, payload) => heard.push(`${channel} ${payload}`), connected));
    });
    expect((await send(event('card.otp', { code: FAKE_SECRETS.code, kind: 'payment_3ds' }))).status).toBe(200);
    await vi.waitFor(() => expect(heard).toEqual(['card_otp pp_1', 'card pp_1']));
    expect(JSON.stringify(await getDb().select().from(webhookEvents))).not.toContain(FAKE_SECRETS.code);
    expect(JSON.stringify(logs.map((l) => l.mock.calls))).not.toContain(FAKE_SECRETS.code);
  });
});
