import { expect, test } from '@playwright/test';
import { connectWallet, openVoyage } from './support';

test.fixme('a passenger boards for one dollar and leaves with nothing left', async ({ page }) => {
  await openVoyage(page, 'Steady');
  await connectWallet(page);

  await page.getByLabel('Amount, USDC').fill('1');
  await page.getByRole('button', { name: 'Board' }).click();
  const trades = page.getByRole('list', { name: 'Your trades' });
  await expect(trades.getByRole('listitem')).toHaveCount(1);
  await expect(trades).toContainText('Confirmed');

  await page.getByRole('button', { name: 'Evacuate' }).click();
  await expect(trades.getByRole('listitem')).toHaveCount(2);
  await expect(trades.getByText('Confirmed')).toHaveCount(2);
  await expect(page.getByTestId('your-balance')).toHaveText('0');

  // The trades come from the database, not from the memory of the page.
  await page.reload();
  await expect(trades.getByRole('listitem')).toHaveCount(2);
});
