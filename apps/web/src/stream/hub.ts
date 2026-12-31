import { VOYAGE_CHANNEL, type StreamEvent, unlockTime } from '@lastout/core';
import { payouts, trades, voyageEvents, voyages } from '@lastout/core/db';
import { listen } from '@lastout/core/listen';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Db } from '../shared/db';

type Send = (event: StreamEvent) => void;
type Voyage = typeof voyages.$inferSelect;
type VoyageEvent = typeof voyageEvents.$inferSelect;

function toStream(e: VoyageEvent, voyage: Voyage): StreamEvent {
  const base = { pda: e.pda, at: e.blockTime.toISOString() };
  if (e.type !== 'horn') return { ...base, type: e.type };
  return { ...base, type: 'horn', unlockAt: unlockTime(voyage).toISOString(), auto: (e.data as { auto?: boolean }).auto === true };
}

/**
 * One per process. A notification only says that a voyage changed: the hub reads its rows and sends the ones it has not sent
 * yet. After a lost connection it does the same for all voyages, so nothing is skipped and nothing is sent twice.
 */
export function createHub(db: Db, databaseUrl: string) {
  const clients = new Set<Send>();
  const sent = new Set<string>();
  const capacity = new Map<string, string>();

  /** Rows that are new since the last look, the oldest first. */
  const collect = async (pda?: string) => {
    // All reads come before the first mark: a failed read must not leave rows marked as sent.
    const events = await db.select().from(voyageEvents).innerJoin(voyages, eq(voyages.pda, voyageEvents.pda))
      .where(pda ? eq(voyageEvents.pda, pda) : undefined);
    const done = await db.select().from(trades)
      .where(and(eq(trades.status, 'confirmed'), isNotNull(trades.blockTime), pda ? eq(trades.pda, pda) : undefined));
    const measured = await db.select().from(voyages).where(and(isNotNull(voyages.impactBps), pda ? eq(voyages.pda, pda) : undefined));

    const paid = pda ? [] : await db.select().from(payouts).where(eq(payouts.status, 'completed'));

    const found: { at: number; event: StreamEvent }[] = [];
    const isNew = (key: string) => !sent.has(key) && Boolean(sent.add(key));
    for (const { voyage_events: e, voyages: v } of events) {
      if (isNew(`${e.signature}:${e.ixIndex}`)) found.push({ at: e.blockTime.getTime(), event: toStream(e, v) });
    }
    for (const t of done) {
      if (!isNew(t.signature)) continue;
      const event = { type: 'trade', pda: t.pda, wallet: t.wallet, side: t.side, usdc: String(t.usdcAmount ?? 0n), at: t.blockTime!.toISOString() } as const;
      found.push({ at: t.blockTime!.getTime(), event });
    }
    for (const p of paid) {
      if (!isNew(p.id)) continue;
      found.push({ at: Date.now(), event: { type: 'payout', wallet: p.wallet, amount: String(p.amount), at: p.createdAt.toISOString() } });
    }
    for (const v of measured) {
      const state = `${v.impactBps}:${v.boardingOpen}`;
      if (capacity.get(v.pda) === state) continue;
      capacity.set(v.pda, state);
      found.push({ at: Date.now(), event: { type: 'capacity', pda: v.pda, impactBps: v.impactBps!, boardingOpen: v.boardingOpen } });
    }
    return found.sort((a, b) => a.at - b.at).map((f) => f.event);
  };

  // The history from before the start is not news. Reads go one after another to keep the order.
  let ready = false;
  let queue = Promise.resolve();
  const refresh = (pda?: string) => {
    queue = queue.then(async () => {
      const events = await collect(pda);
      if (ready) for (const event of events) for (const send of clients) send(event);
      ready = true;
    }).catch((e: Error) => console.error('stream: read failed', e.name));
    return queue;
  };
  const stop = listen(databaseUrl, [VOYAGE_CHANNEL, 'payout'], (channel, pda) => void refresh(ready && channel === VOYAGE_CHANNEL ? pda : undefined), () => void refresh());

  return {
    stop,
    async subscribe(send: Send, pda?: string) {
      const filtered: Send = (e) => { if (!pda || ('pda' in e && e.pda === pda)) send(e); };
      clients.add(filtered);
      // A tab that was offline when the horn sounded gets it now; for the others it is a harmless repeat.
      if (pda) {
        const [horn] = await db.select().from(voyageEvents).innerJoin(voyages, eq(voyages.pda, voyageEvents.pda))
          .where(and(eq(voyageEvents.pda, pda), eq(voyageEvents.type, 'horn'))).orderBy(desc(voyageEvents.blockTime)).limit(1);
        if (horn) send(toStream(horn.voyage_events, horn.voyages));
      }
      return () => void clients.delete(filtered);
    },
  };
}
