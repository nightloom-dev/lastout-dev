import { VOYAGE_CHANNEL } from '@lastout/core';
import { voyageEvents, voyages } from '@lastout/core/db';
import { expect, test } from '@playwright/test';
import { eq, sql } from 'drizzle-orm';
import { pdaOf, withDb } from './db';
import { connectWallet, openVoyage } from './support';

const SOON = { timeout: 2_000 };

test.fixme('an open tab shows the horn within two seconds, with the exit already built', async ({ page }) => {
  await openVoyage(page, 'Aboard');
  await connectWallet(page);
  await expect(page.getByTestId('voyage-phase')).toHaveText('Active');
  await expect(page.getByTestId('your-balance')).toHaveText(/[1-9]/);
  await expect(page.getByText('Boarding is open')).toBeVisible();

  const pda = pdaOf(page.url());
  const signature = `e2e-horn-${Date.now()}`;
  await withDb(async (db) => {
    const exitBuilt = page.waitForResponse(
      (res) => res.url().endsWith('/api/trade/build') && res.request().postDataJSON().side === 'sell' && res.ok(), SOON);
    try {
      // What the worker does when the horn is confirmed: the rows and the notification in one transaction.
      await db.transaction(async (tx) => {
        const now = new Date();
        await tx.update(voyages).set({ hornAt: now }).where(eq(voyages.pda, pda));
        await tx.insert(voyageEvents).values({ signature, ixIndex: 0, pda, type: 'horn', data: { auto: false }, blockTime: now });
        await tx.execute(sql`select pg_notify(${VOYAGE_CHANNEL}, ${pda})`);
      });
      // Nothing is pressed in the tab: all of this comes by itself.
      await Promise.all([
        expect(page.getByRole('alert').filter({ hasText: 'The horn has sounded' })).toBeVisible(SOON),
        expect(page.getByRole('timer')).toContainText('Captain unlocks in', SOON),
        expect(page.getByText('✕ Boarding is closed')).toBeVisible(SOON),
        exitBuilt,
      ]);
      await expect(page.getByRole('button', { name: 'Board', exact: true })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Evacuate' })).toBeEnabled();
    } finally {
      // The next run needs the voyage before its horn.
      await db.delete(voyageEvents).where(eq(voyageEvents.signature, signature));
      await db.update(voyages).set({ hornAt: null }).where(eq(voyages.pda, pda));
    }
  });
});
