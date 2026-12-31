import { cards, ledger, payouts } from '@lastout/core/db';
import { createCardsClient } from '@lastout/vibed/cards';
import { fakeCardsApi, signedWebhook } from '@lastout/vibed/cards/testing';
import { expect, test } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { eq } from 'drizzle-orm';
import { withDb } from './db';
import { signIn } from './support';
import { startWorker } from './worker';

test('a payout reaches the card once when the first answer of the Cards API is lost', async ({ page, request }) => {
  test.setTimeout(60_000); // the worker repeats an unanswered call after ten seconds
  const captain = Keypair.generate();
  const wallet = captain.publicKey.toBase58();
  // An API of its own: it must lose an answer without disturbing the other scenarios. It sends no events by itself.
  const api = await fakeCardsApi();
  const stopWorker = await startWorker({ VIBED_LIVE_KEY: 'vbd_live_e2e', VIBED_API_URL: api.url });
  try {
    await withDb(async (db) => {
      const { id } = await createCardsClient('vbd_live_e2e', api.url).issue({ type: 'online' }, wallet, 'issue');
      await db.insert(cards).values({ id, owner: wallet, mode: 'live', type: 'online', status: 'active', last4: '4242' });
      await db.insert(ledger).values({ wallet, amount: 7_654_321n, kind: 'fee_share', ref: `e2e-${wallet}` });
      const state = async () => {
        const rows = await db.select().from(ledger).where(eq(ledger.wallet, wallet));
        const [payout] = await db.select().from(payouts).where(eq(payouts.wallet, wallet));
        return { status: payout?.status, key: `payout-${payout?.id}`, rows: rows.length, balance: rows.reduce((n, r) => n + r.amount, 0n) };
      };
      /** Vibed reports the top-up, and sends the same event again when it is not accepted. */
      const report = async () => {
        const { body, signature } = signedWebhook(process.env.VIBED_WEBHOOK_SECRET!, {
          id: `topup-${wallet}`, type: 'topup.completed', data: { card_id: id, amount_usd: 7.65 },
        });
        return (await request.post('/api/webhooks/vibed', { data: Buffer.from(body), headers: { 'x-vibed-signature': signature } })).status();
      };

      await signIn(page, captain);
      await page.goto('/me');
      api.state.dropAnswers = 1;
      await page.getByRole('button', { name: 'Pay out to virtual card •••• 4242' }).click();

      // The card is loaded, but our side does not know it yet.
      await expect.poll(() => api.state.topups.length).toBe(1);
      await expect(page.getByRole('button', { name: 'Payout on its way' })).toBeDisabled();
      expect(await report()).toBe(503);

      // The worker repeats the call by itself, and the API recognizes the key.
      await expect.poll(async () => (await state()).status, { timeout: 25_000 }).toBe('processing');
      const { key } = await state();
      expect(api.state.keys.slice(1)).toEqual([key, key]);
      expect(api.state.topups).toEqual([{ card: id, amount: 7.65, key }]);
      expect(api.cards.get(id)?.balance_usd).toBe(7.65);

      expect([await report(), await report()]).toEqual([200, 200]);
      expect(await state()).toMatchObject({ status: 'completed', rows: 2, balance: 4_321n });
      await page.reload();
      await expect(page.getByRole('listitem').filter({ hasText: 'On the card' })).toContainText('$7.65');
      await expect(page.getByText('$0.00', { exact: true })).toBeVisible();
    });
  } finally {
    await stopWorker();
    await api.close();
  }
});
