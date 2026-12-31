import { expect, test } from '@playwright/test';
import { connectWallet, openVoyage } from './support';

test.fixme('the captain cannot withdraw during the head start', async ({ page }) => {
  await openVoyage(page, 'Horn');
  await connectWallet(page);

  // The refusal by the program itself is covered by the program tests.
  await expect(page.getByTestId('voyage-phase')).toHaveText('Horn');
  await expect(page.getByRole('button', { name: 'Withdraw', disabled: false })).toHaveCount(0);
});

test.fixme('the captain withdraws the whole vault after the head start', async ({ page }) => {
  await openVoyage(page, 'Ashore');
  await connectWallet(page);

  // The button opens only after a successful simulation.
  const withdraw = page.getByRole('button', { name: 'Withdraw' });
  await expect(withdraw).toBeEnabled();
  await withdraw.click();
  await expect(page.getByTestId('vault-balance')).toHaveText('0');
  await expect(page.getByTestId('voyage-phase')).toHaveText('Closed');
});
