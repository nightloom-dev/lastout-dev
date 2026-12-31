import { expect, test } from 'vitest';
import { describeDb, testDb } from '../testing.ts';
import { ledger } from './schema.ts';

describeDb('schema', () => {
  test('keeps micro-USDC exact and credits one source once', async () => {
    const { db } = await testDb();
    const share = { wallet: 'w', amount: 9_007_199_254_740_993n, kind: 'fee_share', ref: 'sig' } as const;
    await db.insert(ledger).values(share);
    await db.insert(ledger).values(share).onConflictDoNothing();
    const rows = await db.select().from(ledger);
    expect(rows.map((r) => r.amount)).toEqual([9_007_199_254_740_993n]);
  });

  test('has no column for card secrets', async () => {
    const { pool } = await testDb();
    const { rows } = await pool.query(`select table_name || '.' || column_name as name from information_schema.columns
      where table_schema = 'public' and column_name ~* '(cvv|cvc|pan|number|otp|code|wallet_link|body|payload)'`);
    expect(rows).toEqual([]);
  });
});
