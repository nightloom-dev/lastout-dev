import { expect, test } from '@playwright/test';

const READS = ['', '/transactions', '/codes'];
const WRITES = ['/details', '/wallet-link', '/freeze', '/unfreeze', '/topup', '/activate', '/purchase'];

test('a card of another guest stays closed', async ({ page, browser, baseURL }) => {
  await page.goto('/cards');
  await page.getByRole('button', { name: 'Issue a sandbox virtual card' }).click();
  await expect(page.getByRole('region', { name: /^Sandbox online virtual card/ })).toBeVisible();
  const { cards } = await (await page.request.get('/api/cards')).json();
  const path = `/api/cards/${cards[0].id}`;
  expect((await page.request.post(`${path}/details`)).status()).toBe(200);

  const stranger = await browser.newContext({ baseURL });
  const tryAll = async () => {
    const data = { amount: '5000000', merchant: 'Shop', outcome: 'approved' };
    const answers = [
      ...await Promise.all(READS.map((r) => stranger.request.get(path + r))),
      ...await Promise.all(WRITES.map((w) => stranger.request.post(path + w, { data }))),
    ];
    for (const answer of answers) {
      expect(answer.status(), answer.url()).toBe(404);
      expect(await answer.text()).not.toMatch(/4242|917|482913|wallet\.example/);
    }
    expect(await (await stranger.request.get('/api/cards')).text()).not.toContain(cards[0].id);
  };
  await tryAll(); // nobody
  expect((await stranger.request.post('/api/cards', { data: { type: 'online' } })).status()).toBe(201);
  await tryAll(); // a guest with a card of their own
  await stranger.close();

  const { card } = await (await page.request.get(path)).json();
  expect(card).toMatchObject({ balance: '0', frozen: false });
});
