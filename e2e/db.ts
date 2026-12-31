import * as schema from '@lastout/core/db';
import { drizzle } from 'drizzle-orm/node-postgres';
import { execFileSync } from 'node:child_process';
import pg from 'pg';

/** The database the site under test uses: a scenario writes there what the chain would have caused. */
export async function withDb(run: (db: ReturnType<typeof connect>) => Promise<void>, url = process.env.DATABASE_URL): Promise<void> {
  const pool = new pg.Pool({ connectionString: url });
  try {
    await run(connect(pool));
  } finally {
    await pool.end();
  }
}
const connect = (pool: pg.Pool) => drizzle(pool, { schema });

/** A database next to the shared one, for a scenario that must not see the voyages of the others. */
export function ownDatabase(suffix: string): string {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname += `_${suffix}`;
  execFileSync('npx', ['tsx', 'e2e/prepare-db.ts'], { env: { ...process.env, DATABASE_URL: url.href } });
  return url.href;
}

/** The address of the voyage that is open in the tab. */
export const pdaOf = (url: string) => new URL(url).pathname.split('/').at(-1)!;
