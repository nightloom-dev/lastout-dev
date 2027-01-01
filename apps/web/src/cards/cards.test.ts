import { authNonces, cards, users } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { FAKE_SECRETS, fakeCardsApi } from '@lastout/vibed/cards/testing';
import { Keypair } from '@solana/web3.js';
import { eq, sql } from 'drizzle-orm';
import { createPrivateKey, sign } from 'node:crypto';
import { globSync } from 'node:fs';
import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import * as actionRoute from '../../app/api/cards/[id]/[action]/route';
import * as cardRoute from '../../app/api/cards/[id]/route';
import * as listRoute from '../../app/api/cards/route';
import * as streamRoute from '../../app/api/cards/stream/route';
import { getDb } from '../shared/db';
import { sessionCookie } from '../shared/session';
import { createNonce } from '../shared/wallet-proof';
import { actionNames } from './actions';

const { GET: GETS, POST: POSTS } = actionNames;
const PHONE = '+14155550123';
const cookieOf = (address: string) => sessionCookie(address).split(';')[0]!;

let api: Awaited<ReturnType<typeof fakeCardsApi>>;
let ip = 0;
let captain: Keypair;
let wallet: string;
const request = (method: string, path: string, cookie: string, body?: object) => new Request(`http://x/api/cards${path}`, {
  method, body: body && JSON.stringify(body), headers: { cookie, 'fly-client-ip': String(ip) },
});
const issue = (cookie: string, body: object = { type: 'online' }, live = false) => listRoute.POST(request('POST', live ? '?mode=live' : '', cookie, body));
const act = (cookie: string, id: string, action: string, body?: object, method = 'POST') =>
  actionRoute[method as 'POST'](request(method, `/${id}/${action}`, cookie, body), { params: Promise.resolve({ id, action }) });
const read = (cookie: string, id: string) => cardRoute.GET(request('GET', `/${id}`, cookie), { params: Promise.resolve({ id }) });
const code = async (res: Response) => [res.status, (await res.json()).error?.code];

async function guestCard(body?: object) {
  const res = await issue('', body);
  return { cookie: res.headers.get('set-cookie')!.split(';')[0]!, id: (await res.json()).card.id as string };
}
async function proof(signer = captain, purpose: 'card_details' | 'login' = 'card_details') {
  const { nonce, message } = await createNonce(getDb(), wallet, purpose);
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), signer.secretKey.slice(0, 32)]), format: 'der', type: 'pkcs8' });
  return { nonce, signature: sign(null, Buffer.from(message), key).toString('base64') };
}

describeDb('card hub', () => {
  beforeEach(async () => {
    // A new address and a new wallet: the request limits outlive a test.
    ip++;
    captain = Keypair.generate();
    wallet = captain.publicKey.toBase58();
    api = await fakeCardsApi();
    const made = await testDb();
    for (const [name, value] of Object.entries({
      SESSION_SECRET: 'test-secret-of-at-least-32-characters', VIBED_API_URL: api.url, VIBED_TEST_KEY: 'vbd_test_x', VIBED_LIVE_KEY: 'vbd_live_x', DATABASE_URL: made.url,
    })) vi.stubEnv(name, value);
    Object.assign(globalThis, { lastoutDb: made.db });
    await made.db.insert(users).values([{ wallet, liveCardAllowed: true }, { wallet: 'other' }]);
    onTestFinished(() => void api.close());
  });

  test('a guest issues a card, loads it and pays with it', async () => {
    const { cookie, id } = await guestCard();
    expect((await act(cookie, id, 'topup', { amount: '10000000' })).status).toBe(200);
    expect((await act(cookie, id, 'purchase', { amount: '2300000', merchant: 'Coffee', outcome: 'approved' })).status).toBe(200);
    const res = await read(cookie, id);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect((await res.json()).card).toMatchObject({ id, balance: '7700000', mode: 'sandbox', last4: '4242' });
    expect(await (await act(cookie, id, 'transactions', undefined, 'GET')).json()).toMatchObject({ transactions: [{ description: 'Coffee', amount: '-2300000' }] });
    expect((await (await listRoute.GET(request('GET', '', cookie))).json()).cards).toHaveLength(1);
  });

  test('no route opens a card of somebody else, and the Cards API is not even asked', async () => {
    const guest = await guestCard();
    const live = (await (await issue(cookieOf(wallet), { type: 'online' }, true)).json()).card.id;
    const stranger = await guestCard();
    const forged = guest.cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    const asked = api.state.calls.length;
    const cases: [id: string, cookies: string[]][] = [
      [guest.id, ['', stranger.cookie, cookieOf('other'), forged, guest.cookie.replace('lastout_guest', 'lastout_session')]],
      [live, ['', stranger.cookie, guest.cookie, cookieOf('other'), cookieOf(wallet).replace('lastout_session', 'lastout_guest')]],
    ];
    const body = { ...(await proof()), amount: '5000000', merchant: 'm', outcome: 'approved' };
    for (const [id, cookies] of cases) for (const cookie of cookies) {
      expect(await code(await read(cookie, id))).toEqual([404, 'CARD_NOT_FOUND']);
      for (const a of GETS) expect(await code(await act(cookie, id, a, undefined, 'GET')), a).toEqual([404, 'CARD_NOT_FOUND']);
      for (const a of POSTS) expect(await code(await act(cookie, id, a, body)), a).toEqual([404, 'CARD_NOT_FOUND']);
      expect(JSON.stringify(await (await listRoute.GET(request('GET', '', cookie))).json())).not.toContain(id);
    }
    expect(api.state.calls).toHaveLength(asked);
  });

  test('live details need a fresh signature of the owner, each time', async () => {
    const cookie = cookieOf(wallet);
    const { id } = (await (await issue(cookie, { type: 'online' }, true)).json()).card;
    for (const action of ['details', 'wallet-link']) {
      expect((await act(cookie, id, action)).status).toBe(400);
      expect(await code(await act(cookie, id, action, await proof(Keypair.generate())))).toEqual([401, 'BAD_SIGNATURE']);
      expect(await code(await act(cookie, id, action, await proof(captain, 'login')))).toEqual([401, 'BAD_SIGNATURE']);
    }
    const signed = await proof();
    const res = await act(cookie, id, 'details', signed);
    expect([res.headers.get('cache-control'), (await res.json()).details.number]).toEqual(['no-store', FAKE_SECRETS.number]);
    expect(await code(await act(cookie, id, 'details', signed))).toEqual([401, 'BAD_SIGNATURE']);
  });

  test('an old signature or session of the owner opens nothing', async () => {
    const cookie = cookieOf(wallet);
    const { id } = (await (await issue(cookie, { type: 'online' }, true)).json()).card;
    const guest = await guestCard();
    const signed = await proof();
    await getDb().update(authNonces).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(authNonces.nonce, signed.nonce));
    const asked = api.state.calls.length;
    for (const action of ['details', 'wallet-link']) {
      expect(await code(await act(cookie, id, action, signed)), action).toEqual([401, 'BAD_SIGNATURE']);
    }
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31 * 24 * 3600_000 });
    onTestFinished(() => void vi.useRealTimers());
    for (const [old, card] of [[cookie, id], [guest.cookie, guest.id]] as const) {
      expect((await read(old, card)).status).toBe(404);
      for (const a of GETS) expect((await act(old, card, a, undefined, 'GET')).status, a).toBe(404);
      for (const a of POSTS) expect((await act(old, card, a, signed)).status, a).toBe(404);
      expect((await streamRoute.GET(request('GET', '/stream', old))).status).toBe(401);
    }
    expect(api.state.calls).toHaveLength(asked);
  });

  test('every card route has an access test', () => {
    // A new route fails here until its own test tries a card of somebody else; then add it to the list.
    const tested = ['[id]/[action]/route.ts', '[id]/route.ts', 'payment/route.ts', 'route.ts', 'stream/route.ts'];
    const routes = globSync('**/route.ts', { cwd: new URL('../../app/api/cards/', import.meta.url) });
    expect(routes.length).toBeGreaterThan(3);
    expect(tested).toEqual(expect.arrayContaining(routes));
  });

  test('a live card costs money: invited wallets only, one each, nothing simulated on it', async () => {
    expect((await issue('', undefined, true)).status).toBe(401);
    expect(await code(await issue(cookieOf('other'), undefined, true))).toEqual([403, 'LIVE_CARDS_CLOSED']);
    const cookie = cookieOf(wallet);
    const answers = await Promise.all([1, 2, 3].map(() => issue(cookie, undefined, true)));
    expect(answers.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(api.cards.size).toBe(1);
    const [id] = [...api.cards.keys()];
    for (const action of ['topup', 'activate', 'purchase']) {
      expect(await code(await act(cookie, id!, action, { amount: '10000000', merchant: 'm', outcome: 'approved' }))).toEqual([403, 'SANDBOX_ONLY']);
    }
    expect(api.state.topups).toEqual([]);
  });

  test('an order with a lost answer does not buy a second live card', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const cookie = cookieOf(wallet);
    api.state.dropAnswers = 1;
    expect((await issue(cookie, { type: 'standard', phone: PHONE }, true)).status).toBe(502);
    expect((await issue(cookie, { type: 'online' }, true)).status).toBe(201);
    expect(api.cards.size).toBe(1);
    expect(await getDb().select().from(cards)).toMatchObject([{ type: 'standard', activationPending: true, owner: wallet }]);
  });

  test('numbers, codes and wallet links reach neither the database nor the log', async () => {
    const logs = (['log', 'info', 'warn', 'error'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const { cookie, id } = await guestCard({ type: 'standard', phone: PHONE });
    expect(await code(await act(cookie, id, 'details'))).toEqual([409, 'CARD_NOT_ACTIVE']);
    await act(cookie, id, 'activate');
    const shown = await Promise.all([act(cookie, id, 'details'), act(cookie, id, 'wallet-link'), act(cookie, id, 'codes', undefined, 'GET')]);
    const answers = JSON.stringify(await Promise.all(shown.map((r) => r.json())));
    api.state.intercept = () => [500, { error: { code: 'INTERNAL', message: FAKE_SECRETS.number } }];
    expect((await act(cookie, id, 'details')).status).toBe(502);
    const { rows } = await getDb().execute(sql`select query_to_xml('select * from cards', true, true, '')::text || query_to_xml('select * from webhook_events', true, true, '')::text as dump`);
    // Random ids are cut out: three digits of a CVV may be a part of one by chance.
    const kept = JSON.stringify([rows, logs.map((l) => l.mock.calls)]).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, '<id>');
    expect(kept).toContain('pp_<id>');
    for (const secret of [...Object.values(FAKE_SECRETS), PHONE]) {
      if (secret !== PHONE) expect(answers).toContain(secret);
      expect(kept).not.toContain(secret);
    }
  });

  test('the shared play money is guarded, and a card lost in a reset is forgotten', async () => {
    const { cookie, id } = await guestCard();
    for (const amount of ['100010000', '5000001', '-5', '1e9']) expect((await act(cookie, id, 'topup', { amount })).status).toBe(400);
    for (let i = 0; i < 2; i++) await issue(cookie);
    expect(await code(await issue(cookie))).toEqual([409, 'TOO_MANY_CARDS']);
    api.cards.delete(id);
    expect(await code(await read(cookie, id))).toEqual([404, 'CARD_NOT_FOUND']);
    expect(await getDb().select().from(cards)).toHaveLength(2);
  });

  test('news about a card goes only to its owner', async () => {
    expect((await streamRoute.GET(request('GET', '/stream', ''))).status).toBe(401);
    const [mine, other] = [await guestCard(), await guestCard()];
    const open = async (cookie: string) => {
      const reader = (await streamRoute.GET(request('GET', '/stream', cookie))).body!.getReader();
      onTestFinished(() => reader.cancel());
      let text = '';
      void (async () => { for (let r = await reader.read(); !r.done; r = await reader.read()) text += new TextDecoder().decode(r.value); })();
      return () => text;
    };
    const [a, b] = [await open(mine.cookie), await open(other.cookie)];
    onTestFinished(async () => {
      const store = globalThis as { lastoutCards?: { stop: () => Promise<void> } };
      await store.lastoutCards?.stop();
      delete store.lastoutCards;
    });
    await vi.waitFor(async () => {
      await getDb().execute(sql`select pg_notify('card', ${mine.id})`);
      expect(a()).toContain(`data: ${mine.id}\n\n`);
    });
    await getDb().execute(sql`select pg_notify('card', ${other.id})`);
    await vi.waitFor(() => expect(b()).toContain(other.id));
    expect([a().includes(other.id), b().includes(mine.id)]).toEqual([false, false]);
  });
});
