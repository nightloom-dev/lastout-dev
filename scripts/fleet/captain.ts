// What both fleet scripts do as a captain: buy through the site, then sign our own program instructions.
import { DURATION_SECS, MICRO_USDC, STAKE, USDC_MINT, type BuildOutput, type SubmitOutput, type TradeQuote, type VoyageListOutput } from '@lastout/core';
import { openVoyage, soundHorn, tokenAddress, voyageAddress, withdraw, type VoyageRef } from '@lastout/core/program';
import {
  Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction,
} from '@solana/web3.js';
import { readFileSync } from 'node:fs';

/** `/submit` answers only after the transaction is confirmed. */
const SITE_TIMEOUT_MS = 90_000;

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');

/** The methods of the node the scripts use; `Connection` has them all. */
export type Node = Pick<Connection, 'getAccountInfo' | 'getLatestBlockhash' | 'simulateTransaction' | 'sendRawTransaction' | 'confirmTransaction'>;

export interface Setup {
  node: Node;
  key: Keypair;
  programId: PublicKey;
  /** The address of our site, without a trailing slash. */
  site: string;
  log: (line: string) => void;
}

/** A key file of the Solana CLI. The errors never quote the file. */
export function readKey(path: string): Keypair {
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, 'utf8')) as number[]));
  } catch {
    throw new Error(`cannot read a Solana key from ${path}`);
  }
}

/** Whole dollars of a command line as micro-USDC, inside the stake limit. */
export function stake(dollars: string): bigint {
  const micro = /^\d+$/.test(dollars) ? BigInt(dollars) * MICRO_USDC : 0n;
  if (micro < STAKE.min || micro > STAKE.max) {
    throw new Error(`the stake is a whole number of dollars from ${STAKE.min / MICRO_USDC} to ${STAKE.max / MICRO_USDC}`);
  }
  return micro;
}

/** The settings both scripts take from the environment. */
export function setupFromEnv(keyPath: string | undefined, env = process.env): Setup {
  const { RPC_URL, NEXT_PUBLIC_PROGRAM_ID, NEXT_PUBLIC_SITE_URL } = env;
  if (!keyPath) throw new Error('name the key file: --key <path>');
  if (!RPC_URL || !NEXT_PUBLIC_PROGRAM_ID || !NEXT_PUBLIC_SITE_URL) {
    throw new Error('set RPC_URL, NEXT_PUBLIC_PROGRAM_ID and NEXT_PUBLIC_SITE_URL');
  }
  return {
    node: new Connection(RPC_URL, 'confirmed'),
    key: readKey(keyPath),
    programId: new PublicKey(NEXT_PUBLIC_PROGRAM_ID),
    site: NEXT_PUBLIC_SITE_URL.replace(/\/+$/, ''),
    log: console.log,
  };
}

export function createCaptain({ node, key, programId, site, log }: Setup) {
  const wallet = key.publicKey.toBase58();

  async function call<T>(path: string, body?: object): Promise<T> {
    const res = await fetch(site + path, {
      ...(body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(SITE_TIMEOUT_MS),
    });
    const answer = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (!res.ok || !answer) throw new Error(`${path}: ${res.status} ${answer?.error?.code ?? ''} ${answer?.error?.message ?? ''}`.trim());
    return answer as T;
  }

  /** The listener finds every transaction anyway, so a failure here is not a failure of the step. */
  const sync = (signature: string) => call('/api/voyages/sync', { signature }).catch(() => log('the site will see the transaction a bit later'));

  async function signed(instruction: TransactionInstruction) {
    const latest = await node.getLatestBlockhash('confirmed');
    const message = new TransactionMessage({ payerKey: key.publicKey, recentBlockhash: latest.blockhash, instructions: [instruction] });
    const tx = new VersionedTransaction(message.compileToV0Message());
    tx.sign([key]);
    return { tx, latest };
  }

  /** The error the program would answer with now, or null. Costs nothing and changes nothing. */
  async function refusal(instruction: TransactionInstruction) {
    const { tx } = await signed(instruction);
    return (await node.simulateTransaction(tx, { commitment: 'confirmed' })).value.err;
  }

  async function send(instruction: TransactionInstruction) {
    const { tx, latest } = await signed(instruction);
    const signature = await node.sendRawTransaction(tx.serialize(), { preflightCommitment: 'confirmed' });
    const { value } = await node.confirmTransaction({ signature, ...latest }, 'confirmed');
    if (value.err) throw new Error(`transaction ${signature} failed: ${JSON.stringify(value.err)}`);
    await sync(signature);
    return signature;
  }

  /**
   * The site builds the purchase, so it is not signed blind: a simulation shows how much USDC would leave the wallet.
   */
  async function checkSpend(purchase: VersionedTransaction, usdc: bigint) {
    const usdcAccount = tokenAddress(key.publicKey, new PublicKey(USDC_MINT), TOKEN_PROGRAM);
    const balance = (data?: Buffer) => data?.readBigUInt64LE(64) ?? 0n;
    const before = balance((await node.getAccountInfo(usdcAccount, 'confirmed'))?.data);
    const { value } = await node.simulateTransaction(purchase, {
      commitment: 'confirmed', replaceRecentBlockhash: true, accounts: { encoding: 'base64', addresses: [usdcAccount.toBase58()] },
    });
    if (value.err) throw new Error(`the purchase fails in a simulation, not signed: ${JSON.stringify(value.err)}`);
    const after = value.accounts?.[0];
    if (after === undefined) throw new Error('the node did not show the USDC account after the purchase, not signed');
    const spent = before - balance(after ? Buffer.from(after.data[0]!, 'base64') : undefined);
    if (spent > usdc) throw new Error(`the purchase takes ${spent} micro-USDC, more than the stake of ${usdc}, not signed`);
  }

  /** The voyage with this id, with the token program read from the chain. */
  async function voyageRef(mint: string, voyageId: bigint): Promise<VoyageRef> {
    const token = new PublicKey(mint);
    const account = await node.getAccountInfo(token, 'confirmed');
    if (!account) throw new Error(`there is no token ${mint}`);
    return { programId, captain: key.publicKey, mint: token, tokenProgram: account.owner, voyageId };
  }

  /** Base units the wallet holds outside of any lock. */
  async function held({ mint, tokenProgram }: VoyageRef) {
    const account = await node.getAccountInfo(tokenAddress(key.publicKey, mint, tokenProgram), 'confirmed');
    return account ? account.data.readBigUInt64LE(64) : 0n;
  }

  /**
   * Opens a voyage worth `usdc`. Tokens already in the wallet are locked instead of buying again: they are left there by
   * a withdrawn voyage or by a purchase whose lock failed. Less than half of the stake counts as dust.
   */
  async function open(mint: string, usdc: bigint, terms: { headstartSecs: number; maxDurationSecs?: number }) {
    const v = await voyageRef(mint, BigInt(Date.now()));
    const pda = voyageAddress(programId, v.captain, v.mint, v.voyageId).toBase58();
    const order = { side: 'buy', wallet, mint, usdc: String(usdc) };
    const wanted = BigInt((await call<TradeQuote>('/api/trade/quote', order)).minAmountOut);
    const balance = await held(v);
    let amount = balance < wanted ? balance : wanted;
    if (amount * 2n < wanted) {
      const built = await call<BuildOutput>('/api/trade/build', { ...order, pda, role: 'captain' });
      const purchase = VersionedTransaction.deserialize(Buffer.from(built.transaction, 'base64'));
      await checkSpend(purchase, usdc);
      purchase.sign([key]);
      const { signature } = await call<SubmitOutput>('/api/trade/submit', {
        wallet, mint, fingerprint: built.fingerprint, signedTransaction: Buffer.from(purchase.serialize()).toString('base64'),
      });
      await sync(signature);
      log(`bought: ${signature}`);
      amount = BigInt(built.quote.minAmountOut);
    }
    const signature = await send(openVoyage(v, { amount, maxDurationSecs: DURATION_SECS.max, ...terms }));
    log(`opened voyage ${pda}: ${signature}`);
    return { v, pda };
  }

  return {
    wallet,
    log,
    voyageUrl: (pda: string) => `${site}/v/${pda}`,
    open,
    voyageRef,
    refusal,
    voyages: () => call<VoyageListOutput>('/api/voyages'),
    horn: (v: VoyageRef) => send(soundHorn(v)),
    withdraw: (v: VoyageRef) => send(withdraw(v)),
    withdrawRefusal: (v: VoyageRef) => refusal(withdraw(v)),
  };
}

export type Captain = ReturnType<typeof createCaptain>;
