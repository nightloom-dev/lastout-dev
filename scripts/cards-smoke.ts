import { createCardsClient, readWebhook, VibedError } from '@lastout/vibed/cards';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

// Goes through the sandbox of Vibed once and answers one question: is the amount in `topup.completed` the money on the card, as
// a payout expects, or the price with the fee? The webhook URL in the dashboard of Vibed must lead to this port, through a
// tunnel. Prints no key, card number or id.
const { VIBED_TEST_KEY: key = '', VIBED_WEBHOOK_SECRET: secret = '', PORT = '8787', WAIT_SECS = '300' } = process.env;
const AMOUNT = 10_000_000n;
const usd = (micro: bigint | null | undefined) => (micro == null ? 'nothing' : `$${(Number(micro) / 1e6).toFixed(2)}`);
const names = (value: unknown) => Object.keys(Object(value)).join(', ') || 'none';

if (!key.startsWith('vbd_test_')) fail('VIBED_TEST_KEY must be a sandbox key (vbd_test_…). A live key would spend money.');
if (!secret) fail('VIBED_WEBHOOK_SECRET is not set.');

let cardId: string | undefined;
let refused = 0;
let loaded: (amount: bigint | undefined) => void;
const webhook = new Promise<bigint | undefined>((resolve) => { loaded = resolve; });

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks);
  const event = readWebhook(raw, String(req.headers['x-vibed-signature'] ?? ''), secret);
  res.writeHead(event ? 200 : 401).end();
  if (!event) {
    refused++;
    return;
  }
  console.log(`webhook: ${event.type}`);
  if (event.type !== 'topup.completed' || event.cardId !== cardId) return;
  // Only the names of the fields: a value may identify a card.
  const body = JSON.parse(raw.toString('utf8')) as { data?: unknown };
  console.log(`  fields: ${names(body)}; in data: ${names(body.data)}`);
  loaded(event.amount);
});
server.on('error', () => fail(`Port ${PORT} is busy.`));

try {
  await new Promise<void>((ready) => server.listen(Number(PORT), ready));
  const client = createCardsClient(key);
  const card = await client.issue({ type: 'online' }, `smoke:${randomUUID()}`, randomUUID());
  console.log(`issue: ${card.type}, ${card.status}`);
  const before = await client.balance();
  cardId = card.id;
  const { status } = await client.topup(card.id, AMOUNT, randomUUID());
  const charged = before - await client.balance();
  console.log(`top-up: ${status}, ${usd(AMOUNT)} for the card, ${usd(charged)} taken from the balance`);

  const amount = await Promise.race([
    webhook,
    new Promise<null>((late) => setTimeout(late, Number(WAIT_SECS) * 1000, null)),
  ]);
  if (amount === null) fail(refused ? `No readable topup.completed; ${refused} webhooks had a wrong signature: check the secret.` : 'No topup.completed came. Check the webhook address in the dashboard.');

  await client.sandbox.purchase(card.id, 1_000_000n, 'Smoke test', 'approved');
  const [now, history] = await Promise.all([client.get(card.id), client.transactions(card.id)]);
  console.log(`purchase: ${history.some((t) => t.amount === -1_000_000n) ? 'in the history' : 'NOT in the history'}, ${usd(now.balance)} left`);

  console.log(`\namount in topup.completed: ${usd(amount)}`);
  if (amount === AMOUNT) console.log('OK: it is the money on the card, without the fee. A payout will close.');
  else if (amount === undefined) console.log('OK: there is no amount. A payout is found by its card and will close.');
  else {
    console.log(amount === charged ? 'BAD: it is the price with the fee.' : 'BAD: it is neither the money on the card nor the price.');
    fail('A payout would stay open: settleTopup compares this amount with the amount of the payout.');
  }
} catch (e) {
  fail(e instanceof VibedError ? `The Cards API answered ${e.message}.` : `Failed: ${e instanceof Error ? e.name : 'unknown error'}.`);
}
process.exit(0);

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
