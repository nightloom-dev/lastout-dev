import { MAX_IMPACT_BPS, VOYAGE_CHANNEL, voyagePhase } from '@lastout/core';
import * as schema from '@lastout/core/db';
import { voyageVolume } from '@lastout/core/volume';
import { VibedError } from '@lastout/vibed/cards';
import { createTerminalClient, sellImpactBps, type TerminalClient } from '@lastout/vibed/terminal';
import { and, eq, isNull, ne, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

const { voyages } = schema;
type Db = NodePgDatabase<typeof schema>;
const CAPACITY_MS = 30_000;

const isActive = (voyage: typeof voyages.$inferSelect) => voyagePhase(voyage, new Date()) === 'active';

/**
 * Estimates for every active voyage how far the price falls if the whole ship leaves, and closes or reopens boarding.
 * A voyage that cannot be measured keeps its previous estimate.
 */
async function measureCapacity(db: Db, terminal: TerminalClient) {
  // The horn and the closing are stored; the auto-horn is only a time, so the phase is checked for each row.
  const open = await db.select().from(voyages).where(and(isNull(voyages.hornAt), isNull(voyages.closedAt)));
  for (const voyage of open.filter(isActive)) {
    const { pda, mint, captain } = voyage;
    try {
      const amount = await voyageVolume(db, pda);
      const impactBps = Number(await sellImpactBps(terminal, { wallet: captain, mint, amount }));
      // The horn may have sounded while the price sources were answering.
      if (!isActive(voyage)) continue;
      const boardingOpen = impactBps <= MAX_IMPACT_BPS;
      await db.transaction(async (tx) => {
        const changed = await tx.update(voyages).set({ impactBps, boardingOpen })
          .where(and(
            eq(voyages.pda, pda), isNull(voyages.hornAt), isNull(voyages.closedAt),
            or(isNull(voyages.impactBps), ne(voyages.impactBps, impactBps), ne(voyages.boardingOpen, boardingOpen)),
          ))
          .returning({ pda: voyages.pda });
        if (changed.length) await tx.execute(sql`select pg_notify(${VOYAGE_CHANNEL}, ${pda})`);
      });
    } catch (error) {
      console.error('capacity: not measured', pda, error instanceof VibedError ? error.message : 'error');
    }
  }
}

/** Measures at once and then every 30 seconds; a pass that is still running is not joined by another one. */
export function startCapacity({ db, terminal = createTerminalClient() }: { db: Db; terminal?: TerminalClient }) {
  let running = Promise.resolve();
  let busy = false;
  const run = () => {
    if (busy) return;
    busy = true;
    running = measureCapacity(db, terminal)
      .catch((e: Error) => console.error('capacity: failed, next try soon:', e.name))
      .finally(() => { busy = false; });
  };
  run();
  const timer = setInterval(run, CAPACITY_MS);
  return async () => {
    clearInterval(timer);
    await running;
  };
}
