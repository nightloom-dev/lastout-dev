import { ApiError } from '@lastout/core';
import { cards } from '@lastout/core/db';
import { listen } from '@lastout/core/listen';
import { eq } from 'drizzle-orm';
import { getDb } from '../shared/db';
import { owners } from './access';

const HEARTBEAT_MS = 15_000;
type Client = { who: string[]; send: (text: string) => void };
const store = globalThis as { lastoutCards?: { clients: Set<Client>; stop: () => Promise<void> } };

/** One database connection for all tabs. An event of a card goes only to its owner. */
function hub() {
  if (store.lastoutCards) return store.lastoutCards;
  const clients = new Set<Client>();
  const tell = async (cardId: string) => {
    if (!clients.size) return;
    const [card] = await getDb().select({ owner: cards.owner }).from(cards).where(eq(cards.id, cardId));
    if (card) for (const c of clients) if (c.who.includes(card.owner)) c.send(cardId);
  };
  const stop = listen(process.env.DATABASE_URL ?? '', ['card'], (_, cardId) => {
    tell(cardId).catch((e: Error) => console.error('cards: event not sent', e.name));
  });
  return (store.lastoutCards = { clients, stop });
}

/** `GET /api/cards/stream`: the id of an own card each time something happens to it. The browser then asks for the news itself. */
export async function cardStream(req: Request) {
  const who = owners(req);
  if (!who.length) throw new ApiError(401, 'SIGN_IN_REQUIRED', 'Issue a sandbox card or sign in first.');
  const { clients } = hub();
  const encoder = new TextEncoder();
  let close = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const write = (text: string) => controller.enqueue(encoder.encode(text));
      const client: Client = { who, send: (id) => write(`data: ${id}\n\n`) };
      const heartbeat = setInterval(() => write(': alive\n\n'), HEARTBEAT_MS);
      close = () => {
        clearInterval(heartbeat);
        clients.delete(client);
      };
      req.signal.addEventListener('abort', close);
      clients.add(client);
      write('retry: 1000\n\n');
    },
    cancel: () => close(),
  });
  return new Response(body, {
    headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' },
  });
}
