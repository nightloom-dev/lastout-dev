import { USDC_MINT } from '@lastout/core';
import type { TokenBalance, VersionedTransactionResponse } from '@solana/web3.js';

export interface Swap { mint: string; side: 'buy' | 'sell'; amount: bigint; at: number }
export interface Candle { t: number; c: number }
export interface ScanResult {
  /** How many of the latest transactions were read, and how many trades were found in them. */
  transactions: number;
  trades: number;
  /** Purchases that were sold in full. */
  closed: number;
  medianHoldSecs: number | null;
  closedWithin5MinPercent: number | null;
  /** Exits with a price at the exit and 120 seconds later; the others have no candles. */
  compared: number;
  withoutCandles: number;
  fellAfterExit: number;
  medianChangePercent: number | null;
}

const MONEY = [USDC_MINT, 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'So11111111111111111111111111111111111111112'];
/** More than the rent of a new token account: smaller changes of SOL are costs, not a payment. */
const SOL_PAYMENT = 3_000_000;
const FAST_SECS = 5 * 60;
const LATER_SECS = 120;

/** The trades of a wallet in one transaction, from its balances. A transfer has nothing coming back, so it is not a trade. */
export function readSwaps(tx: VersionedTransactionResponse, wallet: string): Swap[] {
  const { meta, transaction: { message } } = tx;
  if (!meta || meta.err || !tx.blockTime) return [];
  const change = new Map<string, bigint>();
  const add = (balances: TokenBalance[] | null | undefined, sign: bigint) => {
    for (const b of balances ?? []) {
      if (b.owner === wallet) change.set(b.mint, (change.get(b.mint) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount));
    }
  };
  add(meta.postTokenBalances, 1n);
  add(meta.preTokenBalances, -1n);

  const index = message.staticAccountKeys.findIndex((k) => k.toBase58() === wallet);
  const sol = index < 0 ? 0 : meta.postBalances[index]! - meta.preBalances[index]! + (index === 0 ? meta.fee : 0);
  const moved = [...change].filter(([, amount]) => amount !== 0n);
  const tokens = moved.filter(([mint]) => !MONEY.includes(mint));
  if (tokens.length > 2) return []; // a pool deposit or something else
  const wentOut = sol < -SOL_PAYMENT || moved.some(([, n]) => n < 0n);
  const cameIn = sol > SOL_PAYMENT || moved.some(([, n]) => n > 0n);
  if (!wentOut || !cameIn) return [];
  return tokens.map(([mint, n]) => ({ mint, side: n > 0n ? 'buy' : 'sell', amount: n > 0n ? n : -n, at: tx.blockTime! }));
}

/** The first bought is the first sold. A purchase counts as closed when less than 1% of it is left. */
export function matchTrades(swaps: Swap[]) {
  const holds: number[] = [];
  const exits: { mint: string; at: number }[] = [];
  const open = new Map<string, { amount: bigint; left: bigint; at: number }[]>();
  for (const swap of [...swaps].sort((a, b) => a.at - b.at)) {
    const lots = open.get(swap.mint) ?? [];
    open.set(swap.mint, lots);
    if (swap.side === 'buy') {
      lots.push({ amount: swap.amount, left: swap.amount, at: swap.at });
      continue;
    }
    exits.push({ mint: swap.mint, at: swap.at });
    let rest = swap.amount;
    while (lots[0] && rest > 0n) {
      const lot = lots[0];
      const sold = rest < lot.left ? rest : lot.left;
      lot.left -= sold;
      rest -= sold;
      if (lot.left * 100n >= lot.amount) break;
      holds.push(swap.at - lot.at);
      lots.shift();
    }
  }
  return { holds, exits };
}

/** The price in the minute of the exit against the price 120 seconds later, in percent. Null without both candles. */
export function changeAfter(at: number, candles: Candle[]): number | null {
  const price = (time: number) => candles.find((c) => c.t <= time && time < c.t + 60)?.c;
  const [exit, later] = [price(at), price(at + LATER_SECS)];
  return exit && later ? (later / exit - 1) * 100 : null;
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return !sorted.length ? null : sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

export async function analyze(
  txs: VersionedTransactionResponse[], wallet: string, candlesOf: (mint: string) => Promise<Candle[]>,
): Promise<ScanResult> {
  const swaps = txs.flatMap((tx) => readSwaps(tx, wallet));
  const { holds, exits } = matchTrades(swaps);
  const candles = new Map<string, Candle[]>();
  // One after another: the price API limits requests, and a token without candles is only counted.
  for (const mint of new Set(exits.map((e) => e.mint))) candles.set(mint, await candlesOf(mint).catch(() => []));
  const changes = exits.map((e) => changeAfter(e.at, candles.get(e.mint)!)).filter((c) => c !== null);
  const change = median(changes);
  return {
    transactions: txs.length,
    trades: swaps.length,
    closed: holds.length,
    medianHoldSecs: median(holds),
    closedWithin5MinPercent: holds.length ? Math.round(holds.filter((h) => h <= FAST_SECS).length / holds.length * 100) : null,
    compared: changes.length,
    withoutCandles: exits.length - changes.length,
    fellAfterExit: changes.filter((c) => c < 0).length,
    medianChangePercent: change === null ? null : Math.round(change * 10) / 10,
  };
}
