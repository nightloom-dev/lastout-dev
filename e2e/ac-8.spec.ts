import { expect, test } from '@playwright/test';

test('the front page leads in one press to the voyages, the market and both counters', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Copy a trader who can’t sell before you.' })).toBeVisible();
  await page.getByRole('link', { name: 'See the ships' }).click();
  await expect(page).toHaveURL(/\/ships$/);

  await expect(page.getByRole('region', { name: 'Active Ships' }).getByRole('link').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Live Radar' }).getByRole('listitem').first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Market volume' })).toContainText(/\d/);
  await expect(page.getByRole('group', { name: 'Protocol volume' })).toContainText(/\d/);
});
