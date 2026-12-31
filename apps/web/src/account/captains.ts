import { ApiError } from '@lastout/core';
import { trades, users, voyages } from '@lastout/core/db';
import { Connection, PublicKey } from '@solana/web3.js';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from '../shared/db';
import { captainMetrics, type CaptainMetrics } from './metrics';

export interface CaptainView extends CaptainMetrics {
  wallet: string;
  handle: string | null;
  isGenesis: boolean;
  /** The place among captains with enough closed voyages; null for a new one. */
  place: number | null;
}
export interface CaptainProfile extends CaptainView {
  /** The same token in the captain's own wallet, outside the lock. `amount` is null when the chain did not answer. */
  unlocked: { mint: string; amount: string | null }[];
}

async function deck(): Promise<CaptainView[]> {
  const db = getDb();
  const [allVoyages, allTrades, allUsers] = await Promise.all([
    db.select().from(voyages), db.select().from(trades).where(eq(trades.status, 'confirmed')),
    db.select().from(users).where(inArray(users.wallet, db.select({ w: voyages.captain }).from(voyages))),
  ]);
  const now = new Date();
  const captains = [...new Set(allVoyages.map((v) => v.captain))].map((wallet) => {
    const mine = allVoyages.filter((v) => v.captain === wallet);
    const user = allUsers.find((u) => u.wallet === wallet);
    const pdas = new Set(mine.map((v) => v.pda));
    return { wallet, handle: user?.handle ?? null, isGenesis: user?.isGenesis ?? false, place: null as number | null, ...captainMetrics(mine, allTrades.filter((t) => pdas.has(t.pda)), now) };
  });
  const byRoi = (a: CaptainMetrics, b: CaptainMetrics) => (b.crewRoiPercent ?? -Infinity) - (a.crewRoiPercent ?? -Infinity) || b.closedVoyages - a.closedVoyages;
  const ranked = captains.filter((c) => !c.isNew).sort(byRoi).map((c, i) => ({ ...c, place: i + 1 }));
  return [...ranked, ...captains.filter((c) => c.isNew).sort((a, b) => b.voyages.length - a.voyages.length)];
}

export async function listCaptains() {
  return Response.json({ captains: await deck() }, { headers: { 'cache-control': 'public, max-age=10' } });
}

/** `/api/captains/:handle`, by the name or by the wallet: a captain may have no name. */
export async function getCaptain(_: Request, handle: string) {
  const captain = (await deck()).find((c) => c.handle === handle || c.wallet === handle);
  if (!captain) throw new ApiError(404, 'NOT_FOUND', 'There is no such captain.');
  const mints = [...new Set(captain.voyages.filter((v) => v.phase !== 'closed').map((v) => v.mint))];
  const unlocked = await Promise.all(mints.map(async (mint) => ({ mint, amount: await walletBalance(captain.wallet, mint) })));
  return Response.json({ ...captain, unlocked } satisfies CaptainProfile, { headers: { 'cache-control': 'public, max-age=30' } });
}

const CACHE_MS = 60_000;
const balances = new Map<string, { at: number; amount: string }>();

async function walletBalance(wallet: string, mint: string): Promise<string | null> {
  const key = `${wallet}:${mint}`;
  const known = balances.get(key);
  if (known && known.at > Date.now() - CACHE_MS) return known.amount;
  if (!process.env.RPC_URL) return null;
  try {
    const { value } = await new Connection(process.env.RPC_URL, 'confirmed').getParsedTokenAccountsByOwner(new PublicKey(wallet), { mint: new PublicKey(mint) });
    const parts = value.map((a) => a.account.data.parsed.info.tokenAmount as { amount: string; decimals: number });
    const units = String(parts.reduce((n, p) => n + BigInt(p.amount), 0n)).padStart((parts[0]?.decimals ?? 0) + 1, '0');
    const point = units.length - (parts[0]?.decimals ?? 0);
    const amount = point === units.length ? units : `${units.slice(0, point)}.${units.slice(point)}`.replace(/\.?0+$/, '');
    balances.set(key, { at: Date.now(), amount });
    return amount;
  } catch {
    return known?.amount ?? null;
  }
}
