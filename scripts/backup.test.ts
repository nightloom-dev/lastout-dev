import { ledger, users, voyageEvents } from '@lastout/core/db';
import { describeDb, testDb } from '@lastout/core/testing';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { expect, onTestFinished, test } from 'vitest';

const backup = (args: string[], env: Partial<Record<string, string>>) => {
  const { status, stdout, stderr } = spawnSync(path.join(import.meta.dirname, 'backup'), args, { env: { NODE_ENV: 'test', PATH: process.env.PATH, ...env }, encoding: 'utf8' });
  return { status, stdout: stdout.trim(), output: stdout + stderr };
};
const folder = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'backup-'));
  onTestFinished(() => rmSync(dir, { recursive: true }));
  return dir;
};

describeDb('scripts/backup', () => {
  test('a snapshot fills an empty database with the same rows', { timeout: 30_000 }, async () => {
    const { db, pool, url } = await testDb();
    const share = { wallet: 'w', amount: 9_007_199_254_740_993n, kind: 'fee_share', ref: 's1' } as const;
    await db.insert(ledger).values(share);
    await db.insert(users).values({ wallet: 'w', handle: 'ahab', tgChatId: -1001234567890n });
    await db.insert(voyageEvents).values({ signature: 's', ixIndex: 0, pda: 'v', type: 'horn', data: { auto: true }, blockTime: new Date('2027-01-02T12:00:00.123Z') });

    const dir = folder();
    const made = backup([dir], { DATABASE_URL: url });
    expect(made.status, made.output).toBe(0);
    expect(made.stdout).toMatch(/lastout-\d{8}T\d{6}Z\.dump$/);
    expect(readdirSync(dir)).toEqual([path.basename(made.stdout)]);
    expect(statSync(made.stdout).mode & 0o077).toBe(0);

    const copy = new URL(url);
    copy.pathname += '_copy';
    await pool.query(`create database ${copy.pathname.slice(1)}`);
    const copyPool = new pg.Pool({ connectionString: copy.href });
    onTestFinished(async () => {
      await copyPool.end();
      await pool.query(`drop database ${copy.pathname.slice(1)}`);
    });
    const restored = backup(['restore', made.stdout], { RESTORE_URL: copy.href });
    expect(restored.status, restored.output).toBe(0);

    const other = drizzle(copyPool);
    for (const table of [ledger, users, voyageEvents]) expect(await other.select().from(table)).toEqual(await db.select().from(table));
    // The copy is a working database: the migrations know they are done, and the rules and counters are in place.
    await migrate(other, { migrationsFolder: path.join(import.meta.dirname, '../packages/core/drizzle') });
    await expect(other.insert(ledger).values(share)).rejects.toThrow();
    const [next] = await other.insert(ledger).values({ ...share, ref: 's2' }).returning();
    expect(next!.id).toBeGreaterThan(1n);

    const again = backup(['restore', made.stdout], { RESTORE_URL: copy.href });
    expect([again.status, again.output]).toEqual([1, 'the database is not empty, nothing was changed\n']);
  });

  test('a failure leaves no file behind and does not print the password', async () => {
    const dir = folder();
    for (const env of [{}, { DATABASE_URL: 'postgres://u:hunter2@127.0.0.1:1/x' }, { DATABASE_URL: 'http://u:hunter2@h/x' }, { DATABASE_URL: 'postgres://u:hunter2@h:port/x' }]) {
      const { status, output } = backup([dir], env);
      expect(status).toBe(1);
      expect(output).not.toContain('hunter2');
    }
    expect(readdirSync(dir)).toEqual([]);
    writeFileSync(path.join(dir, 'broken.dump'), 'not a dump');
    expect(backup(['restore', path.join(dir, 'broken.dump')], { RESTORE_URL: (await testDb()).url }).status).toBe(1);
  });
});
