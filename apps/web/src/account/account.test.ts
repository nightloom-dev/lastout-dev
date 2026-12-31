import { authNonces } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { Keypair } from '@solana/web3.js';
import { createPrivateKey, sign } from 'node:crypto';
import { beforeEach, expect, test, vi } from 'vitest';
import { route } from '../shared/http';
import { login, logout, me, nonce, updateMe } from './index';

const post = (body: unknown, cookie = '') =>
  new Request('http://x/api', { method: 'POST', body: JSON.stringify(body), headers: { cookie } });
const get = (cookie: string) => new Request('http://x/api', { headers: { cookie } });

function signText(user: Keypair, text: string) {
  const key = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), user.secretKey.slice(0, 32)]);
  return sign(null, Buffer.from(text), createPrivateKey({ key, format: 'der', type: 'pkcs8' })).toString('base64');
}

async function proof(user: Keypair, purpose = 'login', signer = user) {
  const wallet = user.publicKey.toBase58();
  const res = await (await route(nonce)(post({ wallet, purpose }))).json();
  return { wallet, nonce: res.nonce as string, signature: signText(signer, res.message) };
}

async function signIn(user: Keypair) {
  const res = await route(login)(post(await proof(user)));
  expect(res.status).toBe(200);
  return res.headers.get('set-cookie')!.split(';')[0]!;
}

describeDb('account', () => {
  let db: Awaited<ReturnType<typeof testDb>>['db'];
  beforeEach(async () => {
    vi.stubEnv('SESSION_SECRET', 'test-secret-of-at-least-32-characters');
    db = (await testDb()).db;
    Object.assign(globalThis, { lastoutDb: db });
  });

  test('a signature opens a session for its wallet', async () => {
    const user = Keypair.generate();
    const res = await route(login)(post(await proof(user)));
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax/);
    const profile = await route(me)(get(res.headers.get('set-cookie')!));
    expect(await profile.json()).toEqual({ wallet: user.publicKey.toBase58(), handle: null, liveCardAllowed: false, telegramLinked: false });
  });

  test('a nonce works once, even for two requests at the same time', async () => {
    const p = await proof(Keypair.generate());
    const statuses = (await Promise.all([1, 2, 3].map(() => route(login)(post(p))))).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 401, 401]);
  });

  test('rejects another signer, another purpose, another wallet and an expired nonce', async () => {
    const [user, thief] = [Keypair.generate(), Keypair.generate()];
    const expired = await proof(user);
    await db.update(authNonces).set({ expiresAt: new Date(Date.now() - 1000) });
    const bad = [
      expired,
      await proof(user, 'login', thief),
      await proof(user, 'card_details'),
      { ...(await proof(user)), wallet: thief.publicKey.toBase58() },
    ];
    for (const p of bad) expect((await route(login)(post(p))).status).toBe(401);
  });

  test('a session cannot be changed, kept after its end, or used without a cookie', async () => {
    const cookie = await signIn(Keypair.generate());
    const other = Keypair.generate().publicKey.toBase58();
    const forged = cookie.replace(/=[^.]+/, `=${other}`);
    const longer = cookie.replace(/\.(\d+)\./, (_, t) => `.${Number(t) + 9999}.`);
    for (const c of ['', forged, longer]) expect((await route(me)(get(c))).status).toBe(401);
    vi.useFakeTimers({ now: Date.now() + 8 * 24 * 3600_000, toFake: ['Date'] });
    expect((await route(me)(get(cookie))).status).toBe(401);
    vi.useRealTimers();
    expect((await route(logout)(get(cookie))).headers.get('set-cookie')).toMatch(/=; .*Max-Age=0/);
  });

  test('a name belongs to one wallet', async () => {
    const [a, b] = [await signIn(Keypair.generate()), await signIn(Keypair.generate())];
    expect((await (await route(updateMe)(post({ handle: 'ahab' }, a))).json()).handle).toBe('ahab');
    expect((await route(updateMe)(post({ handle: 'ahab' }, a))).status).toBe(200);
    expect((await route(updateMe)(post({ handle: 'ahab' }, b))).status).toBe(409);
    expect((await route(updateMe)(post({ handle: 'Ahab!' }, b))).status).toBe(400);
  });
});
