import { USDC_MINT } from '@lastout/core';
import { tokenAddress } from '@lastout/core/program';
import { PublicKey, VersionedTransaction } from '@solana/web3.js';
import { createPublicKey, verify } from 'node:crypto';
import idl from '../packages/core/src/idl.json' with { type: 'json' };
import { FEE_WALLET, PROGRAM_ID, type ChainState, type VoyageFields } from './stand';

// The state of the fake chain and the rules of our program over it. The program itself is covered by its own tests;
// here are only the checks that a person can meet on the site.
export const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
/** A purchase or a sale of the fake market is one instruction of this program, with the numbers in its data. */
export const MARKET_PROGRAM = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
export interface Swap {
  wallet: string;
  mint: string;
  side: 'buy' | 'sell';
  amountIn: string;
  amountOut: string;
  /** In micro-USDC, on top of `amountOut` for a sale and inside `amountIn` for a purchase. */
  fee: string;
}

export function base58(bytes: Uint8Array): string {
  let [n, out] = [BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`), ''];
  for (; n; n /= 58n) out = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'[Number(n % 58n)] + out;
  return '1'.repeat(Math.max(0, bytes.findIndex((b) => b !== 0))) + out;
}

class ProgramError extends Error {
  constructor(readonly index: number, readonly code: number, readonly logs: string[]) {
    super(`custom program error: 0x${code.toString(16)}`);
  }
}

interface State {
  voyages: Map<string, VoyageFields>;
  /** By the address of the token account. */
  tokens: Map<string, { owner: string; mint: string; amount: bigint }>;
}
export interface Receipt {
  signature: string;
  slot: number;
  blockTime: number;
  tx: VersionedTransaction;
  before: State['tokens'];
  after: State['tokens'];
  logs: string[];
}

let state: State = { voyages: new Map(), tokens: new Map() };
export const receipts: Receipt[] = [];
export const seconds = () => Math.floor(Date.now() / 1000);

const tokenAccount = (owner: string, mint: string) => tokenAddress(new PublicKey(owner), new PublicKey(mint), TOKEN_PROGRAM).toBase58();

export function put({ voyages = {}, balances = [] }: ChainState): void {
  // A new state, not a change of the old one: the receipts keep the balances they were made with.
  state = { voyages: new Map(state.voyages), tokens: new Map(state.tokens) };
  for (const [pda, fields] of Object.entries(voyages)) state.voyages.set(pda, fields);
  for (const { owner, mint, amount } of balances) state.tokens.set(tokenAccount(owner, mint), { owner, mint, amount: BigInt(amount) });
}
put({ balances: [{ owner: FEE_WALLET, mint: USDC_MINT, amount: '0' }] });

export const tokenHolding = (address: string) => state.tokens.get(address);

/** The bytes of a voyage account, in the field order of the program. */
export function voyageAccount(address: string): Buffer | undefined {
  const voyage = state.voyages.get(address);
  if (!voyage) return undefined;
  const fields = idl.types.find((t) => t.name === 'Voyage')!.type.fields.map(({ name, type }) => {
    if (name === 'token_program') return TOKEN_PROGRAM.toBuffer();
    if (type === 'pubkey') return new PublicKey(voyage[name]!).toBuffer();
    if (type === 'u8') return Buffer.from([255]);
    const word = Buffer.alloc(8);
    word.writeBigInt64LE(BigInt(voyage[name]!));
    return word;
  });
  return Buffer.concat([Buffer.from(idl.accounts.find((a) => a.name === 'Voyage')!.discriminator), ...fields]);
}

function transfer(next: State, from: string, to: { owner: string; mint: string }, amount: bigint): void {
  const source = next.tokens.get(from);
  if (!source || source.amount < amount) throw new Error('insufficient funds');
  const address = tokenAccount(to.owner, to.mint);
  const target = next.tokens.get(address) ?? { ...to, amount: 0n };
  next.tokens.set(from, { ...source, amount: source.amount - amount });
  next.tokens.set(address, { ...target, amount: target.amount + amount });
}

function callProgram(next: State, keys: string[], data: Buffer, index: number, logs: string[]): void {
  const ix = idl.instructions.find((x) => data.subarray(0, 8).equals(Buffer.from(x.discriminator)));
  if (!ix) throw new Error('unknown instruction of the program');
  const account = (name: string) => keys[ix.accounts.findIndex((a) => a.name === name)]!;
  const arg = (name: string) => data.readBigInt64LE(8 + 8 * ix.args.findIndex((a) => a.name === name));
  const title = ix.name.replace(/(^|_)(.)/g, (_, __, letter: string) => letter.toUpperCase());
  logs.push(`Program ${PROGRAM_ID.toBase58()} invoke [1]`, `Program log: Instruction: ${title}`);
  const refuse = (name: string): never => {
    const error = idl.errors.find((e) => e.name === name)!;
    logs.push(`Program log: AnchorError occurred. Error Code: ${name}. Error Number: ${error.code}. Error Message: ${error.msg}.`,
      `Program ${PROGRAM_ID.toBase58()} failed: custom program error: 0x${error.code.toString(16)}`);
    throw new ProgramError(index, error.code, logs);
  };

  const pda = account('voyage');
  const now = seconds();
  if (ix.name === 'open_voyage') {
    const [headstart, duration, amount] = [arg('headstart_secs'), arg('max_duration_secs'), arg('amount')];
    if (next.voyages.has(pda)) throw new Error('the voyage account is already in use');
    if (amount <= 0n) refuse('InvalidAmount');
    if (headstart < 60n || headstart > 600n) refuse('InvalidHeadstart');
    if (duration < 900n || duration < 2n * headstart || duration > 604_800n) refuse('InvalidDuration');
    transfer(next, account('captain_token'), { owner: pda, mint: account('mint') }, amount);
    next.voyages.set(pda, {
      captain: account('captain'), mint: account('mint'), voyage_id: String(arg('voyage_id')), initial_amount: String(amount), total_staked: String(amount),
      headstart_secs: String(headstart), created_at: String(now), max_expiry_ts: String(BigInt(now) + duration), horn_ts: '0', closed_at: '0',
    });
  } else {
    const voyage = next.voyages.get(pda);
    if (!voyage || voyage.captain !== account('captain')) throw new Error('not the voyage of this captain');
    const change = (fields: VoyageFields) => next.voyages.set(pda, { ...voyage, ...fields });
    const [headstart, horn] = [Number(voyage.headstart_secs), Number(voyage.horn_ts)];
    const autoHorn = Number(voyage.max_expiry_ts) - headstart;
    if (ix.name === 'withdraw') {
      if (voyage.closed_at !== '0') refuse('VoyageClosed');
      if (now < Math.min(horn || autoHorn, autoHorn) + headstart) refuse('PassengersAboard');
      const vault = account('vault');
      transfer(next, vault, { owner: voyage.captain, mint: voyage.mint! }, next.tokens.get(vault)!.amount);
      next.tokens.delete(vault);
      change({ closed_at: String(now) });
    } else {
      if (horn || now >= autoHorn) refuse('HornAlreadySounded');
      if (ix.name === 'sound_horn') change({ horn_ts: String(now) });
      else {
        transfer(next, account('captain_token'), { owner: pda, mint: voyage.mint! }, arg('amount'));
        change({ total_staked: String(BigInt(voyage.total_staked!) + arg('amount')) });
      }
    }
  }
  logs.push(`Program ${PROGRAM_ID.toBase58()} success`);
}

function swap(next: State, { wallet, mint, side, amountIn, amountOut, fee }: Swap): void {
  const [paid, got] = side === 'buy' ? [USDC_MINT, mint] : [mint, USDC_MINT];
  // The other side of the market has as much as it needs; the fee is always in dollars and is part of the trade.
  const market = MARKET_PROGRAM.toBase58();
  next.tokens.set(tokenAccount(market, got), { owner: market, mint: got, amount: BigInt(amountOut) + BigInt(fee) });
  transfer(next, tokenAccount(wallet, paid), { owner: market, mint: paid }, BigInt(amountIn));
  transfer(next, tokenAccount(market, got), { owner: wallet, mint: got }, BigInt(amountOut));
  transfer(next, tokenAccount(market, USDC_MINT), { owner: FEE_WALLET, mint: USDC_MINT }, BigInt(fee));
}

function execute(tx: VersionedTransaction): { next: State; logs: string[] } {
  const next: State = { voyages: new Map(state.voyages), tokens: new Map(state.tokens) };
  const logs: string[] = [];
  const keys = tx.message.staticAccountKeys.map((k) => k.toBase58());
  tx.message.compiledInstructions.forEach((ix, index) => {
    const program = keys[ix.programIdIndex];
    const accounts = ix.accountKeyIndexes.map((i) => keys[i]!);
    if (program === PROGRAM_ID.toBase58()) callProgram(next, accounts, Buffer.from(ix.data), index, logs);
    if (program === MARKET_PROGRAM.toBase58()) swap(next, JSON.parse(Buffer.from(ix.data).toString()) as Swap);
  });
  return { next, logs };
}

/** What a node answers to `simulateTransaction`: nothing changes. */
export function simulate(tx: VersionedTransaction): { err: unknown; logs: string[] } {
  try {
    return { err: null, logs: execute(tx).logs };
  } catch (e) {
    if (e instanceof ProgramError) return { err: { InstructionError: [e.index, { Custom: e.code }] }, logs: e.logs };
    return { err: { InstructionError: [0, 'InvalidAccountData'] }, logs: [`Program log: ${(e as Error).message}`] };
  }
}

/** Checks the signatures, applies the transaction and returns its signature. */
export function send(tx: VersionedTransaction): string {
  const message = tx.message.serialize();
  for (let i = 0; i < tx.message.header.numRequiredSignatures; i++) {
    const x = Buffer.from(tx.message.staticAccountKeys[i]!.toBytes()).toString('base64url');
    const key = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
    if (!verify(null, message, key, tx.signatures[i]!)) throw new Error('Transaction signature verification failure');
  }
  const signature = base58(tx.signatures[0]!);
  // A repeated send of the same transaction is not a second one.
  if (receipts.some((r) => r.signature === signature)) return signature;
  const { next, logs } = execute(tx);
  receipts.push({ signature, slot: receipts.length + 2, blockTime: seconds(), tx, before: state.tokens, after: next.tokens, logs });
  state = next;
  return signature;
}
