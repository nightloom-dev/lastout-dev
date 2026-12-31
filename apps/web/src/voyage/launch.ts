import { STAKE, STOCK_MINTS, USDC_MINT, type BuildOutput } from '@lastout/core';
import { openVoyage, tokenAddress, voyageAddress, type VoyageRef } from '@lastout/core/program';
import { PublicKey, TransactionMessage, VersionedTransaction, type TransactionInstruction } from '@solana/web3.js';
import { api } from '../shared/api';
import { usd } from '../shared/format';
import './buffer-int64';

const TOKEN_PROGRAM = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
/** Network fees and the rent of the accounts: the captain's token account, the voyage and its vault. */
export const LAUNCH_LAMPORTS = 10_000_000n;
/** After the purchase only the voyage and the vault are left to pay for. */
const LOCK_LAMPORTS = 5_000_000n;
const CONFIRM_TRIES = 30;
const CONFIRM_EVERY_MS = 2_000;

export interface Terms { mint: string; usdc: bigint; headstartSecs: number; maxDurationSecs: number }
export interface Captain {
  programId: PublicKey;
  wallet: PublicKey;
  sign: (transactions: VersionedTransaction[]) => Promise<VersionedTransaction[]>;
}
/** A purchase that was sent without a confirmed lock. Kept in the browser, so a closed tab does not lead to a second purchase. */
export interface Pending {
  mint: string;
  tokenProgram: string;
  decimals: number;
  voyageId: string;
  amount: string;
  headstartSecs: number;
  maxDurationSecs: number;
}

/** The wallet does not hold what was to be locked: most likely the purchase never happened. */
export class NotBought extends Error {}

const storageKey = (wallet: PublicKey) => `lastout.launch.${wallet.toBase58()}`;
export const loadPending = (wallet: PublicKey): Pending | null => JSON.parse(localStorage.getItem(storageKey(wallet)) ?? 'null') as Pending | null;
export const dropPending = (wallet: PublicKey) => localStorage.removeItem(storageKey(wallet));

/** `12.5` USDC is `12500000n`; null for anything that is not a plain amount. */
export function parseUsdc(text: string): bigint | null {
  const match = /^(\d{1,9})(?:\.(\d{0,6}))?$/.exec(text.trim());
  return match ? BigInt(match[1]!) * 1_000_000n + BigInt((match[2] ?? '').padEnd(6, '0')) : null;
}

/** Base units of a token as a number to read, without floating point. */
export function tokens(amount: string, decimals: number): string {
  const digits = amount.padStart(decimals + 1, '0');
  const whole = BigInt(digits.slice(0, digits.length - decimals)).toLocaleString('en-US');
  const part = digits.slice(digits.length - decimals).replace(/0+$/, '');
  return part ? `${whole}.${part}` : whole;
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const answer = await api<{ result?: T; error?: { message: string } }>('/api/rpc', 'POST', { jsonrpc: '2.0', id: 1, method, params });
  if (answer.error || answer.result === undefined) throw new Error(answer.error?.message ?? 'The Solana node did not answer. Try again.');
  return answer.result;
}

interface Account { lamports: number; owner: string; data: Uint8Array }

async function accounts(...keys: PublicKey[]): Promise<(Account | null)[]> {
  const { value } = await rpc<{ value: ({ lamports: number; owner: string; data: [string, string] } | null)[] }>(
    'getMultipleAccounts', [keys.map((k) => k.toBase58()), { encoding: 'base64', commitment: 'confirmed' }],
  );
  return value.map((a) => a && { ...a, data: fromBase64(a.data[0]) });
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
/** The amount of a token account. */
const held = (account: Account | null | undefined) => (account ? new DataView(account.data.buffer).getBigUint64(64, true) : 0n);

/** Extensions of Token-2022 that only describe a token: metadata and groups. */
const HARMLESS_EXTENSIONS = [18, 19, 20, 21, 22, 23];

/**
 * The same rule the program applies to a mint. It is checked here too, because a token the program refuses would
 * already be bought by the time the lock fails.
 */
function isLockable(mint: string, data: Uint8Array): boolean {
  if (Object.values<string>(STOCK_MINTS).includes(mint)) return true;
  const view = new DataView(data.buffer);
  // The two optional authorities of a mint: to issue more and to freeze accounts.
  if (view.getUint32(0, true) || view.getUint32(46, true)) return false;
  // Extensions follow the padding and the account type as type, length, value.
  for (let at = 166; at + 4 <= data.length; at += 4 + view.getUint16(at + 2, true)) {
    const type = view.getUint16(at, true);
    if (type && !HARMLESS_EXTENSIONS.includes(type)) return false;
  }
  return true;
}

function requireSol(wallet: Account | null | undefined, lamports: bigint) {
  if (BigInt(wallet?.lamports ?? 0) < lamports) {
    throw new Error(`Not enough SOL for fees and account rent: keep at least ${Number(lamports) / 1e9} SOL.`);
  }
}

async function compile(payer: PublicKey, instruction: TransactionInstruction): Promise<VersionedTransaction> {
  const { value } = await rpc<{ value: { blockhash: string } }>('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: value.blockhash, instructions: [instruction] });
  return new VersionedTransaction(message.compileToV0Message());
}

const voyageRef = ({ programId, wallet }: Captain, p: Pending): VoyageRef => ({
  programId,
  captain: wallet,
  mint: new PublicKey(p.mint),
  tokenProgram: new PublicKey(p.tokenProgram),
  voyageId: BigInt(p.voyageId),
});
const pdaOf = (v: VoyageRef) => voyageAddress(v.programId, v.captain, v.mint, v.voyageId);
const lockInstruction = (v: VoyageRef, p: Pending) =>
  openVoyage(v, { amount: BigInt(p.amount), headstartSecs: p.headstartSecs, maxDurationSecs: p.maxDurationSecs });

async function sign(captain: Captain, transactions: VersionedTransaction[]) {
  try {
    return await captain.sign(transactions);
  } catch (e) {
    throw new Error(`The wallet did not sign, nothing was sent. ${(e as Error).message}`.trim(), { cause: e });
  }
}

/** Sends the signed lock, waits for the network and tells our server. Returns the address of the voyage. */
async function sendLock(captain: Captain, pending: Pending, lock: VersionedTransaction): Promise<string> {
  const signature = await rpc<string>('sendTransaction', [
    // The purchase is only confirmed by now: a check against the finalized state would not see the tokens yet.
    toBase64(lock.serialize()), { encoding: 'base64', preflightCommitment: 'confirmed' },
  ]);
  for (let attempt = 0; attempt < CONFIRM_TRIES; attempt++) {
    const { value } = await rpc<{ value: ({ err: unknown; confirmationStatus: string } | null)[] }>('getSignatureStatuses', [[signature]]);
    const status = value[0];
    if (status?.err) throw new Error('The network rejected the lock.');
    if (status && status.confirmationStatus !== 'processed') {
      dropPending(captain.wallet);
      // Only a shortcut: the listener finds the transaction on the chain by itself.
      await api('/api/voyages/sync', 'POST', { signature }).catch(() => {});
      return pdaOf(voyageRef(captain, pending)).toBase58();
    }
    await new Promise((resolve) => setTimeout(resolve, CONFIRM_EVERY_MS));
  }
  throw new Error('The network has not confirmed the lock yet. Try again.');
}

/** Buys the token and locks it: one prompt of the wallet for both transactions. */
export async function launch(captain: Captain, terms: Terms, onSign: (atLeast: string) => void): Promise<string> {
  const { wallet, programId } = captain;
  if (loadPending(wallet)) throw new Error('A purchase is waiting to be locked. Reload the page.');
  if (terms.usdc < STAKE.min || terms.usdc > STAKE.max) throw new Error(`The stake is from ${usd(STAKE.min)} to ${usd(STAKE.max)}.`);
  const mint = new PublicKey(terms.mint);
  const [owner, usdcAccount, mintAccount] = await accounts(wallet, tokenAddress(wallet, new PublicKey(USDC_MINT), TOKEN_PROGRAM), mint);
  if (held(usdcAccount) < terms.usdc) throw new Error(`Not enough USDC: the wallet holds ${usd(held(usdcAccount))}.`);
  requireSol(owner, LAUNCH_LAMPORTS);
  if (!mintAccount || !isLockable(terms.mint, mintAccount.data)) {
    throw new Error('This token cannot be locked: its issuer keeps powers over it that the program does not accept.');
  }

  const voyageId = BigInt(Date.now());
  const pda = voyageAddress(programId, wallet, mint, voyageId).toBase58();
  const built = await api<BuildOutput>('/api/trade/build', 'POST', {
    side: 'buy', wallet: wallet.toBase58(), mint: terms.mint, usdc: String(terms.usdc), pda, role: 'captain',
  });
  if (!built.quote.minAmountOut) throw new Error('The market did not say how much you will get at least. Try again.');
  const pending: Pending = {
    mint: terms.mint,
    tokenProgram: mintAccount.owner,
    decimals: mintAccount.data[44]!,
    voyageId: String(voyageId),
    // The exact result of the purchase is not known yet; the rest stays in the wallet unlocked.
    amount: built.quote.minAmountOut,
    headstartSecs: terms.headstartSecs,
    maxDurationSecs: terms.maxDurationSecs,
  };
  const purchase = VersionedTransaction.deserialize(fromBase64(built.transaction));
  const lock = await compile(wallet, lockInstruction(voyageRef(captain, pending), pending));
  onSign(tokens(pending.amount, pending.decimals));
  const [signedPurchase, signedLock] = await sign(captain, [purchase, lock]);

  // Saved before the purchase leaves: if the answer is lost, the tokens may be bought all the same.
  localStorage.setItem(storageKey(wallet), JSON.stringify(pending));
  await api('/api/trade/submit', 'POST', {
    wallet: wallet.toBase58(), mint: terms.mint, fingerprint: built.fingerprint, signedTransaction: toBase64(signedPurchase!.serialize()),
  });
  return sendLock(captain, pending, signedLock!);
}

/** Locks what an interrupted launch has bought, with a signature of its own. It never buys. */
export async function lockPosition(captain: Captain, pending: Pending): Promise<string> {
  const v = voyageRef(captain, pending);
  const pda = pdaOf(v);
  const [voyage, token, owner] = await accounts(pda, tokenAddress(v.captain, v.mint, v.tokenProgram), v.captain);
  if (voyage) {
    // The lock had landed, only its confirmation was lost.
    dropPending(captain.wallet);
    return pda.toBase58();
  }
  if (held(token) < BigInt(pending.amount)) {
    throw new NotBought('The tokens are not in your wallet. If the purchase is still on its way, try again in a minute.');
  }
  requireSol(owner, LOCK_LAMPORTS);
  const [lock] = await sign(captain, [await compile(captain.wallet, lockInstruction(v, pending))]);
  return sendLock(captain, pending, lock!);
}
