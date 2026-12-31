import { payouts, trades } from '@lastout/core/db';
import { listen } from '@lastout/core/listen';
import type { Connection } from '@solana/web3.js';
import { eq } from 'drizzle-orm';
import { sendPayout, type Topup } from './payouts';
import { settleTrade, type Db } from './settle';

const TRADES_MS = 1_000;
const PAYOUTS_MS = 10_000;
const NO_FUNDS_MS = 5 * 60_000;

/** Reads pending trades from the chain. A trade that is not visible yet is asked for less and less often, up to once a minute. */
export function startTrades({ db, rpc, feeWallet }: { db: Db; rpc: Connection; feeWallet: string }) {
  const waiting = new Map<string, { tries: number; at: number }>();
  return every(TRADES_MS, 'trades', async () => {
    const pending = await db.select().from(trades).where(eq(trades.status, 'pending'));
    for (const trade of pending) {
      const wait = waiting.get(trade.signature);
      if (wait && wait.at > Date.now()) continue;
      const done = await settleTrade(db, rpc, feeWallet, trade).catch((e: Error) => {
        console.error('trades: not read', trade.signature, e.name);
        return false;
      });
      if (done) waiting.delete(trade.signature);
      else {
        const tries = (wait?.tries ?? 0) + 1;
        waiting.set(trade.signature, { tries, at: Date.now() + Math.min(60_000, 1_000 * 2 ** tries) });
      }
    }
  });
}

/** Sends new payouts at once, unanswered ones every 10 seconds, and those we had no money for every 5 minutes. */
export function startPayouts({ db, topup, databaseUrl }: { db: Db; topup: Topup; databaseUrl: string }) {
  let queue = Promise.resolve();
  const run = (status: 'created' | 'no_funds') => {
    queue = queue.then(async () => {
      for (const payout of await db.select().from(payouts).where(eq(payouts.status, status))) await sendPayout(db, topup, payout);
    }).catch((e: Error) => console.error('payouts: failed, next try soon:', e.name));
    return queue;
  };
  const stops = [
    every(PAYOUTS_MS, 'payouts', () => run('created')),
    every(NO_FUNDS_MS, 'payouts', () => run('no_funds')),
    listen(databaseUrl, ['payout'], () => void run('created')),
  ];
  return async () => {
    await Promise.all(stops.map((stop) => stop()));
    await queue;
  };
}

function every(ms: number, name: string, step: () => Promise<void>) {
  let stopped = false;
  void (async () => {
    while (!stopped) {
      await step().catch((e: Error) => console.error(`${name}: failed, next try soon:`, e.name));
      await new Promise((r) => setTimeout(r, ms).unref());
    }
  })();
  return async () => { stopped = true; };
}
