import { ApiError, scanInput } from '@lastout/core';
import { scans } from '@lastout/core/db';
import { createTerminalClient } from '@lastout/vibed/terminal';
import { Connection, PublicKey, type VersionedTransactionResponse } from '@solana/web3.js';
import { and, eq, lt, ne, or, sql } from 'drizzle-orm';
import { getDb } from '../shared/db';
import { readBody } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { analyze, type ScanResult } from './analyze';

const MAX_TRANSACTIONS = 200;
const PARALLEL = 5;

export interface ScanView { wallet: string; status: 'pending' | 'done' | 'failed'; result: ScanResult | null; at: string }
const view = (row: typeof scans.$inferSelect): Response => Response.json({
  wallet: row.wallet, status: row.status, result: row.result as ScanResult | null, at: row.updatedAt.toISOString(),
} satisfies ScanView);

/** Starts a scan, or answers with the one from the last 24 hours. The browser then asks `GET /api/scan/:wallet`. */
export async function startScan(req: Request) {
  const { wallet } = await readBody(req, scanInput);
  let address: PublicKey;
  try {
    address = new PublicKey(wallet);
  } catch {
    throw new ApiError(400, 'BAD_REQUEST', 'wallet: not a Solana address');
  }
  if (!process.env.RPC_URL) throw new ApiError(503, 'SCANNER_OFF', 'The scanner is not connected to Solana yet, so this wallet was not checked. Come back later.');
  const db = getDb();
  const read = async () => (await db.select().from(scans).where(eq(scans.wallet, wallet)))[0];
  const known = await read();
  if (known && !isStale(known)) return view(known);

  limit(req, 'scan', 5, 60 * 60_000);
  // Of two requests at once only one gets the row and starts the work.
  const [mine] = await db.insert(scans).values({ wallet, status: 'pending' }).onConflictDoUpdate({
    target: scans.wallet,
    set: { status: 'pending', result: null, updatedAt: sql`now()` },
    setWhere: or(
      and(eq(scans.status, 'done'), lt(scans.updatedAt, sql`now() - interval '1 day'`)),
      and(ne(scans.status, 'done'), lt(scans.updatedAt, sql`now() - interval '3 minutes'`)),
      eq(scans.status, 'failed'),
    ),
  }).returning();
  if (mine) void run(wallet, address);
  return view(mine ?? (await read())!);
}

export async function getScan(_: Request, wallet: string) {
  const [row] = await getDb().select().from(scans).where(eq(scans.wallet, wallet));
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'This wallet has not been scanned yet.');
  return view(row);
}

/** A pending scan older than three minutes was cut by a restart. */
function isStale(row: typeof scans.$inferSelect) {
  const age = Date.now() - row.updatedAt.getTime();
  return row.status === 'failed' || age > (row.status === 'done' ? 24 * 3600_000 : 3 * 60_000);
}

async function run(wallet: string, address: PublicKey) {
  const save = (status: 'done' | 'failed', result: ScanResult | null) =>
    getDb().update(scans).set({ status, result, updatedAt: sql`now()` }).where(eq(scans.wallet, wallet));
  try {
    const rpc = new Connection(process.env.RPC_URL!, 'confirmed');
    await save('done', await analyze(await transactions(rpc, address), wallet, (mint) => createTerminalClient().candles(mint, '1m')));
  } catch (e) {
    console.error('scan: failed', e instanceof Error ? e.name : '');
    await save('failed', null).catch(() => {});
  }
}

async function transactions(rpc: Connection, address: PublicKey) {
  const signatures = (await rpc.getSignaturesForAddress(address, { limit: MAX_TRANSACTIONS })).filter((s) => !s.err).map((s) => s.signature);
  const found: VersionedTransactionResponse[] = [];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let s = signatures.pop(); s; s = signatures.pop()) {
      const tx = await rpc.getTransaction(s, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
      if (tx) found.push(tx);
    }
  }));
  return found;
}
