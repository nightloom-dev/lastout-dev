import { afterEach, beforeEach, expect, test } from 'vitest';
import { createCardsClient, readWebhook, type CardsClient } from './index';
import { FAKE_SECRETS, fakeCardsApi, signedWebhook } from './testing';

let api: Awaited<ReturnType<typeof fakeCardsApi>>;
let client: CardsClient;
beforeEach(async () => {
  api = await fakeCardsApi();
  client = createCardsClient('vbd_test_x', api.url);
});
afterEach(() => api.close());

test('issues, loads and reads a card in micro-USDC', async () => {
  const card = await client.issue({ type: 'online' }, 'guest:1', 'k1');
  expect(card).toMatchObject({ status: 'active', type: 'online', walletMethod: 'none', activationPending: false });
  expect(await client.topup(card.id, 12_340_000n, 'k2')).toEqual({ status: 'processing' });
  expect(api.state.topups).toEqual([{ card: card.id, amount: 12.34, key: 'k2' }]);
  await client.sandbox.purchase(card.id, 2_300_000n, 'Coffee', 'approved');
  expect((await client.get(card.id)).balance).toBe(10_040_000n);
  expect(await client.transactions(card.id)).toMatchObject([{ description: 'Coffee', amount: -2_300_000n, status: 'success' }]);
  expect(await client.list('guest:1')).toHaveLength(1);
});

test('a new standard card waits for its first top-up, though the answer does not say so', async () => {
  const card = await client.issue({ type: 'standard', phone: '+14155550123' }, 'w', 'k1');
  expect(card).toMatchObject({ type: 'standard', activationPending: true });
  await client.sandbox.activate(card.id);
  expect((await client.get(card.id)).activationPending).toBe(false);
});

test('a lost answer is repeated with the same key and loads the card once', async () => {
  const card = await client.issue({ type: 'online' }, 'w', 'k1');
  api.state.dropAnswers = 1;
  await expect(client.topup(card.id, 5_000_000n, 'payout-1')).rejects.toMatchObject({ status: 0, code: 'NO_ANSWER' });
  await client.topup(card.id, 5_000_000n, 'payout-1');
  expect(api.state.topups).toHaveLength(1);
});

test('an error keeps the code and drops the rest of the answer', async () => {
  api.state.intercept = () => [409, { error: { code: 'CARD_NOT_ACTIVE', message: FAKE_SECRETS.number }, number: FAKE_SECRETS.number }];
  const error = await client.reveal('x').catch((e: Error) => e);
  expect(error).toMatchObject({ status: 409, code: 'CARD_NOT_ACTIVE' });
  expect(`${(error as Error).stack}${JSON.stringify(error)}`).not.toContain(FAKE_SECRETS.number);
  api.state.intercept = () => [200, { cvv: FAKE_SECRETS.cvv, number: 1 }];
  await expect(client.get('x')).rejects.toMatchObject({ code: 'BAD_ANSWER', message: '0 BAD_ANSWER' });
});

test('a webhook is read only with a signature of its exact bytes', () => {
  const { body, signature } = signedWebhook('secret', { id: 'e1', type: 'topup.completed', data: { card_id: 'pp_1', amount_usd: 9.99 } });
  const raw = Buffer.from(body);
  expect(readWebhook(raw, signature, 'secret')).toMatchObject({ id: 'e1', type: 'topup.completed', cardId: 'pp_1', amount: 9_990_000n });
  expect(readWebhook(Buffer.from(`${body} `), signature, 'secret')).toBeNull();
  for (const bad of [null, '', 'zz', signature.slice(2), signature.replace(/./g, '0')]) expect(readWebhook(raw, bad, 'secret')).toBeNull();
  expect(() => readWebhook(raw, signature, '')).toThrow();
});

test('a signed event with empty or unknown fields is still read', () => {
  const read = (event: Parameters<typeof signedWebhook>[1]) => {
    const { body, signature } = signedWebhook('secret', event);
    return readWebhook(Buffer.from(body), signature, 'secret');
  };
  const data = { card_id: 'pp_1', status: null, amount_usd: '10', code: 7 };
  expect(read({ id: 'e1', type: 'card.failed', data })).toEqual({ id: 'e1', type: 'card.failed', cardId: 'pp_1' });
  expect(read({ id: 'e2', type: 'test.ping', data: undefined })).toMatchObject({ id: 'e2', type: 'test.ping' });
});
