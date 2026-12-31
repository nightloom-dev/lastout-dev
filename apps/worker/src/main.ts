import { startHealthServer } from './health.ts';

// Each loop of the worker is started here by one line; a loop never throws out of its own interval.
const server = startHealthServer(Number(process.env.WORKER_PORT) || 8081);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
