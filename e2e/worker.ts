import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { freePort } from './port';

/**
 * Starts the real worker on the database of the scenarios. It sees only the variables given here, so nothing that is not
 * asked for runs. It is ready when its health check answers: before that a scenario could act while the loops do not run yet.
 * The answer stops it the way the hosting does and waits for the end of the process.
 */
export async function startWorker(env: Record<string, string>): Promise<() => Promise<void>> {
  const port = String(await freePort());
  const worker = spawn(process.execPath, ['--import', 'tsx', 'apps/worker/src/main.ts'], {
    cwd: path.join(import.meta.dirname, '..'),
    env: { NODE_ENV: 'production', PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL, WORKER_PORT: port, ...env },
    stdio: ['ignore', 'inherit', 'pipe'],
  });
  let errors = '';
  worker.stderr.on('data', (text) => {
    process.stderr.write(text);
    errors = (errors + text).slice(-2000);
  });
  const closed = once(worker, 'close');
  await once(worker, 'spawn');
  while (!await fetch(`http://127.0.0.1:${port}`).then((r) => r.ok, () => false)) {
    if (worker.exitCode !== null || worker.signalCode) {
      await closed;
      throw new Error(`The worker stopped at the start with ${worker.signalCode ?? `code ${worker.exitCode}`}:\n${errors}`);
    }
    await setTimeout(50);
  }
  return async () => {
    if (worker.exitCode !== null) return;
    worker.kill('SIGTERM');
    await once(worker, 'exit');
  };
}
