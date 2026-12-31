import { STOCK_MINTS, VOYAGE_CHANNEL } from '@lastout/core';
import * as schema from '@lastout/core/db';
import type { Connection, PublicKey } from '@solana/web3.js';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { decodeVoyage, programCalls } from './program';

export type Db = NodePgDatabase<typeof schema>;
const { voyageEvents, voyages } = schema;
const stocks: string[] = Object.values(STOCK_MINTS);

/**
 * Writes what one transaction did to our voyages. Safe to repeat and to run twice at once. Throws when the chain or the
 * database does not answer: the caller tries again later.
 */
export async function recordTransaction(db: Db, rpc: Connection, programId: PublicKey, signature: string) {
  const tx = await rpc.getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
  if (!tx) throw new Error('the transaction is not visible yet');
  if (tx.meta?.err) return;
  for (const call of programCalls(tx, programId)) {
    // `minContextSlot` refuses a node that is behind this transaction.
    const infos = await rpc.getMultipleAccountsInfo(call.accounts, { commitment: 'confirmed', minContextSlot: tx.slot });
    const [found] = infos.flatMap((info, i) => {
      const voyage = info?.owner.equals(programId) ? decodeVoyage(info.data) : null;
      return voyage ? [{ pda: call.accounts[i]!.toBase58(), voyage }] : [];
    });
    if (!found) {
      console.error('listener: no voyage account in', signature);
      continue;
    }
    await save(db, signature, call.type, call.ixIndex, new Date((tx.blockTime ?? Date.now() / 1000) * 1000), found);
  }
}

async function save(
  db: Db, signature: string, type: (typeof voyageEvents.$inferInsert)['type'], ixIndex: number, blockTime: Date,
  { pda, voyage }: { pda: string; voyage: NonNullable<ReturnType<typeof decodeVoyage>> },
) {
  await db.transaction(async (tx) => {
    // The account may be read twice out of order, and it only moves forward: a stake grows, a time is set once.
    await tx.insert(voyages).values({ pda, ...voyage, mode: stocks.includes(voyage.mint) ? 'conviction' : 'blitz' }).onConflictDoUpdate({
      target: voyages.pda,
      set: {
        totalStaked: sql`greatest(${voyages.totalStaked}, excluded.total_staked)`,
        hornAt: sql`coalesce(${voyages.hornAt}, excluded.horn_at)`,
        closedAt: sql`coalesce(${voyages.closedAt}, excluded.closed_at)`,
      },
    });
    const data = type === 'horn' ? { auto: false } : {};
    const added = await tx.insert(voyageEvents).values({ signature, ixIndex, pda, type, data, blockTime })
      .onConflictDoNothing().returning();
    if (added.length) await tx.execute(sql`select pg_notify(${VOYAGE_CHANNEL}, ${pda})`);
  });
}

/** The horn that sounds by the clock. It has no transaction, so its key is made from the voyage and can appear only once. */
export async function soundAutoHorns(db: Db) {
  await db.execute(sql`
    with due as (
      insert into voyage_events (signature, ix_index, pda, type, data, block_time)
      select 'auto:' || v.pda, 0, v.pda, 'horn', '{"auto": true}', v.auto_horn_at from voyages v
      where v.horn_at is null and v.auto_horn_at <= now()
        and not exists (select 1 from voyage_events e where e.signature = 'auto:' || v.pda)
      on conflict do nothing returning pda
    ) select pg_notify(${VOYAGE_CHANNEL}, pda) from due`);
}
