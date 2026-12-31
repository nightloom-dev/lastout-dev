import * as schema from '@lastout/core/db';
import { Connection, PublicKey } from '@solana/web3.js';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { startBot } from './bot';
import { startHealthServer } from './health.ts';
import { startListener } from './listener';
import { startTrades } from './trades';

// Each loop of the worker is started here by one line; a loop never throws out of its own interval.
const server = startHealthServer(Number(process.env.WORKER_PORT) || 8081);

const { DATABASE_URL: databaseUrl, RPC_URL, RPC_WS_URL, FEE_WALLET, TELEGRAM_BOT_TOKEN, NEXT_PUBLIC_PROGRAM_ID, NEXT_PUBLIC_SITE_URL } = process.env;
const stops: (() => Promise<void>)[] = [];

if (databaseUrl) {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  // Without a listener a dropped idle connection would stop the process.
  pool.on('error', (e) => console.error('db: idle connection lost', e.name));
  const db = drizzle(pool, { schema });
  const rpc = RPC_URL ? new Connection(RPC_URL, { commitment: 'confirmed', wsEndpoint: RPC_WS_URL }) : null;
  if (rpc && NEXT_PUBLIC_PROGRAM_ID) {
    stops.push(startListener({ db, rpc, programId: new PublicKey(NEXT_PUBLIC_PROGRAM_ID), databaseUrl }));
  } else console.warn('listener: off, RPC_URL or NEXT_PUBLIC_PROGRAM_ID is not set');
  // Without the wallet every fee would be read as zero, so nothing is read at all.
  if (rpc && FEE_WALLET) stops.push(startTrades({ db, rpc, feeWallet: FEE_WALLET }));
  else console.warn('trades: off, RPC_URL or FEE_WALLET is not set');
  if (TELEGRAM_BOT_TOKEN && NEXT_PUBLIC_SITE_URL) stops.push(startBot({ db, databaseUrl, token: TELEGRAM_BOT_TOKEN, siteUrl: NEXT_PUBLIC_SITE_URL }));
  else console.warn('bot: off, TELEGRAM_BOT_TOKEN or NEXT_PUBLIC_SITE_URL is not set');
} else console.warn('worker: DATABASE_URL is not set, only the health check runs');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await Promise.allSettled(stops.map((stop) => stop()));
    server.close(() => process.exit(0));
  });
}
