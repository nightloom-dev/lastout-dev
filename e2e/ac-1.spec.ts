import { expect } from '@playwright/test';
import { openVoyage } from './support';
import { test } from './wallet';

test('a guest sees the program refuse the captain', async ({ page }) => {
  await openVoyage(page, 'Steady');
  await page.getByRole('button', { name: 'Simulate Betrayal' }).click();

  const result = page.getByRole('region', { name: 'Simulation result' });
  await expect(result).toContainText('PassengersAboard', { timeout: 30_000 });
  await expect(result).toContainText('Program log:');
  await expect(result).not.toContainText('Recorded');
  await expect(result.getByRole('link', { name: 'Program on Solscan' })).toHaveAttribute('href', /^https:\/\/solscan\.io\/account\/\w+/);
  await expect(result.getByRole('link', { name: 'Voyage on Solscan' })).toHaveAttribute('href', /^https:\/\/solscan\.io\/account\/\w+/);
});
