import { createHmac, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

interface FakeCard { id: string; status: string; type: string; wallet_method: string; client_ref?: string; balance_usd: number; frozen: boolean; activation_pending: boolean; transactions: object[] }
type Answer = [status: number, body: object];

// The short ones carry an x: plain digits also turn up by chance inside random ids and times, and a leak check then fails.
export const FAKE_SECRETS = { number: '4242424242424242', cvv: '9x7', code: '48x913', walletLink: 'https://wallet.example/one-time' };

/**
 * A small server that answers like the Cards API (OpenAPI 2.1.0) and keeps everything in memory, for tests only.
 * `intercept` runs before a call: return an answer to replace it. `dropAnswers` does the work but cuts the connection.
 * With `webhook` it also reports top-ups and purchases, as the sandbox does.
 */
export async function fakeCardsApi({ port = 0, webhook }: { port?: number; webhook?: { url: string; secret: string } } = {}) {
  const cards = new Map<string, FakeCard>();
  const byKey = new Map<string, Answer>();
  const state = {
    balance: 1000,
    topups: [] as { card: string; amount: number; key: string }[],
    calls: [] as string[],
    keys: [] as string[],
    /** Our own fee, set in the dashboard of Vibed. */
    feePercent: 1,
    payments: [] as { card: string; amount: number; pay: number; key: string }[],
    dropAnswers: 0,
    intercept: undefined as ((method: string, path: string, body: Record<string, unknown>) => Answer | undefined) | undefined,
  };
  const report = (type: string, data: object) => {
    if (!webhook) return;
    const { body, signature } = signedWebhook(webhook.secret, { id: randomUUID(), type, data });
    // After the answer, as in life: the page first hears that the call was accepted.
    setTimeout(() => fetch(webhook.url, { method: 'POST', body, headers: { 'x-vibed-signature': signature } })
      .catch(() => console.error('fake cards: the webhook was not delivered')), 100);
  };
  const fail = (status: number, code: string): Answer => [status, { error: { code, message: code } }];
  const { number, cvv, code, walletLink } = FAKE_SECRETS;

  function answer(method: string, url: URL, body: Record<string, unknown>, key: string): Answer {
    const path = url.pathname;
    if (path === '/balance') return [200, { balance_usd: state.balance }];
    if (path === '/sandbox/reset') {
      cards.clear();
      state.balance = 1000;
      return [200, { ok: true }];
    }
    if (path === '/cards' && method === 'GET') return [200, { data: [...cards.values()].filter((c) => c.client_ref === url.searchParams.get('client_ref')) }];
    if (path === '/cards') {
      if (body.type !== 'online' && !body.phone) return fail(400, 'PHONE_REQUIRED');
      const type = body.type === 'online' ? 'online' : 'standard';
      const price = type === 'online' ? 10.05 : 20.1;
      if (state.balance < price) return fail(402, 'INSUFFICIENT_BALANCE');
      state.balance -= price;
      const card: FakeCard = { id: `pp_${randomUUID()}`, status: 'active', type, wallet_method: type === 'online' ? 'none' : 'link', client_ref: String(body.client_ref), balance_usd: 0, frozen: false, activation_pending: type === 'standard', transactions: [] };
      cards.set(card.id, card);
      return [201, { card: { ...card, activation_pending: undefined }, charged_usd: price, balance_usd: state.balance }];
    }
    if (path === '/pricing') return [200, { card_issue_usd: 20.1, topup_fee_percent: 3, topup_fixed_fee_usd: 0, online_card: { card_issue_usd: 10.05, topup_fee_percent: 3.8, topup_fixed_fee_usd: 0.1, topup_min_usd: 5 } }];
    if (path === '/payments') {
      const amount = Number(body.amount_usd);
      const online = cards.get(String(body.card_id))?.type === 'online';
      const pay = Number((amount * (1 + ((online ? 3.8 : 3) + state.feePercent) / 100) + (online ? 0.1 : 0)).toFixed(2));
      state.payments.push({ card: String(body.card_id), amount, pay, key });
      return [200, { id: randomUUID(), status: 'waiting', card_id: body.card_id, amount_usd: amount, pay_amount: pay, pay_currency: 'USDC', pay_network: 'solana', pay_address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', expires_at: new Date(Date.now() + 24 * 3600_000).toISOString() }];
    }
    const [, id = '', action = ''] = /^(?:\/sandbox)?\/cards\/([^/]+)\/?(.*)$/.exec(path) ?? [];
    const card = cards.get(decodeURIComponent(id));
    if (!card) return fail(404, 'CARD_NOT_FOUND');
    switch (path.startsWith('/sandbox') ? `sandbox:${action}` : action) {
      case '':
        if (url.searchParams.get('reveal') !== 'true') return [200, { ...card, last4: number.slice(-4) }];
        return card.activation_pending ? fail(409, 'CARD_NOT_ACTIVE') : [200, { ...card, number, cvv, expiry: '12/29', name: 'A CAPTAIN' }];
      case 'topup': {
        const amount = Number(body.amount);
        if (amount < (card.type === 'online' ? 5 : 9)) return fail(400, 'BAD_AMOUNT');
        if (state.balance < amount * 1.038) return fail(402, 'INSUFFICIENT_BALANCE');
        state.balance -= amount * 1.038;
        state.topups.push({ card: card.id, amount, key });
        card.balance_usd += amount;
        report('topup.completed', { card_id: card.id, amount_usd: amount });
        return [202, { card_id: card.id, amount_usd: amount, status: 'processing' }];
      }
      case 'transactions': return [200, { data: card.transactions }];
      case 'codes': return [200, { codes: [{ code, kind: 'payment_3ds', received_at: '2027-01-02T12:00:00Z' }] }];
      case 'wallet-code': return card.type === 'online' ? fail(409, 'WALLET_NOT_SUPPORTED') : [200, { id: card.id, status: 'link', wallet_link: walletLink }];
      case 'freeze': case 'unfreeze':
        card.frozen = action === 'freeze';
        return [200, { id: card.id, status: card.frozen ? 'frozen' : 'active' }];
      case 'sandbox:activate':
        card.activation_pending = false;
        return [200, { id: card.id }];
      case 'sandbox:transactions': {
        const approved = body.outcome === 'approved' && !card.frozen && Number(body.amount_usd) <= card.balance_usd;
        if (approved) card.balance_usd -= Number(body.amount_usd);
        card.transactions.unshift({ id: randomUUID(), description: body.merchant, amount_usd: -Number(body.amount_usd), status: approved ? 'success' : 'declined', decline_reason: approved ? null : 'DECLINED', date: '2027-01-02T12:00:00Z' });
        report('card.transaction', { card_id: card.id });
        return [200, { ok: true }];
      }
      default: return fail(404, 'NOT_FOUND');
    }
  }

  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const url = new URL(req.url ?? '/', 'http://fake');
    const [method, key] = [req.method ?? 'GET', String(req.headers['idempotency-key'] ?? '')];
    const body = raw ? JSON.parse(raw) : {};
    state.calls.push(`${method} ${url.pathname}`);
    if (method === 'POST') state.keys.push(key);
    let result = !req.headers.authorization?.startsWith('Bearer vbd_') ? fail(401, 'UNAUTHORIZED')
      : state.intercept?.(method, url.pathname, body) ?? byKey.get(key);
    if (!result) {
      result = answer(method, url, body, key);
      if (key && result[0] < 400) byKey.set(key, result); // a repeat with the same key gets the first answer
    }
    if (state.dropAnswers > 0 && method === 'POST') {
      state.dropAnswers--;
      req.socket.destroy();
      return;
    }
    res.writeHead(result[0], { 'content-type': 'application/json' }).end(JSON.stringify(result[1]));
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  return {
    state,
    cards,
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () => new Promise((done) => { server.close(done); server.closeAllConnections(); }),
  };
}

/** A webhook as Vibed sends it: the body and the signature of its raw bytes. */
export function signedWebhook(secret: string, event: { id: string; type: string; data?: object }) {
  const body = JSON.stringify({ created_at: '2027-01-02T12:00:00Z', data: {}, ...event });
  return { body, signature: createHmac('sha256', secret).update(body).digest('hex') };
}
