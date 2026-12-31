import { expect, test } from '@playwright/test';

test('a guest without a wallet takes a sandbox card from the order to a payment', async ({ page, request }) => {
  const sandboxIsMarked = () => expect(page.getByText('Sandbox', { exact: true }).last()).toBeVisible();
  await page.goto('/cards');
  await sandboxIsMarked();
  await page.getByRole('button', { name: 'Issue a sandbox virtual card' }).click();

  const card = page.getByRole('region', { name: /^Sandbox online virtual card/ });
  await expect(card.getByText('Sandbox', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Add $10' }).click();
  await expect(card.getByText('$10.00', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Buy a coffee for $3.50' }).click();
  await expect(card.getByRole('listitem').filter({ hasText: 'Coffee shop' })).toContainText('-$3.50');

  // This payment is made in a shop, not on our page: only the webhook can bring it here at once.
  const { cards } = await (await page.request.get('/api/cards')).json();
  await request.post(`${process.env.CARDS_API_URL}/sandbox/cards/${cards[0].id}/transactions`, {
    headers: { authorization: 'Bearer vbd_test_e2e' }, data: { amount_usd: 2.25, merchant: 'Book shop', outcome: 'approved' },
  });
  await expect(card.getByRole('listitem').filter({ hasText: 'Book shop' })).toContainText('-$2.25', { timeout: 10_000 });
  await expect(card.getByText('$4.25', { exact: true })).toBeVisible();

  await card.getByRole('button', { name: 'Show details' }).click();
  await expect(card.getByText('4242 4242 4242 4242')).toBeVisible();
  await expect(card.getByText('Sandbox', { exact: true })).toBeVisible();

  await page.reload();
  await expect(card.getByRole('listitem')).toHaveCount(2);
  await expect(card.getByText('4242 4242 4242 4242')).toBeHidden();
  await sandboxIsMarked();
});
