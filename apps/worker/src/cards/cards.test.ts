import { cards } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { createCardsClient } from '@lastout/vibed/cards';
import { fakeCardsApi } from '@lastout/vibed/cards/testing';
import { expect, onTestFinished, test, vi } from 'vitest';
import { pollCards, refillSandbox, startCards } from './index';

describeDb('cards', () => {
  const setup = async () => {
    const [{ db }, api] = await Promise.all([testDb(), fakeCardsApi()]);
    onTestFinished(() => void api.close());
    const client = createCardsClient('vbd_test_x', api.url);
    const add = async (mode: 'live' | 'sandbox', owner: string) => {
      const card = await client.issue({ type: 'standard', phone: '+14155550123' }, owner, owner);
      await db.insert(cards).values({ id: card.id, owner, mode, type: card.type, status: card.status, activationPending: card.activationPending });
      return card.id;
    };
    return { db, api, client, add, rows: () => db.select().from(cards) };
  };

  test('notices that a card is on, then stops asking', async () => {
    const { db, api, client, add, rows } = await setup();
    const id = await add('live', 'w');
    await pollCards(db, 'live', client);
    expect(await rows()).toMatchObject([{ activationPending: true }]);
    await client.sandbox.activate(id);
    await pollCards(db, 'live', client);
    expect(await rows()).toMatchObject([{ activationPending: false, status: 'active', last4: '4242' }]);
    const calls = api.state.calls.length;
    await pollCards(db, 'live', client);
    expect(api.state.calls).toHaveLength(calls);
  });

  test('a card cancelled by a webhook during the question stays cancelled', async () => {
    const { db, client, add, rows } = await setup();
    await add('live', 'w');
    const get: typeof client.get = async (id) => {
      const card = await client.get(id);
      await db.update(cards).set({ status: 'failed', activationPending: false });
      return card;
    };
    await pollCards(db, 'live', { ...client, get });
    expect(await rows()).toMatchObject([{ status: 'failed', activationPending: false }]);
  });

  test('a silent API leaves the cards as they are', async () => {
    const { db, api, client, add, rows } = await setup();
    await add('live', 'w');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.state.intercept = () => [503, { error: { code: 'PROVIDER_BUSY' } }];
    await pollCards(db, 'live', client);
    api.state.intercept = () => [404, { error: { code: 'CARD_NOT_FOUND' } }];
    await pollCards(db, 'live', client);
    expect(await rows()).toMatchObject([{ activationPending: true }]);
  });

  test('starts the sandbox over below $100 and forgets only its cards', async () => {
    const { db, api, client, add, rows } = await setup();
    await add('live', 'w');
    await add('sandbox', 'guest:1');
    api.state.balance = 100;
    await refillSandbox(db, client);
    expect(await rows()).toHaveLength(2);
    api.state.balance = 99.99;
    const stop = startCards({ db, sandbox: client });
    await vi.waitFor(async () => expect(await rows()).toMatchObject([{ owner: 'w' }]));
    await stop();
    expect(api.state.balance).toBe(1000);
  });
});
