import { voyageEvents, voyages } from '@lastout/core/db';
import { openVoyage, voyageAddress } from '@lastout/core/program';
import { expect, test } from '@playwright/test';
import { Keypair } from '@solana/web3.js';
import { eq } from 'drizzle-orm';
import { fakeChain } from './chain';
import { ownDatabase, withDb } from './db';
import { startSite } from './site';
import { startWorker } from './worker';

const HEADSTART = 60;

test('the horn sounds by itself when the captain stays silent', async ({ page, context }) => {
  test.setTimeout(60_000);
  const key = () => Keypair.generate().publicKey;
  const [programId, captain, mint, tokenProgram] = [key(), key(), key(), key()];
  const address = voyageAddress(programId, captain, mint, 1n);
  const pda = address.toBase58();
  // The auto-horn comes a headstart before the end: soon, but late enough to see the voyage before it.
  const autoHorn = Math.floor(Date.now() / 1000) + 20;

  const chain = await fakeChain(programId, address);
  chain.send(`1-${pda}`, openVoyage({ programId, captain, mint, tokenProgram, voyageId: 1n }, { amount: 5n, headstartSecs: HEADSTART, maxDurationSecs: 3600 }), {
    captain, mint, token_program: tokenProgram, voyage_id: 1n, initial_amount: 5n, total_staked: 5n, headstart_secs: BigInt(HEADSTART),
    created_at: BigInt(autoHorn + HEADSTART - 3600), max_expiry_ts: BigInt(autoHorn + HEADSTART), horn_ts: 0n, closed_at: 0n, bump: 255,
  });
  const database = ownDatabase('auto_horn');
  const site = await startSite({ DATABASE_URL: database, RPC_URL: chain.url });
  const stopWorker = await startWorker({ DATABASE_URL: database, RPC_URL: chain.url, RPC_WS_URL: 'ws://127.0.0.1:9', NEXT_PUBLIC_PROGRAM_ID: programId.toBase58() });
  try {
    await withDb(async (db) => {
      const events = () => db.select().from(voyageEvents).where(eq(voyageEvents.pda, pda));
      await expect.poll(async () => (await events()).length, { timeout: 10_000 }).toBe(1);

      const ships = await context.newPage();
      await ships.goto(`${site.url}/ships`);
      const name = `${mint.toBase58().slice(0, 4)}…${mint.toBase58().slice(-4)}`;
      const horn = ships.getByRole('region', { name: 'Events' }).getByText(`${name}: automatic horn`);
      await page.goto(`${site.url}/v/${pda}`);
      await expect(page.getByTestId('voyage-phase')).toHaveText('Active');
      await expect(page.getByRole('timer')).toContainText('Horn by itself in');
      await expect(page.getByText('✓ Boarding is open')).toBeVisible();
      await expect(horn).toHaveCount(0);

      // From here on nobody does anything: no transaction, no press of a button.
      const alarm = page.getByRole('alert').filter({ hasText: 'The horn has sounded' });
      await expect(alarm).toBeVisible({ timeout: 25_000 });
      await expect(page.getByTestId('voyage-phase')).toHaveText('Horn');
      await expect(page.getByText('✕ Boarding is closed')).toBeVisible();
      await expect(horn).toHaveCount(1, { timeout: 5_000 });

      const passenger = key().toBase58();
      const boarding = await page.request.post(`${site.url}/api/trade/build`, {
        data: { side: 'buy', wallet: passenger, mint: mint.toBase58(), usdc: '1000000', pda, role: 'passenger' },
      });
      expect([boarding.status(), (await boarding.json()).error.code]).toEqual([409, 'BOARDING_CLOSED']);

      // The headstart runs from the auto-horn, down to the end of the voyage.
      const left = async () => {
        const [, min, sec] = /Captain unlocks in (\d+)m (\d+)s/.exec(await page.getByRole('timer').innerText()) ?? [];
        return Number(min) * 60 + Number(sec);
      };
      const first = await left();
      expect(Math.abs(first - (autoHorn + HEADSTART - Date.now() / 1000))).toBeLessThan(3);
      await expect.poll(left).toBeLessThan(first);

      const sounded = (await events()).filter((e) => e.type === 'horn');
      expect(sounded).toMatchObject([{ data: { auto: true }, blockTime: new Date(autoHorn * 1000) }]);
      expect(await db.select().from(voyages).where(eq(voyages.pda, pda))).toMatchObject([{ hornAt: null, closedAt: null }]);
    }, database);
  } finally {
    await stopWorker();
    site.stop();
    await chain.close();
  }
});
