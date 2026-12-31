import { VOYAGE_CHANNEL } from '@lastout/core';
import { alarms, follows, voyageEvents, voyages } from '@lastout/core/db';
import { expect, test } from '@playwright/test';
import { eq, sql } from 'drizzle-orm';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { withDb } from './db';
import { fakeTelegram } from './telegram-api';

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
  let worker: ChildProcess | undefined;
  const start = () => {
    worker = spawn(process.execPath, ['--import', 'tsx', 'apps/worker/src/main.ts'], {
      stdio: 'ignore',
      env: {
        NODE_ENV: 'test', PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, WORKER_PORT: '7099', NEXT_PUBLIC_SITE_URL: baseURL,
        TELEGRAM_BOT_TOKEN: '1:e2e', TELEGRAM_API_URL: telegram.url,
      },
    });
  };
  const crash = async () => {
    if (!worker || worker.exitCode !== null) return;
    worker.kill('SIGKILL');
    await once(worker, 'exit');
  };
  try {
    const now = Date.now();
    await withDb(async (db) => void await db.insert(voyages).values({
      pda: VOYAGE, voyageId: '10', captain: MINT, mint: MINT, mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 120,
      createdAt: new Date(now), maxExpiryAt: new Date(now + 7_200_000), autoHornAt: new Date(now + 7_080_000),
    }));
    start();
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

    await crash();
    start();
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
    await crash();
    telegram.close();
  }
});

// Needs the seeded voyage and the test wallet.
test.fixme('a passenger leaves from the phone after the alarm', async () => {});
