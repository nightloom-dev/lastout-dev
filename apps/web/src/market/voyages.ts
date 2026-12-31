import { ApiError, type TradeView, type VoyageListOutput, type VoyageOutput, type VoyageView } from '@lastout/core';
import { trades, users, voyages } from '@lastout/core/db';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Db } from '../shared/db';
import { chainTime } from './chain-time';

const selectVoyages = (db: Db) =>
  db.select({ voyage: voyages, handle: users.handle, isGenesis: users.isGenesis })
    .from(voyages)
    .leftJoin(users, eq(users.wallet, voyages.captain));

type Row = Awaited<ReturnType<typeof selectVoyages>>[number];

function view({ voyage: v, handle, isGenesis }: Row): VoyageView {
  return {
    ...v,
    captainHandle: handle,
    isGenesis: isGenesis ?? false,
    createdAt: v.createdAt.toISOString(),
    maxExpiryAt: v.maxExpiryAt.toISOString(),
    hornAt: v.hornAt?.toISOString() ?? null,
    autoHornAt: v.autoHornAt.toISOString(),
    closedAt: v.closedAt?.toISOString() ?? null,
  };
}

/** Every voyage, open and closed, newest first. */
export async function listVoyages(db: Db): Promise<VoyageListOutput> {
  const rows = await selectVoyages(db).orderBy(desc(voyages.createdAt));
  // The time of the chain only corrects the timers of voyages: an empty list does not depend on the node.
  return { voyages: rows.map(view), chainTime: rows.length ? await chainTime() : new Date().toISOString() };
}

/** One voyage with the trades the chain has confirmed, oldest first. */
export async function readVoyage(db: Db, pda: string): Promise<VoyageOutput> {
  const [row] = await selectVoyages(db).where(eq(voyages.pda, pda));
  if (!row) throw new ApiError(404, 'VOYAGE_NOT_FOUND', 'There is no voyage at this address.');
  const [confirmed, time] = await Promise.all([
    db.select().from(trades).where(and(eq(trades.pda, pda), eq(trades.status, 'confirmed'))).orderBy(asc(trades.blockTime)),
    chainTime(),
  ]);
  return {
    voyage: view(row),
    // A trade is marked confirmed together with its amounts and block time, all read from the chain.
    trades: confirmed.map((t): TradeView => ({
      signature: t.signature,
      wallet: t.wallet,
      role: t.role,
      side: t.side,
      tokenAmount: t.tokenAmount!,
      usdcAmount: String(t.usdcAmount!),
      at: t.blockTime!.toISOString(),
    })),
    chainTime: time,
  };
}
