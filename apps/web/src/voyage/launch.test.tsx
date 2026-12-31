import { STOCK_MINTS } from '@lastout/core';
import { tokenAddress, voyageAddress } from '@lastout/core/program';
import { Keypair, PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokens } from './chain';
import { launch, loadPending, lockPosition, NotBought, type Captain } from './launch';
import { Unlocked } from './launch-screen';
import { toMicroUsdc } from './trade';

const TOKEN_PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const wallet = Keypair.generate();
const programId = Keypair.generate().publicKey;
const mint = Keypair.generate().publicKey.toBase58();
const base64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const blockhash = Keypair.generate().publicKey.toBase58();
// Stands for the transaction of the market: any bytes that must come back to it untouched.
const purchase = base64(new VersionedTransaction(
  new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: blockhash, instructions: [] }).compileToV0Message(),
).serialize());
const terms = { mint, usdc: 10_000_000n, headstartSecs: 60, maxDurationSecs: 1800 };

let chain: { sol: number; usdc: bigint; held: bigint; multiplier: string; mintAuthority: number; voyage: boolean; cut: boolean };
/** What left the browser, in order. */
let sent: string[];
let bodies: Record<string, Record<string, unknown>>;

const tokenAccount = (amount: bigint) => {
  const data = Buffer.alloc(165);
  data.writeBigUInt64LE(amount, 64);
  return { lamports: 1, owner: TOKEN_PROGRAM, data: [data.toString('base64'), 'base64'] };
};
const mintAccount = () => {
  const data = Buffer.alloc(82);
  data.writeUInt32LE(chain.mintAuthority, 0);
  data[44] = 5;
  return { lamports: 1, owner: TOKEN_PROGRAM, data: [data.toString('base64'), 'base64'] };
};

function account(key: string) {
  const own = wallet.publicKey;
  const ata = (m: string) => tokenAddress(own, new PublicKey(m), new PublicKey(TOKEN_PROGRAM)).toBase58();
  if (key === own.toBase58()) return { lamports: chain.sol, owner: '11111111111111111111111111111111', data: ['', 'base64'] };
  if (key === mint || key === STOCK_MINTS.AAPL) return mintAccount();
  if (key === ata(mint)) return tokenAccount(chain.held);
  if (chain.voyage && loadPending(own) && key === pdaOfPending()) return tokenAccount(0n);
  return key === ata('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v') ? tokenAccount(chain.usdc) : null;
}
const pdaOfPending = () =>
  voyageAddress(programId, wallet.publicKey, new PublicKey(mint), BigInt(loadPending(wallet.publicKey)!.voyageId)).toBase58();

async function server(path: string, init: { body: string }) {
  const body = JSON.parse(init.body);
  if (path !== '/api/rpc') {
    sent.push(path);
    bodies[path] = body;
    if (path === '/api/trade/build') {
      return Response.json({ transaction: purchase, fingerprint: 'f1', quote: { minAmountOut: '12345600' } });
    }
    if (path === '/api/trade/submit') chain.held += 12_400_000n;
    return Response.json({ signature: 'buy' });
  }
  const results: Record<string, () => unknown> = {
    getMultipleAccounts: () => ({ value: (body.params[0] as string[]).map(account) }),
    getAccountInfo: () => ({
      value: {
        owner: TOKEN_PROGRAM,
        data: { parsed: { info: { decimals: 5, extensions: [{
          extension: 'scaledUiAmountConfig',
          state: { multiplier: chain.multiplier, newMultiplier: chain.multiplier, newMultiplierEffectiveTimestamp: 0 },
        }] } } },
      },
    }),
    getLatestBlockhash: () => ({ value: { blockhash } }),
    getSignatureStatuses: () => ({ value: [{ err: null, confirmationStatus: 'confirmed' }] }),
    sendTransaction: () => 'lock-signature',
  };
  if (body.method === 'sendTransaction') {
    if (chain.cut) throw new Error('offline');
    sent.push('lock');
  }
  return Response.json({ result: results[body.method]!() });
}

const sign = vi.fn(async (transactions: VersionedTransaction[]) => {
  for (const t of transactions) if (t.message.staticAccountKeys[0]!.equals(wallet.publicKey)) t.sign([wallet]);
  return transactions;
});
const captain: Captain = { programId, wallet: wallet.publicKey, sign };
const run = (over: Partial<typeof terms> = {}) => launch(captain, { ...terms, ...over }, () => {});

/** Lets the launch wait for the status of the lock without waiting for real. */
async function confirmed<T>(work: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(2_000);
  return work;
}

beforeEach(() => {
  vi.useFakeTimers();
  chain = { sol: 50_000_000, usdc: 100_000_000n, held: 0n, multiplier: '1', mintAuthority: 0, voyage: false, cut: false };
  sent = [];
  bodies = {};
  sign.mockClear();
  const stored = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => stored.set(k, v),
    removeItem: (k: string) => stored.delete(k),
  });
  vi.stubGlobal('fetch', server);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a launch', () => {
  it('signs the untouched purchase and the lock of the least amount in one prompt', async () => {
    let given: string[] = [];
    sign.mockImplementationOnce(async (transactions) => {
      given = transactions.map((t) => base64(t.serialize()));
      return transactions;
    });
    const pda = await confirmed(run());

    expect(sign).toHaveBeenCalledTimes(1);
    expect(given).toHaveLength(2);
    expect(given[0]).toBe(purchase);
    const lock = VersionedTransaction.deserialize(Buffer.from(given[1]!, 'base64')).message;
    const data = Buffer.from(lock.compiledInstructions[0]!.data);
    expect(data.readBigUInt64LE(16)).toBe(12_345_600n);
    expect(bodies['/api/trade/build']).toMatchObject({ side: 'buy', usdc: '10000000', role: 'captain', pda });
    expect(sent).toEqual(['/api/trade/build', '/api/trade/submit', 'lock', '/api/voyages/sync']);
    expect(bodies['/api/voyages/sync']).toEqual({ signature: 'lock-signature' });
    expect(loadPending(wallet.publicKey)).toBeNull();
  });

  it('does not send the lock when the purchase fails', async () => {
    vi.stubGlobal('fetch', (path: string, init: { body: string }) => (path === '/api/trade/submit'
      ? Promise.resolve(Response.json({ error: { code: 'X', message: 'The purchase failed.' } }, { status: 502 }))
      : server(path, init)));
    await expect(run()).rejects.toThrow('The purchase failed.');
    expect(sent).not.toContain('lock');
  });

  it('cut after the purchase is locked later without buying again', async () => {
    chain.cut = true;
    await expect(run()).rejects.toThrow();
    const pending = loadPending(wallet.publicKey)!;
    expect(pending.amount).toBe('12345600');
    await expect(run()).rejects.toThrow('waiting to be locked');

    chain.cut = false;
    sent = [];
    await confirmed(lockPosition(captain, pending));
    expect(sent).toEqual(['lock', '/api/voyages/sync']);
    expect(loadPending(wallet.publicKey)).toBeNull();
  });

  it('does not lock twice when only the confirmation was lost', async () => {
    chain.cut = true;
    await expect(run()).rejects.toThrow();
    chain.voyage = true;
    const pda = pdaOfPending();
    sent = [];
    expect(await lockPosition(captain, loadPending(wallet.publicKey)!)).toBe(pda);
    expect(sent).toEqual([]);
  });

  it('asks for nothing when the tokens never arrived', async () => {
    chain.cut = true;
    await expect(run()).rejects.toThrow();
    chain.held = 0n;
    sign.mockClear();
    await expect(lockPosition(captain, loadPending(wallet.publicKey)!)).rejects.toBeInstanceOf(NotBought);
    expect(sign).not.toHaveBeenCalled();
  });

  it('does not take tokens held before for a purchase that failed', async () => {
    chain.held = 50_000_000n;
    vi.stubGlobal('fetch', (path: string, init: { body: string }) => (path === '/api/trade/submit'
      ? Promise.resolve(Response.json({ error: { code: 'X', message: 'Slippage.' } }, { status: 502 }))
      : server(path, init)));
    await expect(run()).rejects.toThrow('Slippage.');
    sign.mockClear();
    await expect(lockPosition(captain, loadPending(wallet.publicKey)!)).rejects.toBeInstanceOf(NotBought);
    expect(sign).not.toHaveBeenCalled();
  });

  it('locks a purchase that arrived although its answer was lost, next to tokens held before', async () => {
    chain.held = 50_000_000n;
    vi.stubGlobal('fetch', async (path: string, init: { body: string }) => {
      const answer = await server(path, init);
      if (path === '/api/trade/submit') throw new Error('The connection was lost.');
      return answer;
    });
    await expect(run()).rejects.toThrow('No connection.');
    sent = [];
    await confirmed(lockPosition(captain, loadPending(wallet.publicKey)!));
    expect(sent).toEqual(['lock', '/api/voyages/sync']);
  });

  it('shows the amount of a scaled stock as the wallet does, before signing and after a cut launch', async () => {
    chain.multiplier = '2';
    chain.cut = true;
    const shown = vi.fn();
    await expect(launch(captain, { ...terms, mint: STOCK_MINTS.AAPL }, shown)).rejects.toThrow();
    expect(shown).toHaveBeenCalledWith('246.912');
    const html = renderToStaticMarkup(
      <Unlocked pending={loadPending(wallet.publicKey)!} busy={false} missing={false} onLock={() => {}} onDiscard={() => {}} />,
    );
    expect(html).toContain('246.912');
  });

  it('checks the limit, the balances and the token before anything is built or signed', async () => {
    await expect(run({ usdc: 9_999_999n })).rejects.toThrow('from $10.00 to $500.00');
    await expect(run({ usdc: 500_000_001n })).rejects.toThrow('from $10.00 to $500.00');
    chain.usdc = 9_000_000n;
    await expect(run()).rejects.toThrow('Not enough USDC');
    chain.usdc = 100_000_000n;
    chain.sol = 9_999_999;
    await expect(run()).rejects.toThrow('Not enough SOL');
    chain.sol = 50_000_000;
    chain.mintAuthority = 1;
    await expect(run()).rejects.toThrow('cannot be locked');
    expect(sent).toEqual([]);
    expect(sign).not.toHaveBeenCalled();
    // A listed stock is accepted with the powers of its issuer.
    await confirmed(run({ mint: STOCK_MINTS.AAPL }));
  });

  it('sends nothing when the wallet refuses, and remembers no purchase', async () => {
    sign.mockRejectedValueOnce(new Error('User rejected the request.'));
    await expect(run()).rejects.toThrow('nothing was sent. User rejected the request.');
    expect(sent).toEqual(['/api/trade/build']);
    expect(loadPending(wallet.publicKey)).toBeNull();
  });
});

describe('the launch screen', () => {
  it('offers only to lock after a cut launch', () => {
    const pending = { mint, tokenProgram: TOKEN_PROGRAM, decimals: 5, multiplier: 1, before: '0', voyageId: '1', amount: '12345600', headstartSecs: 60, maxDurationSecs: 1800 };
    const html = renderToStaticMarkup(<Unlocked pending={pending} busy={false} missing={false} onLock={() => {}} onDiscard={() => {}} />);
    expect(html).toContain('Lock the position');
    expect(html).toContain('123.456');
    expect(html).not.toContain('>Launch<');
    expect(html).not.toContain('Discard');
  });

  it('reads and prints amounts without floating point', () => {
    expect([toMicroUsdc('10'), toMicroUsdc('12.5'), toMicroUsdc('1e3'), toMicroUsdc('')]).toEqual([10_000_000n, 12_500_000n, null, null]);
    const print = (units: string, decimals: number) => tokens(units, { decimals, multiplier: 1 });
    expect([print('1', 6), print('123456000', 5), print('7', 0)]).toEqual(['0.000001', '1,234.56', '7']);
  });
});
