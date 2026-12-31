import { cards, ledger } from './schema';
import { expect, test } from 'vitest';
import { describeDb, testDb } from './testing';

describeDb('schema', () => {
  test('keeps micro-USDC exact and credits one source once', async () => {
    const { db } = await testDb();
    const share = { wallet: 'w', amount: 9_007_199_254_740_993n, kind: 'fee_share', ref: 'sig' } as const;
    await db.insert(ledger).values(share);
    await db.insert(ledger).values(share).onConflictDoNothing();
    const rows = await db.select().from(ledger);
    expect(rows.map((r) => r.amount)).toEqual([9_007_199_254_740_993n]);
  });

  test('allows one live card per wallet; a failed one does not count', async () => {
    const { db } = await testDb();
    const card = { owner: 'w', mode: 'live', type: 'online', status: 'active' } as const;
    await db.insert(cards).values({ ...card, id: 'a', status: 'failed' });
    await db.insert(cards).values({ ...card, id: 'b' });
    await expect(db.insert(cards).values({ ...card, id: 'c' })).rejects.toThrow();
    await db.insert(cards).values([{ ...card, id: 'd', mode: 'sandbox' }, { ...card, id: 'e', mode: 'sandbox' }]);
  });

  test('has no column for card secrets', async () => {
    const { pool } = await testDb();
    const { rows } = await pool.query(`select table_name || '.' || column_name as name from information_schema.columns
      where table_schema = 'public' and column_name ~* '(cvv|cvc|pan|number|otp|code|wallet_link|body|payload)'`);
    expect(rows).toEqual([]);
  });
});
