import { expect, test } from '@playwright/test';

test('the home page opens without a wallet', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'LastOut' })).toBeVisible();
});
