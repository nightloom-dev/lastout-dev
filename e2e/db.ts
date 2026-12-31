import * as schema from '@lastout/core/db';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

/** The database the site under test uses: a scenario writes there what the chain would have caused. */
export async function withDb(run: (db: ReturnType<typeof connect>) => Promise<void>): Promise<void> {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await run(connect(pool));
  } finally {
    await pool.end();
  }
}
const connect = (pool: pg.Pool) => drizzle(pool, { schema });

/** The address of the voyage that is open in the tab. */
export const pdaOf = (url: string) => new URL(url).pathname.split('/').at(-1)!;
