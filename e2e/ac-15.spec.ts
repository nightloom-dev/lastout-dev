import { users, voyages } from '@lastout/core/db';
import { expect, type Page } from '@playwright/test';
import { asc, eq } from 'drizzle-orm';
import { globSync, readFileSync } from 'node:fs';
import { withDb } from './db';
import { mintOf, PROGRAM_ID } from './stand';
import { connectWallet } from './support';
import { test } from './wallet';

const WRONG = /\b(crypto|debit)[\s\u00a0_-]*card/i;
const CAPTAIN = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

/** The whole document: text, alt, title, aria-label and meta tags. The text once more, for a phrase that is split by tags. */
async function checkWords(page: Page, path: string) {
  await expect(page.locator('h1').first(), path).toBeVisible();
  await expect(page.getByText('Loading…'), path).toHaveCount(0);
  expect(await page.content(), path).not.toMatch(WRONG);
  expect(await page.locator('body').textContent(), path).not.toMatch(WRONG);
}

/** The finished head start of the seed. Only read: a new one would reset the balances of the scenarios that run beside this. */
async function seededVoyage(): Promise<string> {
  let pda = '';
  await withDb(async (db) => {
    [{ pda }] = await db.select({ pda: voyages.pda }).from(voyages).where(eq(voyages.mint, mintOf('Ashore'))).orderBy(asc(voyages.createdAt)).limit(1) as [{ pda: string }];
  });
  return pda;
}

test.describe('words and marks', () => {
  test.beforeEach(() => withDb(async (db) => void await db.insert(users).values({ wallet: CAPTAIN, handle: 'words_test' }).onConflictDoNothing()));
  test.afterEach(() => withDb(async (db) => void await db.delete(users).where(eq(users.wallet, CAPTAIN))));

  // A test for each page: together they do not fit into the time of one test on a busy machine.
  const pages = ['/', '/ships', '/how', '/launch', '/cards', '/captains', '/c/words_test', '/me', '/scan', `/scan/${CAPTAIN}`, '/v/[pda]', '/landing', '/no-such-page'];
  for (const path of pages) {
    test(`${path} says only virtual card`, async ({ page }) => {
      await page.goto(path === '/v/[pda]' ? `/v/${await seededVoyage()}` : path);
      if (path === '/v/[pda]') await expect(page.getByRole('button', { name: 'Horn Replay' })).toBeVisible();
      await checkWords(page, path);
    });
  }

  test('with a wallet every page says only virtual card', async ({ page }) => {
    // There is more to read: the panel of the captain and the forms.
    await page.goto(`/v/${await seededVoyage()}`);
    await connectWallet(page);
    await expect(page.getByRole('region', { name: 'Captain' })).toBeVisible();
    await checkWords(page, 'voyage for its captain');
    for (const path of ['/launch', '/me', '/cards']) {
      await page.goto(path);
      await checkWords(page, `${path} with a wallet`);
    }
  });

  test('no page is left unread', () => {
    const folders = globSync('**/page.tsx', { cwd: 'apps/web/app' }).map((f) => `/${f.replace(/\([^)]*\)\/|\/?page\.tsx$/g, '')}`);
    const known = ['/', '/ships', '/how', '/launch', '/cards', '/captains', '/c/[handle]', '/me', '/scan', '/scan/[wallet]', '/v/[pda]', '/landing'];
    expect(folders.sort()).toEqual(known.sort());
  });

  test('the sandbox, an earlier simulation and a replay say what they are', async ({ page }) => {
    await page.goto('/cards');
    await page.getByRole('button', { name: 'Issue a sandbox virtual card' }).click();
    await expect(page.getByRole('region', { name: /^Sandbox online virtual card/ }).getByText('Sandbox', { exact: true })).toBeVisible();
    await checkWords(page, '/cards with a card');

    const voyage = await seededVoyage();
    // No voyage fits a live simulation, so the page shows the run this browser keeps.
    await page.route('**/api/voyages', (route) => route.fulfill({ json: { voyages: [], chainTime: new Date().toISOString() } }));
    await page.evaluate(([address, program]) => localStorage.setItem('lastout.betrayal', JSON.stringify({
      voyage: address, program, code: 'PassengersAboard', logs: [], at: '2027-01-02T12:00:00.000Z', recorded: false,
    })), [voyage, PROGRAM_ID.toBase58()]);
    await page.goto(`/v/${voyage}`);
    await page.getByRole('button', { name: 'Simulate Betrayal' }).click();
    await expect(page.getByRole('region', { name: 'Simulation result' })).toContainText('Recorded · Sat, 02 Jan 2027 12:00:00 GMT');
    await expect(page.getByText('played again from what the chain recorded')).toBeVisible();
    await checkWords(page, 'voyage with a recorded simulation');
  });
});

test('no text in the code of the site, the worker and the bot says it another way', () => {
  // Errors and bot answers that no page shows here. A test may name the wrong words to look for them.
  const files = globSync('{apps,packages}/**/*.{ts,tsx,json}', { exclude: (f) => /node_modules|\.next/.test(String(f)) })
    .filter((f) => !/\.test\.tsx?$/.test(f));
  expect(files.filter((f) => f.startsWith('apps/worker/src/bot/')).length).toBeGreaterThan(2);
  expect(files.filter((f) => WRONG.test(readFileSync(f, 'utf8')))).toEqual([]);
});
