import { ApiError, syncInput } from '@lastout/core';
import { sql } from 'drizzle-orm';
import { getDb } from '../shared/db';
import { readBody } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { createHub } from './hub';

const HEARTBEAT_MS = 15_000;
const store = globalThis as { lastoutHub?: ReturnType<typeof createHub> };

export async function stream(req: Request) {
  const pda = new URL(req.url).searchParams.get('pda') ?? undefined;
  if (pda && pda.length > 44) throw new ApiError(400, 'BAD_REQUEST', 'pda: not a Solana address');
  const hub = (store.lastoutHub ??= createHub(getDb(), process.env.DATABASE_URL ?? ''));

  const encoder = new TextEncoder();
  let close = () => {};
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      let unsubscribe = () => {};
      const write = (text: string) => { if (open) controller.enqueue(encoder.encode(text)); };
      const heartbeat = setInterval(() => write(': alive\n\n'), HEARTBEAT_MS);
      close = () => {
        if (!open) return;
        open = false;
        clearInterval(heartbeat);
        unsubscribe();
      };
      req.signal.addEventListener('abort', close);
      write('retry: 1000\n\n');
      try {
        unsubscribe = await hub.subscribe((event) => write(`data: ${JSON.stringify(event)}\n\n`), pda);
        if (!open) unsubscribe();
      } catch (e) {
        close();
        controller.error(e); // the browser connects again by itself
      }
    },
    cancel: () => close(),
  });
  return new Response(body, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' },
  });
}

/** Hands the signature to the worker, which reads the transaction from the chain. Nothing from the client is trusted. */
export async function sync(req: Request) {
  limit(req, 'sync', 20);
  const { signature } = await readBody(req, syncInput);
  await getDb().execute(sql`select pg_notify('sync', ${signature})`);
  return new Response(null, { status: 202 });
}
