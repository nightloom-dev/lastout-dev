import { listen } from '@lastout/core/listen';
import { voyageEvents } from '@lastout/core/db';
import type { Connection, PublicKey } from '@solana/web3.js';
import { recordTransaction, soundAutoHorns, type Db } from './record';

const POLL_MS = 5_000;

/**
 * Two channels bring the same signatures: the subscription is fast, the poll does not lose anything. The poll starts from the
 * whole history of the program and skips what is already in the table, so there is no cursor to keep between restarts.
 */
export function startListener({ db, rpc, programId, databaseUrl }: { db: Db; rpc: Connection; programId: PublicKey; databaseUrl: string }) {
  let stopped = false;
  let last: string | undefined;
  let caughtUp = false;

  const poll = async () => {
    const fresh: string[] = [];
    for (let before: string | undefined; ;) {
      const page = await rpc.getSignaturesForAddress(programId, { until: last, before }, 'confirmed');
      fresh.push(...page.map((s) => (s.err ? '' : s.signature)));
      if (page.length < 1000) break;
      before = page.at(-1)!.signature;
    }
    const known = last ? new Set() : new Set((await db.select({ s: voyageEvents.signature }).from(voyageEvents)).map((r) => r.s));
    // The oldest first: when one fails, it and everything after it are read again in the next round.
    for (const signature of fresh.reverse()) {
      if (!signature) continue;
      if (!known.has(signature)) await recordTransaction(db, rpc, programId, signature);
      last = signature;
    }
    caughtUp = true;
  };

  /** A signature from the subscription or from the site: the node may need a moment to show the transaction. */
  const record = async (signature: string) => {
    for (let attempt = 0; attempt < 5 && !stopped; attempt++) {
      try {
        return await recordTransaction(db, rpc, programId, signature);
      } catch {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  };

  const loop = async (name: string, everyMs: number, step: () => Promise<void>) => {
    while (!stopped) {
      await step().catch((e: Error) => console.error(`listener: ${name} failed, next try soon:`, e.name));
      await new Promise((r) => setTimeout(r, everyMs));
    }
  };
  void loop('poll', POLL_MS, poll);
  // Not before the first full read: the captain's own horn may still be waiting there after a stop.
  void loop('auto-horn', 1_000, async () => { if (caughtUp) await soundAutoHorns(db); });

  const subscription = rpc.onLogs(programId, (logs) => void (logs.err || record(logs.signature)), 'confirmed');
  const stopSync = listen(databaseUrl, ['sync'], (_, signature) => void record(signature));

  return async () => {
    stopped = true;
    await Promise.allSettled([rpc.removeOnLogsListener(subscription), stopSync()]);
  };
}
