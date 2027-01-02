import { expect, test } from '@playwright/test';

test('the page of the ships opens without a wallet', async ({ page }) => {
  await page.goto('/ships');
  await expect(page.getByRole('heading', { name: 'LastOut' })).toBeVisible();
});
