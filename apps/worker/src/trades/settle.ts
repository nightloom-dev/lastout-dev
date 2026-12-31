import { CAPTAIN_SHARE_BPS, VOYAGE_CHANNEL } from '@lastout/core';
import * as schema from '@lastout/core/db';
import type { Connection } from '@solana/web3.js';
import { and, eq, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { readTrade } from './read';

export type Db = NodePgDatabase<typeof schema>;
const { ledger, trades, voyages } = schema;
type Trade = typeof trades.$inferSelect;

/**
 * Reads one pending trade from the chain and credits the captain. False: not possible yet, ask again later. The change of the
 * status, the share and the notification are one database transaction, so a repeat cannot credit twice.
 */
export async function settleTrade(db: Db, rpc: Connection, feeWallet: string, trade: Trade): Promise<boolean> {
  // The captain buys before the voyage is on the chain, and the token is known only from the voyage.
  const [voyage] = await db.select().from(voyages).where(eq(voyages.pda, trade.pda));
  const tx = voyage && await rpc.getTransaction(trade.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
  if (!tx) return false;

  const facts = tx.meta?.err ? null : readTrade(tx, { ...trade, mint: voyage.mint }, feeWallet);
  const pending = and(eq(trades.signature, trade.signature), eq(trades.status, 'pending'));
  await db.transaction(async (t) => {
    if (!facts) {
      await t.update(trades).set({ status: 'failed' }).where(pending);
      return;
    }
    const done = await t.update(trades).set({
      status: 'confirmed', tokenAmount: String(facts.tokenAmount), usdcAmount: facts.usdcAmount, partnerFee: facts.partnerFee,
      blockTime: new Date((tx.blockTime ?? Date.now() / 1000) * 1000),
    }).where(pending).returning();
    if (!done.length) return;

    // The wallet decides, not the stored role: a captain earns nothing on the own trades.
    if (trade.wallet !== voyage.captain) {
      const amount = facts.partnerFee * CAPTAIN_SHARE_BPS / 10_000n;
      if (amount > 0n) await t.insert(ledger).values({ wallet: voyage.captain, amount, kind: 'fee_share', ref: trade.signature }).onConflictDoNothing();
    } else if (trade.side === 'buy') {
      await t.update(voyages).set({
        entryPrice: sql`coalesce(${voyages.entryPrice}, round(${facts.usdcAmount}::numeric * (10::numeric ^ ${facts.decimals}::int) / (${String(facts.tokenAmount)}::numeric * 1000000), 18))`,
      }).where(eq(voyages.pda, trade.pda));
    }
    await t.execute(sql`select pg_notify(${VOYAGE_CHANNEL}, ${trade.pda})`);
  });
  return true;
}
