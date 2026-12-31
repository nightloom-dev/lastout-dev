import { and, eq } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { trades, voyages } from './schema';

/**
 * Base units that leave together if the whole ship sells: the captain's lock plus what every passenger still holds by the
 * confirmed trades. A passenger may sell tokens bought elsewhere, so nobody's holding counts below zero.
 */
export async function voyageVolume(db: NodePgDatabase<Record<string, unknown>>, pda: string): Promise<bigint> {
  const [voyage] = await db.select({ locked: voyages.totalStaked }).from(voyages).where(eq(voyages.pda, pda));
  const confirmed = await db.select({ wallet: trades.wallet, side: trades.side, amount: trades.tokenAmount }).from(trades)
    .where(and(eq(trades.pda, pda), eq(trades.role, 'passenger'), eq(trades.status, 'confirmed')));
  const held = new Map<string, bigint>();
  for (const { wallet, side, amount } of confirmed) {
    const change = BigInt(amount!);
    held.set(wallet, (held.get(wallet) ?? 0n) + (side === 'buy' ? change : -change));
  }
  return [...held.values()].reduce((sum, n) => (n > 0n ? sum + n : sum), BigInt(voyage?.locked ?? 0));
}
