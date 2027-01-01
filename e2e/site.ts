import { expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { freePort } from './port';

/**
 * Starts one more copy of the built site, for a scenario that needs its own surroundings. It sees only the variables given
 * here and the address of the database.
 */
export async function startSite(env: Record<string, string>): Promise<{ url: string; stop: () => void }> {
  const port = await freePort();
  const site = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', 'apps/web', '-p', String(port)], {
    cwd: path.join(import.meta.dirname, '..'),
    env: { NODE_ENV: 'production', PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, SESSION_SECRET: process.env.SESSION_SECRET, ...env },
    stdio: 'ignore',
  });
  const url = `http://localhost:${port}`;
  await expect.poll(() => fetch(`${url}/api/health`).then((r) => r.status, () => 0), { timeout: 15_000 }).toBe(200);
  return { url, stop: () => void site.kill() };
}
