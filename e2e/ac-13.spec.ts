import { STOCK_MINTS, USDC_MINT, type VoyageOutput } from '@lastout/core';
import { trades, voyageEvents, voyages } from '@lastout/core/db';
import { openVoyage as lockVoyage, soundHorn, voyageAddress, withdraw } from '@lastout/core/program';
import { expect } from '@playwright/test';
import { Keypair, PublicKey } from '@solana/web3.js';
import { asc, eq } from 'drizzle-orm';
import mints from '../packages/core/fixtures/stock-mints.json' with { type: 'json' };
import { fakeChain } from './chain';
import { withDb } from './db';
import { seedVoyage } from './stand';
import { connectWallet, openVoyage } from './support';
import { test } from './wallet';
import { startWorker } from './worker';

const NOTICE = 'Tokenized stocks are not available to US residents and may not give shareholder rights.';

test('a voyage on a stock goes from the lock to the exit of the captain', async ({ page }) => {
  test.setTimeout(60_000);
  const key = () => Keypair.generate().publicKey;
  const [programId, captain, passenger, feeWallet] = [key(), key(), key(), key()];
  const mint = new PublicKey(STOCK_MINTS.NKE);
  const account = mints[STOCK_MINTS.NKE]; // as mainnet answered: Token-2022 with a multiplier of about 1.0079
  const voyage = { programId, captain, mint, tokenProgram: new PublicKey(account.owner), voyageId: 1n };
  const address = voyageAddress(programId, captain, mint, 1n);
  const pda = address.toBase58();
  const now = BigInt(Math.floor(Date.now() / 1000));
  const locked = {
    captain, mint, token_program: voyage.tokenProgram, voyage_id: 1n, initial_amount: 100_000_000n, total_staked: 100_000_000n, headstart_secs: 60n,
    created_at: now, max_expiry_ts: now + 7200n, horn_ts: 0n, closed_at: 0n, bump: 255,
  };

  // The site here has no node, so the browser gets the answers of the chain from the test: 100 tokens in the lock, 2.5 outside.
  let holdings = ['100000000', '2500000'];
  await page.route('**/api/rpc', (route) => {
    const { method } = route.request().postDataJSON();
    const held = holdings.map((amount) => ({ lamports: 1, data: { parsed: { info: { tokenAmount: { amount } } } } }));
    return route.fulfill({ json: { jsonrpc: '2.0', id: 1, result: { value: method === 'getAccountInfo' ? account : held } } });
  });
  await page.route('**/api/market/tokens*', (route) => route.fulfill({ status: 502, json: { error: { code: 'MARKET_UNAVAILABLE', message: 'Market data is not available right now' } } }));
  const chain = await fakeChain(programId, address);
  const stopWorker = await startWorker({
    RPC_URL: chain.url, RPC_WS_URL: 'ws://127.0.0.1:9', NEXT_PUBLIC_PROGRAM_ID: programId.toBase58(), FEE_WALLET: feeWallet.toBase58(),
  });
  try {
    await withDb(async (db) => {
      const row = async () => (await db.select().from(voyages).where(eq(voyages.pda, pda)))[0];
      await page.route(`**/api/voyages/${pda}`, async (route) => {
        const { voyageId, createdAt, maxExpiryAt, hornAt, autoHornAt, closedAt, ...v } = (await row())!;
        const json: VoyageOutput = {
          voyage: {
            ...v, voyageId, captainHandle: null, isGenesis: false, createdAt: createdAt.toISOString(), maxExpiryAt: maxExpiryAt.toISOString(),
            hornAt: hornAt?.toISOString() ?? null, autoHornAt: autoHornAt.toISOString(), closedAt: closedAt?.toISOString() ?? null,
          },
          trades: [], chainTime: new Date().toISOString(),
        };
        return route.fulfill({ json });
      });

      chain.send(`1-${pda}`, lockVoyage(voyage, { amount: 100_000_000n, headstartSecs: 60, maxDurationSecs: 7200 }), locked);
      await expect.poll(async () => (await row())?.mode, { timeout: 15_000 }).toBe('conviction');

      await page.goto(`/v/${pda}`);
      await expect(page.getByTestId('voyage-phase')).toHaveText('Active');
      // The market is down, and the notice must not depend on it.
      await expect(page.getByText(NOTICE)).toBeVisible();
      await expect(page.getByTestId('vault-balance')).toHaveText('100.791292');
      await expect(page.getByText('Outside the lock, on the captain’s wallet: 2.519782')).toBeVisible();

      // A passenger boards for $5 and leaves; the worker reads both from the chain, in base units.
      const trade = (side: 'buy' | 'sell') => ({ signature: `${side}-${pda}`, pda, wallet: passenger.toBase58(), role: 'passenger', side }) as const;
      const moves = (token: [string, string], usdc: [string, string]) => [
        { owner: passenger.toBase58(), mint: mint.toBase58(), before: token[0], after: token[1], decimals: 6 },
        { owner: passenger.toBase58(), mint: USDC_MINT, before: usdc[0], after: usdc[1], decimals: 6 },
      ];
      chain.trade(trade('buy').signature, passenger, moves(['0', '70000'], ['5000000', '0']));
      chain.trade(trade('sell').signature, passenger, moves(['70000', '0'], ['0', '4900000']));
      await db.insert(trades).values([trade('buy'), trade('sell')]);
      await expect.poll(async () => (await db.select().from(trades).where(eq(trades.pda, pda)).orderBy(asc(trades.side)))
        .map((t) => [t.side, t.status, t.tokenAmount, t.usdcAmount]), { timeout: 15_000 })
        .toEqual([['buy', 'confirmed', '70000', 5_000_000n], ['sell', 'confirmed', '70000', 4_900_000n]]);

      chain.send(`2-${pda}`, soundHorn(voyage), { ...locked, horn_ts: now });
      await expect(page.getByTestId('voyage-phase')).toHaveText('Horn', { timeout: 15_000 });

      holdings = ['0', '102500000'];
      chain.send(`3-${pda}`, withdraw(voyage), { ...locked, horn_ts: now, closed_at: now + 60n });
      await expect(page.getByTestId('voyage-phase')).toHaveText('Closed', { timeout: 15_000 });
      await expect(page.getByTestId('vault-balance')).toHaveText('0');
      await expect(page.getByText(NOTICE)).toBeVisible();
      expect((await db.select().from(voyageEvents).where(eq(voyageEvents.pda, pda)).orderBy(asc(voyageEvents.signature))).map((e) => e.type))
        .toEqual(['voyage_opened', 'horn', 'captain_exited']);
    });
  } finally {
    await stopWorker();
    await chain.close();
    await withDb(async (db) => {
      for (const table of [trades, voyageEvents, voyages]) await db.delete(table).where(eq(table.pda, pda));
    });
  }
});

test('a passenger boards and leaves a stock with a wallet', async ({ page }) => {
  const pda = await seedVoyage('NKE');
  await openVoyage(page, 'NKE');
  await expect(page.getByText(NOTICE)).toBeVisible();
  await connectWallet(page);

  // $5 without the fee buy 495 tokens in base units; people see them times 1.0079129237116689.
  await page.getByLabel('Amount, USDC').fill('5');
  await expect(page.getByText('You get about 498.916897,')).toBeVisible();
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  const list = page.getByRole('list', { name: 'Your trades' });
  await expect(list).toContainText('Bought 498.916897 for $5.00 · ✓ Confirmed', { timeout: 20_000 });
  await expect(page.getByTestId('your-balance')).toHaveText('498.916897');

  await page.getByRole('button', { name: 'Evacuate' }).click();
  await expect(list).toContainText('Sold 498.916897 for $4.90 · ✓ Confirmed', { timeout: 20_000 });
  await expect(page.getByTestId('your-balance')).toHaveText('0');
  // The number on the screen never goes into a trade: both are in base units.
  await withDb(async (db) => expect((await db.select().from(trades).where(eq(trades.pda, pda))).map((t) => t.tokenAmount)).toEqual(['495000000', '495000000']));
});
