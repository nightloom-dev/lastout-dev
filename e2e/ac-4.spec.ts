import { expect } from '@playwright/test';
import { seedVoyage } from './stand';
import { connectWallet, openVoyage } from './support';
import { test } from './wallet';

/** The site tries the withdrawal every few seconds, and the worker records it after the chain. */
const RECORDED = { timeout: 20_000 };

test('the captain cannot withdraw during the head start', async ({ page }) => {
  await seedVoyage('Horn');
  await openVoyage(page, 'Horn');
  await connectWallet(page);

  // The refusal by the program itself is covered by the program tests.
  await expect(page.getByTestId('voyage-phase')).toHaveText('Horn');
  await expect(page.getByRole('button', { name: 'Withdraw', disabled: false })).toHaveCount(0);
});

test('the captain withdraws the whole vault after the head start', async ({ page }) => {
  await seedVoyage('Ashore');
  await openVoyage(page, 'Ashore');
  await connectWallet(page);

  // The button opens only after a successful simulation.
  const withdraw = page.getByRole('button', { name: 'Withdraw' });
  await expect(withdraw).toBeEnabled(RECORDED);
  await withdraw.click();
  await expect(page.getByTestId('vault-balance')).toHaveText('0', RECORDED);
  await expect(page.getByTestId('voyage-phase')).toHaveText('Closed', RECORDED);
});
