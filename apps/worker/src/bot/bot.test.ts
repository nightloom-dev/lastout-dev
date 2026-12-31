import { authNonces, cards, follows, trades, users, voyageEvents, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { Keypair } from '@solana/web3.js';
import { GrammyError } from 'grammy';
import { expect, onTestFinished, test, vi } from 'vitest';
import { createBot } from './index';
import { createQueue } from './queue';

const [pda, captain, wallet] = Array.from({ length: 3 }, () => Keypair.generate().publicKey.toBase58()) as [string, string, string];
const CODE = '482913';

const setup = async () => {
  const { db, pool, url } = await testDb();
  const cardsApi = {
    freeze: vi.fn(async () => ({})),
    codes: vi.fn(async () => [{ code: '111111', kind: 'payment_3ds', receivedAt: '2027-01-02T12:00:00Z' }, { code: CODE, kind: 'payment_3ds', receivedAt: '2027-01-02T12:05:00Z' }]),
  };
  const { bot, stop } = createBot({
    db, databaseUrl: url, token: '1:x', siteUrl: 'https://lastout.example', cardsApi,
    botConfig: { botInfo: { id: 1, is_bot: true, first_name: 'b', username: 'b' } as never },
  });
  onTestFinished(stop);
  const out: { chat: string; text: string; [key: string]: unknown }[] = [];
  bot.api.config.use(async (_, __, payload) => {
    const { chat_id, ...rest } = payload as { chat_id: number | string; text: string };
    out.push({ chat: String(chat_id), ...rest });
    return { ok: true, result: {} } as never;
  });
  let id = 0;
  const say = async (text: string, chat = 100) => {
    const length = text.split(' ')[0]!.length;
    await bot.handleUpdate({ update_id: ++id, message: {
      message_id: id, date: 0, text, chat: { id: chat, type: chat < 0 ? 'group' : 'private', title: 'g', first_name: 'f' },
      from: { id: 5, is_bot: false, first_name: 'f' }, entities: [{ type: 'bot_command', offset: 0, length }],
    } } as never);
    return out.at(-1)!.text;
  };
  const addVoyage = () => db.insert(voyages).values({
    pda, voyageId: '1', captain, mint: captain, mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 120,
    createdAt: new Date(), maxExpiryAt: new Date(Date.now() + 3600_000), autoHornAt: new Date(Date.now() + 3480_000),
  });
  const horn = async (ago = 0) => {
    const at = new Date(Date.now() - ago);
    await db.update(voyages).set({ hornAt: at });
    await db.insert(voyageEvents).values({ signature: 'h', ixIndex: 0, pda, type: 'horn', data: { auto: false }, blockTime: at });
    await pool.query(`select pg_notify('voyage', $1)`, [pda]);
  };
  const link = async (chat = 100, nonce = 'code-1') => {
    await db.insert(users).values({ wallet }).onConflictDoNothing();
    await db.insert(authNonces).values({ nonce, wallet, purpose: 'telegram', expiresAt: new Date(Date.now() + 60_000) });
    return say(`/start ${nonce}`, chat);
  };
  const addCard = () => db.insert(cards).values({ id: 'pp_1', owner: wallet, mode: 'live', type: 'online', status: 'active', last4: '4242' });
  return { db, pool, out, say, addVoyage, horn, link, addCard, cardsApi };
};

describeDb('bot', () => {
  test('a horn reaches a followed group and a passenger once, the group first, with a button into the wallet', async () => {
    const { db, pool, out, say, addVoyage, horn, link } = await setup();
    await addVoyage();
    expect(await say(`/follow https://lastout.example/v/${pda}`, -200)).toMatch(/^Done/);
    await link();
    await db.insert(trades).values({ signature: 't', pda, wallet, role: 'passenger', side: 'buy', status: 'confirmed' });
    await say(`/follow ${pda}`); // followed and aboard: still one message
    out.length = 0;
    await horn();
    await vi.waitFor(() => expect(out).toHaveLength(2), 2000);
    await pool.query(`select pg_notify('voyage', $1)`, [pda]);
    await new Promise((r) => setTimeout(r, 300));
    expect(out.map((m) => m.chat)).toEqual(['-200', '100']);
    expect(out[0]!.text).toMatch(/^HORN: .{4}….{4}\nThe captain can leave in (2:00|1:5\d), at \d\d:\d\d:\d\d UTC\.$/);
    const page = `https://lastout.example/v/${pda}`;
    expect(JSON.parse(JSON.stringify(out[0]!.reply_markup)).inline_keyboard.flat().map((b: { url: string }) => b.url)).toEqual([
      `https://phantom.app/ul/browse/${encodeURIComponent(page)}?ref=https%3A%2F%2Flastout.example`, page]);
  });

  test('an old horn is not news', async () => {
    const { db, out, addVoyage, horn } = await setup();
    await addVoyage();
    await db.insert(follows).values({ pda, chatId: 100n });
    await horn(8 * 60_000);
    await new Promise((r) => setTimeout(r, 300));
    expect(out).toEqual([]);
  });

  test('a link works once, in a private chat, before its end, and only for this purpose', async () => {
    const { db, say, link } = await setup();
    expect(await link(-200)).toMatch(/private chat/);
    expect(await say('/start code-1')).toMatch(/is linked/);
    expect(await say('/start code-1', 101)).toMatch(/used or too old/);
    await db.insert(authNonces).values([
      { nonce: 'late', wallet, purpose: 'telegram', expiresAt: new Date(Date.now() - 1) },
      { nonce: 'login', wallet, purpose: 'login', expiresAt: new Date(Date.now() + 60_000) },
    ]);
    for (const nonce of ['late', 'login']) expect(await say(`/start ${nonce}`, 101)).toMatch(/used or too old/);
    expect((await db.select().from(users))[0]!.tgChatId).toBe(100n);
  });

  test('card commands serve only the owner in a private chat', async () => {
    const { say, link, addCard, cardsApi } = await setup();
    await link();
    await addCard();
    for (const command of ['/cards', '/freeze', '/unfreeze', '/codes']) {
      expect(await say(command, -200)).toMatch(/only in a private chat/);
      expect(await say(command, 101)).toMatch(/Link your wallet/);
    }
    expect([cardsApi.freeze.mock.calls, cardsApi.codes.mock.calls]).toEqual([[], []]);
    expect(await say('/cards')).toMatch(/^Virtual card •••• 4242: active/);
    expect(await say('/freeze')).toMatch(/blocked/);
    expect(cardsApi.freeze).toHaveBeenCalledWith('pp_1', true, expect.stringMatching(/^tg-100-/));
    expect(await say('/codes')).toContain(CODE);
  });

  test('a payment code goes to the owner as soon as the webhook says so', async () => {
    const { pool, out, link, addCard } = await setup();
    await link();
    await addCard();
    await vi.waitFor(async () => {
      await pool.query(`select pg_notify('card_otp', 'pp_1')`); // repeated, because the bot may still be connecting
      expect(out.at(-1)).toMatchObject({ chat: '100', text: `Your payment code: ${CODE}`, protect_content: true });
    }, 3000);
  });
});

test('the queue sends alarms first, waits out a limit and forgets a chat that is gone', async () => {
  const error = (code: number, parameters = {}) => new GrammyError('x', { ok: false, error_code: code, description: '', parameters }, 'sendMessage', {});
  const [order, gone] = [[] as string[], vi.fn(async () => {})];
  const queue = createQueue(gone);
  onTestFinished(queue.stop);
  let limited = true;
  queue.push(1n, false, async () => order.push('code'));
  queue.push(2n, true, async () => order.push('person'));
  queue.push(3n, true, async () => { throw error(403); });
  queue.push(-1n, true, async () => {
    if (limited) { limited = false; throw error(429, { retry_after: 1 }); }
    order.push('group');
  });
  await vi.waitFor(() => expect(order).toEqual(['group', 'person', 'code']), 3000);
  expect(gone.mock.calls).toEqual([[3n]]);
});
