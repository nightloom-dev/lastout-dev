import { defineConfig } from '@playwright/test';

// One file per scenario. The port is $PORT or derived from the path: several checkouts can run e2e at once.
const port = Number(process.env.PORT) || 4000 + [...process.cwd()].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) % 1000, 7);
const cardsPort = port + 3100;

const database = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres');
database.pathname = '/lastout_e2e';
// Not secrets: they open only the fake servers of this run.
const env = {
  DATABASE_URL: database.href,
  SESSION_SECRET: 'e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e',
  VIBED_API_URL: `http://127.0.0.1:${cardsPort}`,
  VIBED_TEST_KEY: 'vbd_test_e2e',
  VIBED_WEBHOOK_SECRET: 'e2e',
};
// For the scenarios themselves: they act as a shop, as Vibed or as the worker, and never on the database of the developer.
Object.assign(process.env, env, { CARDS_API_URL: env.VIBED_API_URL });

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}` },
  // port, not url: Playwright does not take a 404 on / for a ready server.
  webServer: [
    {
      command: 'npx tsx e2e/cards-api.ts',
      port: cardsPort,
      env: { ...env, CARDS_API_PORT: String(cardsPort), WEBHOOK_URL: `http://localhost:${port}/api/webhooks/vibed` },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'npm run build:web && npx tsx e2e/prepare-db.ts && npm run start:web',
      port,
      env: { ...env, PORT: String(port) },
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
