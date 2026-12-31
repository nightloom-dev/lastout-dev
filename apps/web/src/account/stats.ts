import { sql } from 'drizzle-orm';
import { getDb } from '../shared/db';

/** Our own numbers only, each one counted from transactions that were read from the chain. */
export async function stats() {
  const { rows } = await getDb().execute(sql`select
    (select count(*) from voyages)::int as voyages,
    (select count(distinct wallet) from trades where status = 'confirmed' and role = 'passenger')::int as passengers,
    (select coalesce(sum(usdc_amount), 0) from trades where status = 'confirmed')::text as "volumeUsdc",
    (select coalesce(sum(amount), 0) from ledger where kind = 'fee_share')::text as "captainEarningsUsdc"`);
  return Response.json(rows[0], { headers: { 'cache-control': 'public, max-age=5' } });
}
