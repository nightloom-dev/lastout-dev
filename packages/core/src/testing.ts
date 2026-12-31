import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, onTestFinished } from 'vitest';
import * as schema from './db/schema.ts';

// Tests that need PostgreSQL get a real, empty database each. In CI the server is mandatory; on a laptop without one
// these tests are skipped and show up as skipped.
const server = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres';

async function onServer(sql: string) {
  const client = new pg.Client({ connectionString: server });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

const available = Boolean(process.env.CI) || (await onServer('select 1').then(() => true, () => false));
export const describeDb = describe.skipIf(!available);

/** A migrated database for one test; it is dropped when the test ends. */
export async function testDb() {
  const name = `lastout_test_${randomBytes(6).toString('hex')}`;
  await onServer(`create database ${name}`);
  const url = new URL(server);
  url.pathname = name;
  const pool = new pg.Pool({ connectionString: url.href });
  pool.on('error', () => {}); // `drop … with (force)` cuts connections that a test left open
  onTestFinished(async () => {
    await pool.end();
    await onServer(`drop database ${name} with (force)`);
  });
  const db = drizzle(pool, { schema });
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) });
  return { db, pool, url: url.href };
}
