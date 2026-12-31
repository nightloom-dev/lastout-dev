import { VOYAGE_CHANNEL } from '@lastout/core';
import { cards, follows, users } from '@lastout/core/db';
import { listen } from '@lastout/core/listen';
import { Bot, type BotConfig, type Context } from 'grammy';
import { eq } from 'drizzle-orm';
import { createAlarm } from './alarm';
import { addCommands, type BotCards, type Db } from './commands';
import { createQueue, type Signal } from './queue';

const POLL_MS = 5_000;

interface Options { db: Db; databaseUrl: string; token: string; siteUrl: string; cardsApi?: BotCards; botConfig?: BotConfig<Context> }

export function createBot({ db, databaseUrl, token, siteUrl, cardsApi, botConfig }: Options) {
  const bot = new Bot(token, botConfig);
  addCommands(bot, db, cardsApi);
  // An update can hold a one-time link and an answer can hold a code, so only the kind of the error is logged.
  bot.catch(({ error }) => console.error('bot: command failed', error instanceof Error ? error.name : ''));

  const queue = createQueue({
    onGone: async (chatId) => {
      await db.delete(follows).where(eq(follows.chatId, chatId));
      await db.update(users).set({ tgChatId: null }).where(eq(users.tgChatId, chatId));
    },
    onMoved: async (from, to) => {
      const rows = await db.delete(follows).where(eq(follows.chatId, from)).returning();
      if (rows.length) await db.insert(follows).values(rows.map((r) => ({ ...r, chatId: to }))).onConflictDoNothing();
    },
  });
  const alarm = createAlarm(db, bot.api, queue, siteUrl);
  // One look at a time: two at once would both find the same new horn.
  let looking = Promise.resolve();
  const look = () => (looking = looking.then(alarm).catch((e: Error) => console.error('bot: alarm failed, next try soon:', e.name)));

  /** The channel carries only the card id. The code itself is read from the API and goes straight to the owner. */
  const sendCode = async (cardId: string) => {
    if (!cardsApi) return;
    const [owner] = await db.select({ chatId: users.tgChatId }).from(cards).innerJoin(users, eq(users.wallet, cards.owner)).where(eq(cards.id, cardId));
    if (!owner?.chatId) return;
    const newest = (await cardsApi.codes(cardId)).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt))[0];
    if (newest) {
      queue.push(owner.chatId, false, (chat, signal) => bot.api.sendMessage(chat, `Your payment code: ${newest.code}`, { protect_content: true }, signal as Signal));
    }
  };

  const timer = setInterval(look, POLL_MS);
  const stopListening = listen(databaseUrl, [VOYAGE_CHANNEL, 'card_otp'], (channel, payload) => {
    if (channel === VOYAGE_CHANNEL) void look();
    else sendCode(payload).catch(() => console.error('bot: a payment code was not sent'));
  }, () => void look());

  return {
    bot,
    stop: async () => {
      clearInterval(timer);
      await stopListening();
      await looking;
      queue.stop();
    },
  };
}

/** Runs the bot. Long polling stops when another copy polls too, which happens during a deploy: then it starts again. */
export function startBot(options: Options) {
  const { bot, stop } = createBot(options);
  let stopped = false;
  void (async () => {
    while (!stopped) {
      await bot.start({ allowed_updates: ['message'] }).catch((e: Error) => console.error('bot: polling stopped, starting again:', e.name));
      if (!stopped) await new Promise((r) => setTimeout(r, 3_000));
    }
  })();
  return async () => {
    stopped = true;
    await Promise.allSettled([bot.stop(), stop()]);
  };
}
