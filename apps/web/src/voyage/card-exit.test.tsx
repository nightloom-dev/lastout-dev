import { USDC_MINT, type CardPayment, type VoyageView } from '@lastout/core';
import { tokenAddress } from '@lastout/core/program';
import { Keypair, PublicKey, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { base58, cardExit, IDLE, PaymentExpired, repeatTransfer, sellForCard, sendTransfer, type CardSale, type ExitScreen } from './card-exit';
import { CardChoice, CardExit, CardExitView, fetchLiveCards, liveCards, type ExitCard } from './card-exit-panel';
import { TOKEN_PROGRAM } from './launch';
import { TradePanel } from './trade-panel';

// The wallet extension and the signed-in session are outside this screen.
const outside = vi.hoisted(() => ({ me: null as { wallet: string } | null, wallet: '' }));
vi.mock('@solana/wallet-adapter-react', () => ({
  useWallet: () => ({ publicKey: outside.wallet ? { toBase58: () => outside.wallet } : null, signTransaction: async () => {} }),
}));
vi.mock('../shared/wallet', () => ({ useSession: () => ({ me: outside.me }) }));

const now = Date.parse('2027-01-02T12:00:00.000Z');
const at = (secs: number) => new Date(now + secs * 1000).toISOString();
const passenger = Keypair.generate();
const wallet = passenger.publicKey.toBase58();
const receiver = Keypair.generate().publicKey;
const mintAddress = Keypair.generate().publicKey.toBase58();
const voyage: VoyageView = {
  pda: Keypair.generate().publicKey.toBase58(), voyageId: '1', captain: Keypair.generate().publicKey.toBase58(), captainHandle: null,
  isGenesis: false, mint: mintAddress, mode: 'blitz', initialAmount: '1', totalStaked: '1', headstartSecs: 60, createdAt: at(-600),
  maxExpiryAt: at(3660), hornAt: null, autoHornAt: at(3600), closedAt: null, entryPrice: null, impactBps: null, boardingOpen: true,
};
const mint = { address: mintAddress, program: TOKEN_PROGRAM.toBase58(), decimals: 6, multiplier: 1 };
const payment: CardPayment = { id: 'p1', payAddress: receiver.toBase58(), payAmount: '12345678', cardAmount: '11800000', expiresAt: at(600) };

const saleTx = () => {
  const message = new TransactionMessage({
    payerKey: passenger.publicKey, recentBlockhash: PublicKey.default.toBase58(),
    instructions: [SystemProgram.transfer({ fromPubkey: passenger.publicKey, toPubkey: receiver, lamports: 1 })],
  });
  return Buffer.from(new VersionedTransaction(message.compileToV0Message()).serialize()).toString('base64');
};

type Answer = unknown | (() => unknown);
/** A node and our API: each call takes the next answer of its method or path, and the last one repeats. */
function network(over: Record<string, Answer[]> = {}) {
  const answers: Record<string, Answer[]> = {
    getMultipleAccounts: [{ value: [null, null, { data: { parsed: { info: { tokenAmount: { amount: '500' } } } } }] }],
    '/api/trade/build': [{ transaction: saleTx(), fingerprint: 'f', quote: { minAmountOut: '13000000' } }],
    '/api/cards/payment': [payment],
    getLatestBlockhash: [{ value: { blockhash: Keypair.generate().publicKey.toBase58() } }],
    '/api/trade/submit': [{ signature: 'sale' }],
    '/api/voyages/sync': [{}],
    sendTransaction: ['transfer'],
    getSignatureStatuses: [{ value: [{ err: null, confirmationStatus: 'confirmed' }] }],
    ...over,
  };
  const calls: { name: string; body: { params?: unknown[] } & Record<string, unknown>; headers?: Record<string, string> }[] = [];
  vi.stubGlobal('fetch', async (path: string, init: { body?: string; headers?: Record<string, string> }) => {
    const body = init.body ? JSON.parse(init.body) : {};
    const name: string = path === '/api/rpc' ? body.method : path;
    // The sync is asked for and not waited for, so its place in the order says nothing.
    if (name !== '/api/voyages/sync') calls.push({ name, body, headers: init.headers });
    const list = answers[name]!;
    let answer = list.length > 1 ? list.shift() : list[0];
    if (typeof answer === 'function') answer = answer();
    if (answer instanceof Response) return answer;
    return Response.json(path === '/api/rpc' ? { result: answer } : answer);
  });
  return calls;
}
const names = (calls: { name: string }[]) => calls.map((c) => c.name);
const failure = (message: string) => () => Response.json({ error: { code: 'X', message } }, { status: 502 });

const signAll = vi.fn(async (list: VersionedTransaction[]) => {
  for (const tx of list) tx.sign([passenger]);
  return list;
});
const sign = async (tx: VersionedTransaction) => (await signAll([tx]))[0]!;
const sell = (over: Partial<CardSale> = {}) =>
  sellForCard({ voyage, mint, wallet, cardId: 'card', keyFor: () => 'key-12345', signAll, onSign: () => {}, ...over });
/** Runs what waits for the chain on fake time. */
async function settle<T>(run: Promise<T>): Promise<T> {
  run.catch(() => {});
  await vi.advanceTimersByTimeAsync(120_000);
  return run;
}

beforeEach(() => {
  vi.useFakeTimers({ now });
  signAll.mockClear();
  Object.assign(outside, { me: null, wallet: '' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('exit to a virtual card', () => {
  it('signs both at once and sends the transfer only after the sale is confirmed', async () => {
    const calls = network();
    const transfer = await settle(sell());
    expect(signAll).toHaveBeenCalledTimes(1);
    expect(signAll.mock.calls[0]![0]).toHaveLength(2);
    expect(names(calls)).not.toContain('sendTransaction');
    await settle(sendTransfer(transfer));
    expect(names(calls)).toEqual([
      'getMultipleAccounts', '/api/trade/build', '/api/cards/payment', 'getLatestBlockhash', '/api/trade/submit',
      'getSignatureStatuses', 'sendTransaction', 'getSignatureStatuses',
    ]);
    const asked = calls.find((c) => c.name === '/api/cards/payment')!;
    expect(asked.body).toEqual({ cardId: 'card', maxPay: '13000000' });
    expect(asked.headers).toEqual({ 'idempotency-key': 'key-12345' });
  });

  it('sends exactly the sum of the answer to the address of the answer', async () => {
    const calls = network();
    await settle(sell().then(sendTransfer));
    const [wire] = calls.find((c) => c.name === 'sendTransaction')!.body.params as [string];
    const { message } = VersionedTransaction.deserialize(Buffer.from(wire, 'base64'));
    const move = message.compiledInstructions.at(-1)!;
    const key = (i: number) => message.staticAccountKeys[move.accountKeyIndexes[i]!]!.toBase58();
    const usdc = new PublicKey(USDC_MINT);
    expect(message.staticAccountKeys[move.programIdIndex]!.toBase58()).toBe(TOKEN_PROGRAM.toBase58());
    expect([key(0), key(1), key(2), key(3)]).toEqual([
      tokenAddress(passenger.publicKey, usdc, TOKEN_PROGRAM).toBase58(), USDC_MINT,
      tokenAddress(receiver, usdc, TOKEN_PROGRAM).toBase58(), wallet,
    ]);
    const data = Buffer.from(move.data);
    expect([data[0], data.readBigUInt64LE(1), data[9]]).toEqual([12, 12_345_678n, 6]);
  });

  it.each([
    ['is not submitted', { '/api/trade/submit': [failure('The market is down.')] }],
    ['is refused by the chain', { getSignatureStatuses: [{ value: [{ err: 'Refused' }] }] }],
    ['is never confirmed', { getSignatureStatuses: [{ value: [null] }] }],
  ])('sends no transfer when the sale %s', async (_, answers) => {
    const calls = network(answers);
    await expect(settle(sell().then(sendTransfer))).rejects.toThrow();
    expect(names(calls)).not.toContain('sendTransaction');
  });

  it('repeats a lost transfer with a new signature and no second payment', async () => {
    const calls = network({
      sendTransaction: [failure('Connection lost.'), 'transfer'],
      simulateTransaction: [{ value: { err: 'BlockhashNotFound' } }],
      getSignatureStatuses: [
        { value: [{ err: null, confirmationStatus: 'confirmed' }] }, { value: [null] },
        { value: [{ err: null, confirmationStatus: 'confirmed' }] },
      ],
    });
    const transfer = await settle(sell());
    await expect(settle(sendTransfer(transfer))).rejects.toThrow();
    const first = transfer.signed;
    await settle(repeatTransfer(transfer, wallet, sign));
    expect(transfer.signed).not.toBe(first);
    expect(names(calls).filter((n) => n === 'sendTransaction')).toHaveLength(2);
    expect(names(calls).filter((n) => n === '/api/cards/payment')).toHaveLength(1);
  });

  it.each([
    ['may still arrive', { err: null }, null, 'can still arrive'],
    ['has arrived', { err: 'AlreadyProcessed' }, { err: null, confirmationStatus: 'finalized' }, null],
  ])('does not pay twice when the first transfer %s', async (_, simulation, status, error) => {
    const calls = network({ simulateTransaction: [{ value: simulation }] });
    const transfer = await settle(sell());
    network({ simulateTransaction: [{ value: simulation }], getSignatureStatuses: [{ value: [status] }] });
    signAll.mockClear();
    const run = settle(repeatTransfer(transfer, wallet, sign));
    if (error) await expect(run).rejects.toThrow(error);
    else await run;
    expect(signAll).not.toHaveBeenCalled();
    expect(names(calls)).not.toContain('sendTransaction');
  });

  it('sends nothing for an expired payment', async () => {
    const calls = network();
    const transfer = await settle(sell());
    vi.setSystemTime(now + 600_000);
    await expect(sendTransfer(transfer)).rejects.toThrow(PaymentExpired);
    expect(names(calls)).not.toContain('sendTransaction');
  });

  it('asks for no signature when the payment is already expired or the sale has no minimum', async () => {
    network({ '/api/cards/payment': [{ ...payment, expiresAt: at(0) }] });
    await expect(sell()).rejects.toThrow('expired before the sale, so nothing was sold');
    const calls = network({ '/api/trade/build': [{ transaction: saleTx(), fingerprint: 'f', quote: { minAmountOut: '0' } }] });
    await expect(sell()).rejects.toThrow('at least');
    expect(names(calls)).not.toContain('/api/cards/payment');
    expect(signAll).not.toHaveBeenCalled();
  });

  it('writes a signature the way the node reads it', () => {
    expect(base58(passenger.publicKey.toBytes())).toBe(wallet);
    expect(base58(PublicKey.default.toBytes())).toBe(PublicKey.default.toBase58());
  });
});

describe('the choice on the screen', () => {
  const card = (over: Partial<ExitCard>): ExitCard => ({ id: 'c', mode: 'live', type: 'online', status: 'active', last4: '4242', ...over });

  it('offers only live cards that were not cancelled', () => {
    const cards = [card({ id: 'a' }), card({ id: 'b', mode: 'sandbox' }), card({ id: 'd', status: 'failed' })];
    expect(liveCards(cards).map((c) => c.id)).toEqual(['a']);
  });

  it('warns that the money cannot be returned before anything is signed', () => {
    const html = renderToStaticMarkup(<CardChoice cards={[card({})]} card="c" busy={false} pick={() => {}} start={() => {}} />);
    expect(html.indexOf('cannot be returned')).toBeGreaterThan(-1);
    expect(html.indexOf('cannot be returned')).toBeLessThan(html.indexOf('Sell and load the card'));
  });

  const view = (cards: ExitCard[], screen: ExitScreen = IDLE) => (
    <CardExitView cards={cards} screen={screen} open={false} card="c" toggle={() => {}} pick={() => {}} start={() => {}} />
  );
  const panel = (exit: ReactNode) => renderToStaticMarkup(
    <TradePanel voyage={voyage} mint={mint} holdings={{ vault: '1', captain: '0', own: '500' }} open leaving={false} unlock="" trades={[]} changed={() => {}}>
      {exit}
    </TradePanel>,
  );
  const evacuate = /<button(?![^>]*\sdisabled="")[^>]*>Evacuate<\/button>/;

  it('leaves only Evacuate without a sign-in', () => {
    Object.assign(outside, { wallet: 'PassengerWa11et' });
    const html = panel(<CardExit voyage={voyage} mint={mint} changed={() => {}} />);
    expect(html).toMatch(evacuate);
    expect(html).not.toContain('virtual card');
  });

  it('adds the exit to a card next to Evacuate only when there is a live card', async () => {
    outside.wallet = 'PassengerWa11et';
    network({ '/api/cards': [{ cards: [card({ mode: 'sandbox' })] }, { cards: [card({})] }] });
    const none = panel(view(await fetchLiveCards()));
    expect(none).toMatch(evacuate);
    expect(none).not.toContain('virtual card');
    const one = panel(view(await fetchLiveCards()));
    expect(one).toMatch(evacuate);
    expect(one).toContain('Exit to a virtual card');
  });

  it('has no cards when the list cannot be read', async () => {
    network({ '/api/cards': [failure('Down.')] });
    await expect(fetchLiveCards()).resolves.toEqual([]);
  });

  it('does not claim where the money is after an unconfirmed transfer', () => {
    const html = renderToStaticMarkup(view([], { ...IDLE, unsent: { payment, signed: VersionedTransaction.deserialize(Buffer.from(saleTx(), 'base64')) } }));
    expect(html).toContain('The transfer was not confirmed.');
    expect(html).not.toContain('still in your wallet');
  });
});

describe('the actions on the screen', () => {
  function screen() {
    let shown: ExitScreen = IDLE;
    const changed = vi.fn();
    const exit = cardExit((change) => { shown = { ...shown, ...change }; });
    const start = (over: Partial<CardSale> = {}) => settle(exit.start({ voyage, mint, wallet, cardId: 'card', signAll, ...over }, changed));
    const repeat = () => settle(exit.repeat(shown.unsent!, wallet, sign, changed));
    return { start, repeat, changed, shown: () => shown };
  }
  const keys = (calls: ReturnType<typeof network>) => calls.filter((c) => c.name === '/api/cards/payment').map((c) => c.headers!['idempotency-key']);
  const confirmedOnce = { value: [{ err: null, confirmationStatus: 'confirmed' }] };
  const lost = () => ({ sendTransaction: [failure('Connection lost.'), 'transfer'], simulateTransaction: [{ value: { err: 'BlockhashNotFound' } }],
    getSignatureStatuses: [confirmedOnce, { value: [null] }, confirmedOnce] });

  it('reports the money sent to the card', async () => {
    network();
    const { start, changed, shown } = screen();
    await start();
    expect(shown()).toMatchObject({ busy: false, error: '', unsent: undefined });
    expect(shown().status).toContain('Sent to your card');
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('offers the transfer again after a lost one, and sends it', async () => {
    network(lost());
    const { start, repeat, shown } = screen();
    await start();
    expect(shown()).toMatchObject({ busy: false, status: '', error: 'Connection lost.' });
    expect(shown().unsent).toBeDefined();
    await repeat();
    expect(shown().unsent).toBeUndefined();
    expect(shown().status).toContain('Sent to your card');
  });

  it('stops offering the transfer once the payment has expired', async () => {
    network(lost());
    const { start, repeat, shown } = screen();
    await start();
    vi.setSystemTime(now + 600_000);
    await repeat();
    expect(shown().unsent).toBeUndefined();
    expect(shown().error).toContain('has expired');
  });

  it('keeps the payment key while the sale is not done, and takes a new one after it', async () => {
    const calls = network({ '/api/trade/submit': [failure('The market is down.'), { signature: 'sale' }] });
    const { start, shown } = screen();
    await start();
    expect(shown().error).toBe('The market is down. Nothing was sent to the card.');
    await start();
    await start();
    const [first, second, third] = keys(calls);
    expect(second).toBe(first);
    expect(third).not.toBe(second);
  });

  it('refuses a wallet that cannot sign two transactions at once', async () => {
    const calls = network();
    const { start, shown } = screen();
    await start({ signAll: undefined });
    expect(shown().error).toContain('Use Evacuate');
    expect(calls).toHaveLength(0);
  });
});
