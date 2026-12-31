import { defineConfig } from '@playwright/test';
import { FEE_WALLET, PROGRAM_ID } from './e2e/stand';

// One file per scenario. The port is $PORT or derived from the path: several checkouts can run e2e at once.
const port = Number(process.env.PORT) || 4000 + [...process.cwd()].reduce((h, c) => (h * 31 + (c.codePointAt(0) ?? 0)) % 1000, 7);
const cardsPort = port + 3100;
const nodePort = port + 4200;
const workerPort = port + 5300;

const database = new URL(process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/postgres');
database.pathname = '/lastout_e2e';
// Not secrets: they open only the fake servers of this run.
const chain = {
  DATABASE_URL: database.href,
  RPC_URL: `http://127.0.0.1:${nodePort}`,
  NEXT_PUBLIC_PROGRAM_ID: PROGRAM_ID.toBase58(),
  FEE_WALLET,
};
const env = {
  ...chain,
  SESSION_SECRET: 'e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e-e2e',
  VIBED_API_URL: `http://127.0.0.1:${cardsPort}`,
  VIBED_TEST_KEY: 'vbd_test_e2e',
  VIBED_WEBHOOK_SECRET: 'e2e',
  VIBED_TERMINAL_URL: `${chain.RPC_URL}/terminal`,
  VIBED_TERMINAL_KEY: 'pk_term_e2e',
};
// For the scenarios themselves: they act as a shop, as Vibed or as the worker on this database and chain, never on those of the developer.
Object.assign(process.env, env, { CARDS_API_URL: env.VIBED_API_URL });

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.spec.ts',
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}` },
  // port, not url: Playwright does not take a 404 on / for a ready server.
  webServer: [
    {
      command: 'npx tsx e2e/node.ts',
      port: nodePort,
      env: { NODE_PORT: String(nodePort) },
      reuseExistingServer: !process.env.CI,
    },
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
    {
      // Only the chain: card orders and payouts have scenarios with a worker of their own. The subscription has no server,
      // so the worker lives on its poll and on the signatures from the site.
      command: 'npx tsx e2e/seed.ts && npm run start:worker',
      port: workerPort,
      env: { ...chain, RPC_WS_URL: 'ws://127.0.0.1:9', WORKER_PORT: String(workerPort), VIBED_LIVE_KEY: '', VIBED_TEST_KEY: '', TELEGRAM_BOT_TOKEN: '' },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
