import * as schema from '@lastout/core/db';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

const open = () => {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  // Without a listener a dropped idle connection would stop the process.
  pool.on('error', (e) => console.error('db: idle connection lost', e.name));
  return drizzle(pool, { schema });
};
export type Db = ReturnType<typeof open>;

// Kept on globalThis: in development every reload runs this module again.
const store = globalThis as { lastoutDb?: Db };
export const getDb = () => (store.lastoutDb ??= open());
