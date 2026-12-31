import { type BuildOutput, type quoteInput, type SubmitOutput, type TradeQuote } from '@lastout/core';
import { VersionedTransaction } from '@solana/web3.js';
import type { z } from 'zod';
import { api } from '../shared/api';

export type Order = z.infer<typeof quoteInput>;
export type Sign = (tx: VersionedTransaction) => Promise<VersionedTransaction>;

/** How often the sale of a leaving passenger is built again: a transaction lives only about a minute. */
const EXIT_REFRESH_MS = 30_000;
const EXIT_MAX_AGE_MS = 45_000;

export const quoteTrade = (order: Order) => api<TradeQuote>('/api/trade/quote', 'POST', order);
export const buildTrade = (order: Order, pda: string) =>
  api<BuildOutput>('/api/trade/build', 'POST', { ...order, pda, role: 'passenger' });

export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Signs the transaction as it is and sends it; the server is told the signature so the screen does not wait. */
export async function sendTrade(built: BuildOutput, order: Order, sign: Sign): Promise<string> {
  const signed = await sign(VersionedTransaction.deserialize(fromBase64(built.transaction)));
  const { signature } = await api<SubmitOutput>('/api/trade/submit', 'POST', {
    wallet: order.wallet,
    mint: order.mint,
    fingerprint: built.fingerprint,
    signedTransaction: toBase64(signed.serialize()),
  });
  // The listener finds the trade anyway, so a failure here is not a failure of the trade.
  void api('/api/voyages/sync', 'POST', { signature }).catch(() => {});
  return signature;
}

/** A sale built ahead of time, for `amount` base units. */
export interface Ready {
  amount: string;
  built: BuildOutput;
  at: number;
}

/** Builds the sale of the whole balance at once and again every 30 seconds, so the exit button does not wait. */
export function keepExitReady(amount: string, build: () => Promise<BuildOutput>, ready: (sale?: Ready) => void): () => void {
  let live = true;
  const run = () => build().then(
    (built) => { if (live) ready({ amount, built, at: Date.now() }); },
    () => {}, // the last one stays until it is too old; a press then builds a new one
  );
  void run();
  const timer = setInterval(run, EXIT_REFRESH_MS);
  return () => {
    live = false;
    clearInterval(timer);
    ready(undefined);
  };
}

/** Keeps the exit ready once the horn has sounded, for a wallet that holds the token. */
export function prepareExit(
  { leaving, wallet, held, mint, pda }: { leaving: boolean; wallet?: string; held?: string; mint: string; pda: string },
  ready: (sale?: Ready) => void,
): (() => void) | undefined {
  if (!leaving || !wallet || !held || held === '0') return;
  return keepExitReady(held, () => buildTrade({ side: 'sell', wallet, mint, amount: held }, pda), ready);
}

/** The sale of everything the wallet holds: the prepared one if it still fits, otherwise a new one. */
export async function exitSale(
  ready: Ready | undefined, known: string | undefined, read: () => Promise<string>, build: (amount: string) => Promise<BuildOutput>,
): Promise<{ amount: string; built: BuildOutput }> {
  const usable = ready && Date.now() - ready.at < EXIT_MAX_AGE_MS ? ready : undefined;
  if (usable && usable.amount === known) return usable;
  const amount = await read().catch((e: Error) => {
    if (usable) return usable.amount;
    throw e;
  });
  if (amount === '0') throw new Error('You hold none of this token.');
  return usable?.amount === amount ? usable : { amount, built: await build(amount) };
}

/** `1.5` with six decimals is `1500000`; null for anything that is not an amount with at most that many decimals. */
export function toUnits(text: string, decimals: number): bigint | null {
  const match = /^(\d{1,12})(?:\.(\d*))?$/.exec(text.trim());
  const fraction = match?.[2] ?? '';
  if (!match || fraction.length > decimals) return null;
  return BigInt(match[1]! + fraction.padEnd(decimals, '0'));
}

export const toMicroUsdc = (text: string): bigint | null => toUnits(text, 6);
