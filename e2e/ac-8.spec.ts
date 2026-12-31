import { expect, test } from '@playwright/test';

test.fixme('the home page shows voyages, the market and both counters', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('region', { name: 'Active Ships' }).getByRole('link').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Live Radar' }).getByRole('listitem').first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Market volume' })).toContainText(/\d/);
  await expect(page.getByRole('group', { name: 'Protocol volume' })).toContainText(/\d/);
});
