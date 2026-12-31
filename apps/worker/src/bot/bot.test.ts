import { alarms, authNonces, cards, follows, trades, users, voyageEvents, voyages } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { Keypair } from '@solana/web3.js';
import { GrammyError } from 'grammy';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { createBot } from './index';
import { createQueue } from './queue';

const [pda, captain, wallet] = Array.from({ length: 3 }, () => Keypair.generate().publicKey.toBase58()) as [string, string, string];
const CODE = '482913';

const setup = async (made?: Awaited<ReturnType<typeof testDb>>) => {
  const database = made ?? await testDb();
  const { db, pool, url } = database;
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
  return { database, stop, db, pool, bot, out, say, addVoyage, horn, link, addCard, cardsApi };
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

  test('a group that became a supergroup still gets the alarm', async () => {
    const { db, pool, out, bot, addVoyage, horn } = await setup();
    await addVoyage();
    await db.insert(follows).values({ pda, chatId: -200n });
    bot.api.config.use(async (prev, method, payload, signal) => {
      if (String((payload as { chat_id: string }).chat_id) !== '-200') return prev(method, payload, signal);
      return { ok: false, error_code: 400, description: 'Bad Request: group chat was upgraded to a supergroup chat', parameters: { migrate_to_chat_id: -1001 } };
    });
    await horn();
    await vi.waitFor(() => expect(out).toMatchObject([{ chat: '-1001', text: expect.stringMatching(/^HORN/) }]), 2000);
    await vi.waitFor(async () => expect(await db.select().from(follows)).toEqual([{ pda, chatId: -1001n }]));
    await pool.query(`select pg_notify('voyage', $1)`, [pda]);
    await new Promise((r) => setTimeout(r, 300));
    expect(out).toHaveLength(1);
  });

  test('a restart sends the alarm only where it has not arrived', async () => {
    const first = await setup();
    await first.addVoyage();
    await first.db.insert(follows).values([{ pda, chatId: 100n }, { pda, chatId: 101n }]);
    first.bot.api.config.use((prev, method, payload, signal) =>
      (String((payload as { chat_id: string }).chat_id) === '101' ? Promise.reject(new Error('network')) : prev(method, payload, signal)));
    await first.horn();
    await vi.waitFor(async () => expect(await first.db.select().from(alarms)).toMatchObject([{ pda, chatId: 100n }]), 2000);
    await first.stop();

    const second = await setup(first.database);
    await vi.waitFor(() => expect(second.out).toHaveLength(1), 2000);
    await new Promise((r) => setTimeout(r, 300));
    expect(second.out.map((m) => m.chat)).toEqual(['101']);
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

const error = (code: number, parameters = {}) => new GrammyError('x', { ok: false, error_code: code, description: '', parameters }, 'sendMessage', {});

test('the queue sends alarms first, waits out a limit and forgets a chat that is gone', async () => {
  const [order, gone] = [[] as string[], vi.fn(async () => {})];
  const queue = createQueue({ onGone: gone, onMoved: async () => {} });
  onTestFinished(queue.stop);
  let limited = true;
  queue.push(1n, false, async () => order.push('code'));
  queue.push(2n, true, async () => order.push('person'));
  queue.push(3n, true, async () => { throw error(403); });
  queue.push(-1n, true, async () => {
    if (limited) { limited = false; throw error(429, { retry_after: 1 }); }
    order.push('group');
  });
  await vi.waitFor(() => expect(order).toEqual(['person', 'code', 'group']), 3000);
  expect(gone.mock.calls).toEqual([[3n]]);
});

describe('the queue under attack', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const start = () => {
    const queue = createQueue({ onGone: async () => {}, onMoved: async () => {} });
    onTestFinished(queue.stop);
    return queue;
  };

  test('a chat with a limit of its own does not hold the others', async () => {
    const queue = start();
    const order: string[] = [];
    // Somebody floods a group with commands: Telegram limits the bot there, just before the horn.
    const free = Date.now() + 40_000;
    queue.push(-1n, true, async () => {
      if (Date.now() < free) throw error(429, { retry_after: 40 });
      order.push('flooded');
    });
    for (const id of [1n, 2n]) queue.push(id, true, async () => order.push(`chat ${id}`));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(order).toEqual(['chat 1', 'chat 2']);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(order).toEqual(['chat 1', 'chat 2', 'flooded']);
  });

  test('a limit of the whole bot stops everything until it is over', async () => {
    const queue = start();
    const free = Date.now() + 5_000;
    let refused = 0;
    let sent = 0;
    for (let i = 1n; i <= 50n; i++) queue.push(i, true, async () => {
      if (Date.now() < free) { refused++; throw error(429, { retry_after: 5 }); }
      sent++;
    });
    await vi.advanceTimersByTimeAsync(4_900);
    expect(refused).toBe(3);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(sent).toBe(50);
  });

  test('an alarm outlives a minute without Telegram', async () => {
    const queue = start();
    const back = Date.now() + 60_000;
    const sent = vi.fn();
    queue.push(1n, true, async () => {
      if (Date.now() < back) throw new Error('network');
      sent();
    }, back + 300_000);
    await vi.advanceTimersByTimeAsync(70_000);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  test('an answer that never comes does not swallow the alarm', async () => {
    const queue = start();
    let calls = 0;
    queue.push(1n, true, () => (++calls === 1 ? new Promise(() => {}) : Promise.resolve()));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(calls).toBe(2);
  });

  test('two hundred subscribers hear of the horn within ten seconds', async () => {
    const queue = start();
    const from = Date.now();
    let last = 0;
    let done = 0;
    for (let i = 1n; i <= 200n; i++) queue.push(i, true, () => new Promise<void>((ok) => setTimeout(() => { done++; last = Date.now(); ok(); }, 300)));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(done).toBe(200);
    expect(last - from).toBeLessThan(10_000);
  });
});
