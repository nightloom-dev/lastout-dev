import { USDC_MINT } from '@lastout/core';
import { Keypair, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { createServer } from 'node:http';
import {
  base58, MARKET_PROGRAM, programOf, put, receipts, seconds, send, simulate, stockMint, tokenHolding, voyageAccount, type Receipt, type Swap,
} from './ledger';
import { mintOf, PROGRAM_ID, TEST_WALLET, TOKENS, type ChainState, type TokenName } from './stand';

// Stands in for a Solana node and for the Terminal API of Vibed, in one process: a purchase on the market must show up on
// the chain. `POST /state` lets a scenario prepare the chain.
const CLOCK = 'SysvarC1ock11111111111111111111111111111111';
const names = Object.keys(TOKENS) as TokenName[];
const mints = new Set([USDC_MINT, ...names.map(mintOf)]);
/** Every token has six decimals and costs a cent, so a micro-dollar buys a hundred base units. */
const UNITS_PER_MICRO = 100n;
const PRICE = 0.01;

const context = () => ({ slot: receipts.length + 2 });
const freshBlockhash = () => Keypair.generate().publicKey.toBase58();
const decode = (transaction: string) => VersionedTransaction.deserialize(Buffer.from(transaction, 'base64'));
const uiAmount = (amount: bigint) => ({ amount: String(amount), decimals: 6, uiAmount: Number(amount) / 1e6, uiAmountString: String(Number(amount) / 1e6) });

function mintBytes(): Buffer {
  const bytes = Buffer.alloc(82); // no mint authority, no freeze authority
  bytes.writeBigUInt64LE(10n ** 15n, 36);
  bytes.set([6, 1], 44);
  return bytes;
}

function tokenBytes({ owner, mint, amount }: { owner: string; mint: string; amount: bigint }): Buffer {
  const bytes = Buffer.alloc(165);
  bytes.set(new PublicKey(mint).toBytes());
  bytes.set(new PublicKey(owner).toBytes(), 32);
  bytes.writeBigUInt64LE(amount, 64);
  bytes[108] = 1;
  return bytes;
}

function clockBytes(): Buffer {
  const bytes = Buffer.alloc(40);
  bytes.writeBigInt64LE(BigInt(seconds()), 32);
  return bytes;
}

function account(address: string, encoding?: string) {
  const make = (owner: string, bytes: Buffer, type?: string, info?: object) => ({
    lamports: address === TEST_WALLET.publicKey.toBase58() ? 1_000_000_000 : 2_039_280, owner, executable: false, rentEpoch: 0, space: bytes.length,
    data: encoding === 'jsonParsed' && info ? { program: 'spl-token', space: bytes.length, parsed: { type, info } } : [bytes.toString('base64'), 'base64'],
  });
  if (address === CLOCK) return make('Sysvar1111111111111111111111111111111111111', clockBytes());
  if (address === TEST_WALLET.publicKey.toBase58()) return make('11111111111111111111111111111111', Buffer.alloc(0));
  if (mints.has(address)) return stockMint(address) ?? make(programOf(address).toBase58(), mintBytes(), 'mint', { decimals: 6, freezeAuthority: null, mintAuthority: null, isInitialized: true, supply: String(10n ** 15n) });
  const holding = tokenHolding(address);
  if (holding) return make(programOf(holding.mint).toBase58(), tokenBytes(holding), 'account', { mint: holding.mint, owner: holding.owner, state: 'initialized', isNative: false, tokenAmount: uiAmount(holding.amount) });
  const voyage = voyageAccount(address);
  return voyage ? make(PROGRAM_ID.toBase58(), voyage) : null;
}

function describe({ signature, slot, blockTime, tx, before, after, logs }: Receipt) {
  const { message } = tx;
  const accountKeys = message.staticAccountKeys.map((k) => k.toBase58());
  // A node lists the token accounts of the transaction by index. The market instruction names none, so the index is not real.
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((k) => before.get(k)?.amount !== after.get(k)?.amount);
  const balances = (of: Receipt['before']) => changed.flatMap((k, accountIndex) => {
    const holding = of.get(k);
    return holding ? [{ accountIndex, owner: holding.owner, mint: holding.mint, programId: programOf(holding.mint).toBase58(), uiTokenAmount: uiAmount(holding.amount) }] : [];
  });
  const lamports = accountKeys.map(() => 1_000_000_000);
  return {
    slot, blockTime, version: message.version,
    meta: {
      err: null, fee: 5000, preBalances: lamports, postBalances: lamports, innerInstructions: [], logMessages: logs,
      preTokenBalances: balances(before), postTokenBalances: balances(after), loadedAddresses: { readonly: [], writable: [] },
    },
    transaction: {
      signatures: [signature],
      message: {
        accountKeys, header: message.header, recentBlockhash: message.recentBlockhash, addressTableLookups: [],
        instructions: message.compiledInstructions.map((ix) => ({ programIdIndex: ix.programIdIndex, accounts: ix.accountKeyIndexes, data: base58(ix.data) })),
      },
    },
  };
}

const known = (signature: string) => receipts.find((r) => r.signature === signature);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the parameters of a node have no common shape
const methods: Record<string, (...params: any[]) => unknown> = {
  getLatestBlockhash: () => ({ context: context(), value: { blockhash: freshBlockhash(), lastValidBlockHeight: 1_000_000 } }),
  getAccountInfo: (address: string, config?: { encoding?: string }) => ({ context: context(), value: account(address, config?.encoding) }),
  getMultipleAccounts: (addresses: string[], config?: { encoding?: string }) => ({ context: context(), value: addresses.map((a) => account(a, config?.encoding)) }),
  getTokenAccountBalance: (address: string) => {
    const holding = tokenHolding(address);
    if (!holding) throw new Error('Invalid param: could not find account');
    return { context: context(), value: uiAmount(holding.amount) };
  },
  simulateTransaction: (transaction: string) => ({ context: context(), value: { ...simulate(decode(transaction)), accounts: null, unitsConsumed: 5000 } }),
  sendTransaction: (transaction: string) => send(decode(transaction)),
  getSignatureStatuses: (signatures: string[]) => ({
    context: context(),
    value: signatures.map((s) => {
      const receipt = known(s);
      return receipt ? { slot: receipt.slot, confirmations: 1, err: null, status: { Ok: null }, confirmationStatus: 'confirmed' } : null;
    }),
  }),
  getSignaturesForAddress: (address: string, { until, before }: { until?: string; before?: string } = {}) => {
    const newest = receipts.toReversed();
    const end = newest.findIndex((r) => r.signature === until);
    return newest.slice(newest.findIndex((r) => r.signature === before) + 1, end < 0 ? undefined : end)
      .filter((r) => r.tx.message.staticAccountKeys.some((k) => k.toBase58() === address))
      .map(({ signature, slot, blockTime }) => ({ signature, slot, blockTime, err: null, memo: null, confirmationStatus: 'confirmed' }));
  },
  getTransaction: (signature: string) => {
    const receipt = known(signature);
    return receipt ? describe(receipt) : null;
  },
};

function rpc({ id, method, params }: { id: unknown; method: string; params?: unknown[] }) {
  try {
    const run = methods[method];
    if (!run) throw new Error(`the fake node has no ${method}`);
    return { jsonrpc: '2.0', id, result: run(...(params ?? [])) };
  } catch (e) {
    return { jsonrpc: '2.0', id, error: { code: -32002, message: (e as Error).message } };
  }
}

const token = (name: TokenName) => ({
  mint: mintOf(name), symbol: name, name: `${name} token`, logo: null, decimals: 6, price: PRICE, change24h: 1.5, mcap: 10_000_000, liquidity: 500_000,
  volume24h: 120_000, holders: 1200, trendingRank: names.indexOf(name) + 1, stock: stockMint(mintOf(name)) !== undefined, listedAt: '2026-01-01T00:00:00Z', spark: [PRICE, PRICE],
});

interface Order { wallet: string; mint: string; side: 'buy' | 'sell'; usd?: number; amount?: string }
/** The fee is one percent of the dollars, and all of it goes to the partner. */
function price({ wallet, mint, side, usd = 0, amount = '0' }: Order) {
  const amountIn = side === 'buy' ? BigInt(Math.round(usd * 1e6)) : BigInt(amount);
  const dollars = side === 'buy' ? amountIn : amountIn / UNITS_PER_MICRO;
  const fee = dollars / 100n;
  const amountOut = side === 'buy' ? (dollars - fee) * UNITS_PER_MICRO : dollars - fee;
  const swap: Swap = { wallet, mint, side, amountIn: String(amountIn), amountOut: String(amountOut), fee: String(fee) };
  const quote = { amountIn: swap.amountIn, amountOut: swap.amountOut, minAmountOut: String((amountOut * 99n) / 100n), feeOut: swap.fee, partnerFee: swap.fee };
  return { swap, quote };
}

const built = new Map<string, Buffer>();
function build(order: Order) {
  const { swap, quote } = price(order);
  const payerKey = new PublicKey(order.wallet);
  const instruction = new TransactionInstruction({
    programId: MARKET_PROGRAM, keys: [{ pubkey: payerKey, isSigner: true, isWritable: true }], data: Buffer.from(JSON.stringify(swap)),
  });
  const message = new TransactionMessage({ payerKey, recentBlockhash: freshBlockhash(), instructions: [instruction] }).compileToV0Message();
  const fingerprint = message.recentBlockhash;
  built.set(fingerprint, Buffer.from(message.serialize()));
  return { transaction: Buffer.from(new VersionedTransaction(message).serialize()).toString('base64'), fingerprint, quote };
}

function submit({ fingerprint, signed_transaction }: { fingerprint: string; signed_transaction: string }) {
  const tx = decode(signed_transaction);
  if (!built.get(fingerprint)?.equals(tx.message.serialize())) throw new Error('not the transaction that was built');
  return { signature: send(tx) };
}

function market(path: string, query: URLSearchParams, body: unknown): unknown {
  if (path === '/tokens') return { tokens: names.map(token) };
  if (path === '/search') return { tokens: names.filter((n) => n.toLowerCase().includes(query.get('q')?.toLowerCase() ?? '')).map(token) };
  if (path === '/quote') return { quote: price(body as Order).quote };
  if (path === '/build') return build(body as Order);
  if (path === '/submit') return submit(body as Parameters<typeof submit>[0]);
  const [, mint, rest] = /^\/tokens\/(\w+)(?:\/(\w+))?$/.exec(path) ?? [];
  const name = names.find((n) => mintOf(n) === mint);
  if (!name) return undefined;
  if (rest === 'trades') return { trades: [] };
  if (rest !== 'candles') return token(name);
  const minute = Math.floor(seconds() / 60) * 60;
  return { candles: Array.from({ length: 60 }, (_, i) => ({ t: minute - (59 - i) * 60, o: PRICE, h: PRICE * 1.01, l: PRICE * 0.99, c: PRICE, v: 100 })) };
}

createServer(async (req, res) => {
  const answer = (status: number, body: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body: unknown = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname === '/state') {
      put(body as ChainState);
      return void answer(200, {});
    }
    if (pathname.startsWith('/terminal/')) {
      const found = market(pathname.slice('/terminal'.length), searchParams, body);
      return void (found ? answer(200, found) : answer(404, { error: { code: 'NOT_FOUND' } }));
    }
    answer(200, Array.isArray(body) ? body.map(rpc) : rpc(body as Parameters<typeof rpc>[0]));
  } catch (e) {
    console.error('fake node:', (e as Error).message);
    answer(400, { error: { code: 'BAD_REQUEST' } });
  }
}).listen(Number(process.env.NODE_PORT), '127.0.0.1');
