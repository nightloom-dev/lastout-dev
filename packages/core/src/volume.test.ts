import { expect, test } from 'vitest';
import { trades, voyages } from './schema';
import { describeDb, testDb } from './testing';
import { voyageVolume } from './volume';

describeDb('voyageVolume', () => {
  test('adds what the passengers still hold to the lock of the captain', async () => {
    const { db } = await testDb();
    const at = new Date('2027-01-02T11:00:00Z');
    await db.insert(voyages).values({
      pda: 'ship', voyageId: '1', captain: 'captain', mint: 'mint', mode: 'blitz', initialAmount: '100', totalStaked: '18446744073709551000',
      headstartSecs: 60, createdAt: at, maxExpiryAt: at, autoHornAt: at,
    });
    const trade = (wallet: string, side: 'buy' | 'sell', tokenAmount: string, over: Partial<typeof trades.$inferInsert> = {}) =>
      ({ signature: `${wallet}-${side}-${tokenAmount}`, pda: 'ship', wallet, role: 'passenger' as const, side, tokenAmount, status: 'confirmed' as const, ...over });
    await db.insert(trades).values([
      trade('ann', 'buy', '500'),
      trade('ann', 'sell', '200'),
      // Sold more than bought aboard: counts as nothing, not against the others.
      trade('bob', 'buy', '50'),
      trade('bob', 'sell', '90'),
      trade('cat', 'buy', '7', { status: 'pending' }),
      trade('cat', 'buy', '8', { status: 'failed' }),
      trade('captain', 'buy', '900', { role: 'captain' }),
      trade('dan', 'buy', '600', { pda: 'other' }),
    ]);
    expect(await voyageVolume(db, 'ship')).toBe(18446744073709551300n);
    expect(await voyageVolume(db, 'unknown')).toBe(0n);
  });
});
