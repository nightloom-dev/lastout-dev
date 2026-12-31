import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    testWallet: { prompts: number };
  }
}

export async function openVoyage(page: Page, name: string): Promise<void> {
  await page.goto('/');
  // The radar links the same token to the launch page, and may be there before the voyages.
  await page.locator('a[href^="/v/"]').filter({ hasText: name }).first().click();
  await expect(page).toHaveURL(/\/v\/[1-9A-HJ-NP-Za-km-z]{32,44}$/);
}

export async function connectWallet(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Connect wallet' }).click();
  await page.getByRole('button', { name: 'Test Wallet' }).click();
  await expect(page.getByRole('button', { name: 'Connect wallet' })).toBeHidden();
}

export function walletPrompts(page: Page): Promise<number> {
  return page.evaluate(() => window.testWallet.prompts);
}
