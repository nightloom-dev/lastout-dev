import { expect, test } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';

// The site as it is right after the first start: an empty database and no key of any service.
const root = path.join(import.meta.dirname, '..');
const port = 20_000 + Math.floor(Math.random() * 20_000);
const database = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres');
database.pathname = '/lastout_e2e_empty';
let site: ChildProcess;

test.use({ baseURL: `http://localhost:${port}` });
test.beforeAll(async () => {
  const env = { NODE_ENV: 'production', PATH: process.env.PATH, HOME: process.env.HOME, DATABASE_URL: database.href, SESSION_SECRET: 'e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e' } as const;
  execFileSync('npx', ['tsx', 'e2e/prepare-db.ts'], { cwd: root, env });
  site = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', 'apps/web', '-p', String(port)], { cwd: root, env });
  await expect.poll(() => fetch(`http://localhost:${port}/api/health`).then((r) => r.status, () => 0), { timeout: 15_000 }).toBe(200);
});
test.afterAll(() => void site.kill());

const wallet = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
/** What each page has to say: what is missing and what to do. */
const pages: [path: string, says: (string | RegExp)[]][] = [
  ['/', [/^No voyage is locked right now/, 'The market is not connected yet']],
  ['/ships', [/^No voyage is locked right now/, 'The market is not connected yet']],
  ['/cards', ['Live cards are not open yet', 'The sandbox is not open yet']],
  ['/captains', ['No voyages yet', 'Launch the first one']],
  ['/me', ['Connect the wallet you launch voyages with']],
  ['/scan', ['See how fast a wallet leaves its positions']],
  [`/scan/${wallet}`, ['The scanner is not connected to Solana yet, so this wallet was not checked']],
];

for (const [url, says] of pages) {
  test(`${url} explains itself without data and keys`, async ({ page }) => {
    await page.goto(url);
    const main = page.locator('main');
    for (const text of says) await expect(main.getByText(text).first()).toBeVisible();
    await expect(main.getByText('Loading…')).toHaveCount(0);
    await expect(main).not.toContainText(/Something went wrong|undefined|null|NaN|[A-Z]+_[A-Z]+/);
    // A button that can only fail is not offered.
    await expect(main.getByRole('button', { name: /^Issue/ })).toHaveCount(0);
  });
}
