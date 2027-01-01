import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';

/**
 * Starts the real worker on the database of the scenarios. It sees only the variables given here, so nothing that is not
 * asked for runs. It is ready when its health check answers: before that a scenario could act while the loops do not run yet.
 * The answer stops it the way the hosting does and waits for the end of the process.
 */
export async function startWorker(env: Record<string, string>): Promise<() => Promise<void>> {
  const port = String(20_000 + Math.floor(Math.random() * 20_000));
  const worker = spawn(process.execPath, ['--import', 'tsx', 'apps/worker/src/main.ts'], {
    cwd: path.join(import.meta.dirname, '..'),
    env: { NODE_ENV: 'production', PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, WORKER_PORT: port, ...env },
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  await once(worker, 'spawn');
  while (!await fetch(`http://127.0.0.1:${port}`).then((r) => r.ok, () => false)) {
    if (worker.exitCode !== null) throw new Error(`The worker stopped at the start with code ${worker.exitCode}`);
    await setTimeout(50);
  }
  return async () => {
    if (worker.exitCode !== null) return;
    worker.kill('SIGTERM');
    await once(worker, 'exit');
  };
}
