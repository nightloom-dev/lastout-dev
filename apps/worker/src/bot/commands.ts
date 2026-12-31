import { APP_NAME, voyagePhase } from '@lastout/core';
import * as schema from '@lastout/core/db';
import type { Bot, Context } from 'grammy';
import { and, count, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

export type Db = NodePgDatabase<typeof schema>;
/** The calls of the Cards API that the bot makes. */
export interface BotCards {
  freeze: (id: string, frozen: boolean, idempotencyKey: string) => Promise<unknown>;
  codes: (id: string) => Promise<{ code: string; kind: string; receivedAt: string }[]>;
}
const { authNonces, cards, follows, users, voyages } = schema;
const MAX_FOLLOWS = 20;

const HELP = `${APP_NAME} warns you when a captain sounds the horn.

/follow <voyage link or address> - get the alarm in this chat
/unfollow - stop all alarms here
In a private chat, after linking your wallet on the site:
/cards - your virtual card
/freeze, /unfreeze - block or allow payments
/codes - payment codes of the last 30 minutes`;

async function liveCard(db: Db, wallet: string) {
  const [card] = await db.select().from(cards).where(and(eq(cards.owner, wallet), eq(cards.mode, 'live'), ne(cards.status, 'failed')));
  return card;
}

/** Spends the code from the site. One chat holds one wallet: the last link wins. */
async function linkChat(db: Db, code: string, chatId: bigint) {
  return db.transaction(async (tx) => {
    const [row] = await tx.update(authNonces).set({ usedAt: sql`now()` }).where(and(
      eq(authNonces.nonce, code), eq(authNonces.purpose, 'telegram'), isNull(authNonces.usedAt), gt(authNonces.expiresAt, sql`now()`))).returning();
    if (!row) return false;
    await tx.update(users).set({ tgChatId: null }).where(eq(users.tgChatId, chatId));
    await tx.update(users).set({ tgChatId: chatId }).where(eq(users.wallet, row.wallet));
    return true;
  });
}

async function follow(db: Db, text: string, chatId: bigint) {
  const pda = /[1-9A-HJ-NP-Za-km-z]{32,44}/.exec(text)?.[0];
  if (!pda) return 'Send the link of a voyage: /follow <link>';
  const [voyage] = await db.select().from(voyages).where(eq(voyages.pda, pda));
  if (!voyage) return 'There is no such voyage.';
  if (voyagePhase(voyage, new Date()) !== 'active') return 'The horn of this voyage has already sounded.';
  const [mine] = await db.select({ n: count() }).from(follows).where(eq(follows.chatId, chatId));
  if ((mine?.n ?? 0) >= MAX_FOLLOWS) return `This chat already follows ${MAX_FOLLOWS} voyages. /unfollow removes them all.`;
  await db.insert(follows).values({ pda, chatId }).onConflictDoNothing();
  return 'Done. You will get the alarm here as soon as the horn sounds.';
}

export function addCommands(bot: Bot, db: Db, cardsApi: BotCards | undefined) {
  const chat = (ctx: Context) => BigInt(ctx.chat!.id);

  bot.command('start', async (ctx) => {
    const arg = ctx.match;
    if (arg.startsWith('v_')) return ctx.reply(await follow(db, arg.slice(2), chat(ctx)));
    if (!arg) return ctx.reply(HELP);
    if (ctx.chat.type !== 'private') return ctx.reply('Open this link in a private chat with me.');
    return ctx.reply(await linkChat(db, arg, chat(ctx))
      ? 'Your wallet is linked. Alarms of your voyages come here. /cards shows your virtual card.'
      : 'This link is used or too old. Get a new one on the site.');
  });
  bot.command('help', (ctx) => ctx.reply(HELP));
  bot.command('follow', async (ctx) => ctx.reply(await follow(db, ctx.match, chat(ctx))));
  bot.command('unfollow', async (ctx) => {
    const pda = /[1-9A-HJ-NP-Za-km-z]{32,44}/.exec(ctx.match)?.[0];
    await db.delete(follows).where(and(eq(follows.chatId, chat(ctx)), pda ? eq(follows.pda, pda) : undefined));
    return ctx.reply('Done. No more alarms here.');
  });

  /** Card commands work in a private chat only, and only for the card of the linked wallet. */
  const cardCommand = (name: string, run: (ctx: Context, card: typeof cards.$inferSelect, api: BotCards) => Promise<unknown>) =>
    bot.command(name, async (ctx) => {
      if (ctx.chat.type !== 'private') return ctx.reply('Cards work only in a private chat with me.');
      const [user] = await db.select().from(users).where(eq(users.tgChatId, chat(ctx)));
      if (!user) return ctx.reply('Link your wallet first: open "My earnings" on the site.');
      const card = await liveCard(db, user.wallet);
      if (!card) return ctx.reply('You have no live virtual card.');
      if (!cardsApi) return ctx.reply('Cards are not available right now.');
      return run(ctx, card, cardsApi).catch(() => ctx.reply('The card service does not answer. Try again in a minute.'));
    });
  const title = (card: typeof cards.$inferSelect) => `Virtual card${card.last4 ? ` •••• ${card.last4}` : ''}`;

  cardCommand('cards', (ctx, card) => ctx.reply(
    `${title(card)}: ${card.activationPending ? 'switching on' : card.status}. The number and the balance are on the site only.`));
  for (const name of ['freeze', 'unfreeze'] as const) {
    cardCommand(name, async (ctx, card, api) => {
      await api.freeze(card.id, name === 'freeze', `tg-${ctx.chat!.id}-${ctx.update.update_id}`);
      return ctx.reply(`${title(card)}: ${name === 'freeze' ? 'payments are blocked' : 'payments work again'}.`);
    });
  }
  cardCommand('codes', async (ctx, card, api) => {
    const codes = await api.codes(card.id);
    return ctx.reply(codes.length ? codes.map((c) => c.code).join('\n') : 'No codes in the last 30 minutes.', { protect_content: true });
  });
}
