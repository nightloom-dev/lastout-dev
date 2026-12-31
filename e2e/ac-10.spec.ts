import { VOYAGE_CHANNEL } from '@lastout/core';
import { alarms, follows, voyageEvents, voyages } from '@lastout/core/db';
import { expect } from '@playwright/test';
import { eq, sql } from 'drizzle-orm';
import { withDb } from './db';
import { seedVoyage } from './stand';
import { connectWallet, walletPrompts } from './support';
import { fakeTelegram } from './telegram-api';
import { test } from './wallet';
import { startWorker } from './worker';

const VOYAGE = 'SysvarC1ock11111111111111111111111111111111';
const MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const CHAT = 1010;

const clean = () => withDb(async (db) => {
  await db.delete(alarms).where(eq(alarms.pda, VOYAGE));
  await db.delete(follows).where(eq(follows.pda, VOYAGE));
  await db.delete(voyageEvents).where(eq(voyageEvents.pda, VOYAGE));
  await db.delete(voyages).where(eq(voyages.pda, VOYAGE));
});
test.beforeEach(clean);
test.afterEach(clean);

test('a chat that follows a voyage gets one alarm for its horn, also when the worker restarts', async ({ page, baseURL }) => {
  test.setTimeout(60_000);
  const telegram = await fakeTelegram();
  const env = { NEXT_PUBLIC_SITE_URL: baseURL!, TELEGRAM_BOT_TOKEN: '1:e2e', TELEGRAM_API_URL: telegram.url };
  let stopWorker = async () => {};
  try {
    const now = Date.now();
    await withDb(async (db) => void await db.insert(voyages).values({
      pda: VOYAGE, voyageId: '10', captain: MINT, mint: MINT, mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 120,
      createdAt: new Date(now), maxExpiryAt: new Date(now + 7_200_000), autoHornAt: new Date(now + 7_080_000),
    }));
    stopWorker = await startWorker(env);
    telegram.write(CHAT, `/follow ${baseURL}/v/${VOYAGE}`);
    await expect.poll(() => telegram.messages.map((m) => m.text), { timeout: 15_000 }).toEqual([expect.stringMatching(/^Done/)]);

    // What the listener does when the horn is confirmed.
    await withDb((db) => db.transaction(async (tx) => {
      const at = new Date();
      await tx.update(voyages).set({ hornAt: at }).where(eq(voyages.pda, VOYAGE));
      await tx.insert(voyageEvents).values({ signature: 'e2e-ac-10', ixIndex: 0, pda: VOYAGE, type: 'horn', data: { auto: false }, blockTime: at });
      await tx.execute(sql`select pg_notify(${VOYAGE_CHANNEL}, ${VOYAGE})`);
    }));
    await expect.poll(() => telegram.messages.length).toBe(2);
    const alarm = telegram.messages[1]!;
    expect(alarm.chat).toBe(String(CHAT));
    expect(alarm.text).toMatch(/^HORN: EPjF…Dt1v\nThe captain can leave in (2:00|1:5\d), at \d\d:\d\d:\d\d UTC\.$/);
    const [phantom, plain] = alarm.urls;
    expect(plain).toBe(`${baseURL}/v/${VOYAGE}`);
    expect(phantom).toBe(`https://phantom.app/ul/browse/${encodeURIComponent(plain!)}?ref=${encodeURIComponent(baseURL!)}`);

    await stopWorker();
    stopWorker = await startWorker(env);
    // The new worker has looked for horns before it answers here.
    telegram.write(CHAT, '/help');
    await expect.poll(() => telegram.messages.at(-1)!.text, { timeout: 15_000 }).toContain('/follow');
    await page.waitForTimeout(6_000); // and once more by its timer
    expect(telegram.messages.filter((m) => m.text.startsWith('HORN'))).toHaveLength(1);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(plain!);
    await expect(page).toHaveURL(new RegExp(`/v/${VOYAGE}$`));
    await expect(page.locator('h1')).toBeVisible();
  } finally {
    await stopWorker();
    telegram.close();
  }
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('a passenger opens the voyage of the alarm and leaves with everything', async ({ page }) => {
    // The alarm links to this address, see above. The wallet opens it in its own browser.
    await page.goto(`/v/${await seedVoyage('Leaving')}`);
    await connectWallet(page);
    await expect(page.getByRole('timer')).toContainText('Captain unlocks in');
    await expect(page.getByTestId('your-balance')).toHaveText('50');

    await page.getByRole('button', { name: 'Evacuate' }).tap();
    const trades = page.getByRole('list', { name: 'Your trades' });
    await expect(trades).toContainText(/Sold 50 .*Confirmed/, { timeout: 20_000 }); // when the worker has read it from the chain
    await expect(page.getByTestId('your-balance')).toHaveText('0');
    // One prompt of the wallet for the whole exit, and nothing wider than the screen.
    expect(await walletPrompts(page)).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
