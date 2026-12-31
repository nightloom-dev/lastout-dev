import { voyages } from '@lastout/core/db';
import { inArray } from 'drizzle-orm';
import { withDb } from './db';
import { mintOf, seedVoyage, setHoldings, TOKENS, type TokenName, type VoyageName } from './stand';

// The database outlives a local run and the fake chain does not: voyages of the last run would have no account.
const names = Object.keys(TOKENS) as TokenName[];
await withDb(async (db) => {
  await db.delete(voyages).where(inArray(voyages.mint, names.map(mintOf)));
});
await setHoldings('Maiden', '0');
for (const name of ['Steady', 'Horn', 'Ashore', 'Aboard'] satisfies VoyageName[]) await seedVoyage(name);
