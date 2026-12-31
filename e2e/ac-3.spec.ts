import { expect } from '@playwright/test';
import { seedVoyage } from './stand';
import { connectWallet, openVoyage } from './support';
import { test } from './wallet';

/** A trade is confirmed when the worker has read it from the chain. */
const RECORDED = { timeout: 20_000 };

test('a passenger boards for one dollar and leaves with nothing left', async ({ page }) => {
  await seedVoyage('Steady');
  await openVoyage(page, 'Steady');
  await connectWallet(page);

  await page.getByLabel('Amount, USDC').fill('1');
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  const trades = page.getByRole('list', { name: 'Your trades' });
  await expect(trades.getByRole('listitem')).toHaveCount(1);
  await expect(trades).toContainText('Confirmed', RECORDED);

  await page.getByRole('button', { name: 'Evacuate' }).click();
  await expect(trades.getByRole('listitem')).toHaveCount(2);
  await expect(trades.getByText('Confirmed')).toHaveCount(2, RECORDED);
  await expect(page.getByTestId('your-balance')).toHaveText('0');

  // The trades come from the database, not from the memory of the page.
  await page.reload();
  await expect(trades.getByRole('listitem')).toHaveCount(2);
});
