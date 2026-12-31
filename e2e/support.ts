import { expect, type Page } from '@playwright/test';
import type { Keypair } from '@solana/web3.js';
import { createPrivateKey, sign } from 'node:crypto';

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

/** Signs the tab in as this wallet with a real signature, without a wallet in the browser. */
export async function signIn(page: Page, user: Keypair): Promise<void> {
  const wallet = user.publicKey.toBase58();
  const { nonce, message } = await (await page.request.post('/api/auth/nonce', { data: { wallet, purpose: 'login' } })).json();
  const der = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), user.secretKey.slice(0, 32)]);
  const signature = sign(null, Buffer.from(message), createPrivateKey({ key: der, format: 'der', type: 'pkcs8' })).toString('base64');
  expect((await page.request.post('/api/auth/verify', { data: { wallet, nonce, signature } })).status()).toBe(200);
}
