import { USDC_MINT } from '@lastout/core';
import { ledger, trades, voyages } from '@lastout/core/db';
import { expect } from '@playwright/test';
import { Keypair, type Connection } from '@solana/web3.js';
import { eq } from 'drizzle-orm';
import { settleTrade } from '../apps/worker/src/trades/settle';
import { withDb } from './db';
import { seedVoyage } from './stand';
import { connectWallet } from './support';
import { test } from './wallet';

/** What reached the fee wallet, in micro-USDC. 80% of it is 8005.6, so the rounding is visible. */
const FEE = 10_007n;

test('the captain gets 80% of the fee that arrived, rounded down, once', async ({ page }) => {
  const pda = await seedVoyage('Horn');
  await page.goto(`/v/${pda}`);
  await connectWallet(page);

  await withDb(async (db) => {
    const [voyage] = await db.select().from(voyages).where(eq(voyages.pda, pda));
    const [passenger, feeWallet] = [Keypair.generate().publicKey, Keypair.generate().publicKey];
    const signature = `e2e${Date.now()}share`;
    const balance = (owner: string, mint: string, amount: bigint) => ({ owner, mint, uiTokenAmount: { amount: String(amount), decimals: 6 } });
    const wallet = passenger.toBase58();
    // A purchase for one dollar as the node returns it, with the balances before and after.
    const rpc = {
      getTransaction: async () => ({
        blockTime: Math.floor(Date.now() / 1000),
        meta: {
          err: null,
          preTokenBalances: [balance(wallet, USDC_MINT, 5_000_000n), balance(feeWallet.toBase58(), USDC_MINT, 700n)],
          postTokenBalances: [
            balance(wallet, USDC_MINT, 4_000_000n), balance(wallet, voyage!.mint, 47_000_000n), balance(feeWallet.toBase58(), USDC_MINT, 700n + FEE),
          ],
        },
        transaction: { message: { header: { numRequiredSignatures: 1 }, staticAccountKeys: [passenger, feeWallet] } },
      }),
    } as unknown as Connection;
    /** The worker finds a pending trade and reads its transaction. */
    const parse = async () => {
      await db.insert(trades).values({ signature, pda, wallet, role: 'passenger', side: 'buy' })
        .onConflictDoUpdate({ target: trades.signature, set: { status: 'pending' } });
      const [trade] = await db.select().from(trades).where(eq(trades.signature, signature));
      expect(await settleTrade(db, rpc, feeWallet.toBase58(), trade!)).toBe(true);
    };

    try {
      await parse();
      await page.goto('/me');
      await page.getByRole('button', { name: 'Sign in' }).click();
      const share = page.getByRole('listitem').filter({ has: page.locator(`a[href$="${signature}"]`) });
      await expect(share).toContainText('80% of the $0.010007 fee');
      await expect(share).toContainText('$0.008005');

      await parse();
      await page.reload();
      await expect(share).toHaveCount(1);
      await expect(share).toContainText('$0.008005');
      expect(await db.select().from(ledger).where(eq(ledger.ref, signature))).toMatchObject([{ wallet: voyage!.captain, amount: FEE * 8000n / 10_000n }]);
    } finally {
      await db.delete(ledger).where(eq(ledger.ref, signature));
      await db.delete(trades).where(eq(trades.signature, signature));
    }
  });
});
