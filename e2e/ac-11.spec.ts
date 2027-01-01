import { voyageEvents, voyages } from '@lastout/core/db';
import { openVoyage, soundHorn, voyageAddress, withdraw } from '@lastout/core/program';
import { expect, test } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { asc, eq } from 'drizzle-orm';
import { fakeChain } from './chain';
import { withDb } from './db';
import { startWorker } from './worker';

test('a horn that sounds while the worker is down reaches the open tab, once', async ({ page }) => {
  test.setTimeout(90_000);
  const key = () => Keypair.generate().publicKey;
  const [programId, captain, mint, tokenProgram] = [key(), key(), key(), key()];
  const voyage = { programId, captain, mint, tokenProgram, voyageId: 1n };
  const address = voyageAddress(programId, captain, mint, 1n);
  const pda = address.toBase58();
  const now = BigInt(Math.floor(Date.now() / 1000));
  const account = {
    captain, mint, token_program: tokenProgram, voyage_id: 1n, initial_amount: 5n, total_staked: 5n, headstart_secs: 60n,
    created_at: now, max_expiry_ts: now + 7200n, horn_ts: 0n, closed_at: 0n, bump: 255,
  };
  const chain = await fakeChain(programId, address);
  // Nothing listens on this port: only the poll can find what the subscription would have brought.
  const env = { RPC_URL: chain.url, RPC_WS_URL: 'ws://127.0.0.1:9', NEXT_PUBLIC_PROGRAM_ID: programId.toBase58() };
  let stopWorker = await startWorker(env);
  try {
    await withDb(async (db) => {
      const events = async () => (await db.select().from(voyageEvents).where(eq(voyageEvents.pda, pda)).orderBy(asc(voyageEvents.signature)))
        .map((e) => [e.signature, e.type]);
      const feed = page.getByRole('region', { name: 'Events' });
      // The other scenarios sound horns at the same time, so only the lines of this voyage count.
      const name = `${mint.toBase58().slice(0, 4)}…${mint.toBase58().slice(-4)}`;
      const line = (text: string) => feed.getByRole('listitem').filter({ hasText: `${name}: ${text}` });
      const horns = line('captain sounded the horn');

      await page.goto('/ships');
      await expect(feed).not.toContainText('Loading…');
      chain.send(`1-${pda}`, openVoyage(voyage, { amount: 5n, headstartSecs: 60, maxDurationSecs: 7200 }), account);
      await expect(line('voyage opened')).toHaveCount(1, { timeout: 20_000 });

      await stopWorker();
      chain.send(`2-${pda}`, soundHorn(voyage), { ...account, horn_ts: now });
      await page.waitForTimeout(6_000); // longer than the poll of a running worker
      expect(await events()).toEqual([[`1-${pda}`, 'voyage_opened']]);
      await expect(horns).toHaveCount(0);

      stopWorker = await startWorker(env);
      await expect(horns).toHaveCount(1, { timeout: 20_000 });

      // One more restart reads the whole history again; the next event shows that it is done.
      await stopWorker();
      chain.send(`3-${pda}`, withdraw(voyage), { ...account, horn_ts: now, closed_at: now + 60n });
      stopWorker = await startWorker(env);
      await expect(line('captain left')).toHaveCount(1, { timeout: 20_000 });
      await expect(horns).toHaveCount(1);
      expect(await events()).toEqual([[`1-${pda}`, 'voyage_opened'], [`2-${pda}`, 'horn'], [`3-${pda}`, 'captain_exited']]);
      expect((await db.select().from(voyages).where(eq(voyages.pda, pda)))[0]?.hornAt).toEqual(new Date(Number(now) * 1000));
    });
  } finally {
    await stopWorker();
    await chain.close();
  }
});
