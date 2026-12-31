import { STOCK_MINTS, unlockTime } from '@lastout/core';
import { alarms, follows, trades, users, voyageEvents, voyages } from '@lastout/core/db';
import { InlineKeyboard, type Api } from 'grammy';
import { and, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { Db } from './commands';
import type { createQueue, Signal } from './queue';

/** A horn found late is still worth a message for this long after the captain became free. */
const LATE_MS = 5 * 60_000;

/** In a browser inside Telegram there is no wallet, so the first button opens the voyage inside Phantom. */
function alarmButtons(siteUrl: string, pda: string) {
  const page = `${new URL(siteUrl).origin}/v/${pda}`;
  return new InlineKeyboard()
    .url('Leave in Phantom', `https://phantom.app/ul/browse/${encodeURIComponent(page)}?ref=${encodeURIComponent(new URL(siteUrl).origin)}`).row()
    .url('Other wallets', page);
}

function alarmText(voyage: typeof voyages.$inferSelect, auto: boolean, now: number) {
  const stock = Object.entries(STOCK_MINTS).find(([, mint]) => mint === voyage.mint)?.[0];
  const token = stock ?? `${voyage.mint.slice(0, 4)}…${voyage.mint.slice(-4)}`;
  const unlock = unlockTime(voyage);
  const left = Math.ceil((unlock.getTime() - now) / 1000);
  const time = `${unlock.toISOString().slice(11, 19)} UTC`;
  return `${auto ? 'AUTO-HORN' : 'HORN'}: ${token}\n${left > 0
    ? `The captain can leave in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}, at ${time}.`
    : `The captain is free to leave since ${time}.`}`;
}

/**
 * Sends each horn once to every chat that follows the voyage and to passengers with a linked chat. `alarms` keeps what Telegram
 * has accepted, so a restarted worker sends only the rest. Only a crash between the answer and the row repeats a message.
 */
export function createAlarm(db: Db, api: Api, queue: ReturnType<typeof createQueue>, siteUrl: string) {
  /** In the queue of this process, or already out. */
  const sent = new Set<string>();
  return async () => {
    const now = Date.now();
    const horns = await db.select().from(voyageEvents).innerJoin(voyages, eq(voyages.pda, voyageEvents.pda))
      // The longest headstart is 10 minutes, so an older horn is history.
      .where(and(eq(voyageEvents.type, 'horn'), gt(voyageEvents.blockTime, sql`now() - interval '20 minutes'`)));
    for (const { voyages: voyage, voyage_events: event } of horns) {
      if (unlockTime(voyage).getTime() + LATE_MS < now) continue;
      const chats = await db.select({ id: follows.chatId }).from(follows).where(eq(follows.pda, voyage.pda)).union(
        db.select({ id: sql<bigint>`${users.tgChatId}`.mapWith(users.tgChatId).as('chat_id') }).from(users).innerJoin(trades, eq(trades.wallet, users.wallet))
          .where(and(eq(trades.pda, voyage.pda), eq(trades.status, 'confirmed'), isNotNull(users.tgChatId))));
      const arrived = new Set((await db.select({ id: alarms.chatId }).from(alarms).where(eq(alarms.pda, voyage.pda))).map((a) => a.id));
      const auto = (event.data as { auto?: boolean }).auto === true;
      for (const { id } of chats) {
        const key = `${voyage.pda}:${id}`;
        if (sent.has(key) || arrived.has(id)) continue;
        sent.add(key);
        // The text is made when the message leaves, so the time in it is right after a wait too.
        queue.push(id, true, async (chat, signal) => {
          sent.add(`${voyage.pda}:${chat}`); // a group may have got a new id on the way
          await api.sendMessage(chat, alarmText(voyage, auto, Date.now()), { reply_markup: alarmButtons(siteUrl, voyage.pda) }, signal as Signal);
          // The message is out: a failure to write it down must not send it again.
          await db.insert(alarms).values({ pda: voyage.pda, chatId: BigInt(chat) }).onConflictDoNothing()
            .catch((e: Error) => console.error('bot: a sent alarm was not written down', e.name));
        }, unlockTime(voyage).getTime() + LATE_MS);
      }
    }
  };
}
