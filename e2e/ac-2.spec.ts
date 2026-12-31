import { expect, type Page, test } from '@playwright/test';
import { connectWallet, walletPrompts } from './support';

async function fillLaunch(page: Page): Promise<void> {
  await page.goto('/launch');
  await connectWallet(page);
  await page.getByRole('combobox', { name: 'Token' }).fill('Steady');
  await page.getByRole('option', { name: 'Steady' }).first().click();
  await page.getByLabel('Amount, USDC').fill('10');
  await page.getByRole('radiogroup', { name: 'Head start' }).getByRole('radio').first().check();
  await page.getByRole('radiogroup', { name: 'Duration' }).getByRole('radio').first().check();
}

test.fixme('a captain opens a voyage with one wallet prompt', async ({ page }) => {
  await fillLaunch(page);
  await page.getByRole('button', { name: 'Launch' }).click();

  await expect(page).toHaveURL(/\/v\/\w+$/);
  await expect(page.getByRole('button', { name: 'Sound the horn' })).toBeVisible();
  expect(await walletPrompts(page)).toBe(1);
});

test.fixme('a launch cut after the purchase offers only to lock the position', async ({ page }) => {
  let purchases = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/trade/submit')) purchases += 1;
  });
  // The purchase goes through, the lock does not reach the chain.
  await page.route('**/api/rpc', (route) =>
    route.request().postData()?.includes('sendTransaction') ? route.abort() : route.fallback(),
  );
  await fillLaunch(page);
  await page.getByRole('button', { name: 'Launch' }).click();
  await expect(page.getByRole('button', { name: 'Lock the position' })).toBeVisible();

  await page.unroute('**/api/rpc');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Launch' })).toBeHidden();
  await page.getByRole('button', { name: 'Lock the position' }).click();
  await expect(page).toHaveURL(/\/v\/\w+$/);
  expect(purchases).toBe(1);
});
