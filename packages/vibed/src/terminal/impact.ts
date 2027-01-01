import { MICRO_USDC, USDC_MINT } from '@lastout/core';
import { z } from 'zod';
import { VibedError } from '../cards';
import type { TerminalClient } from './client';

const JUPITER_URL = 'https://lite-api.jup.ag/swap/v1/quote';
const TIMEOUT_MS = 10_000;
/** The small sale that stands for the price nobody has moved yet. */
const SMALL_PART_USDC = 5n * MICRO_USDC;
/** The price falls to nothing: what is reported for a volume that the market will not take at once. */
const UNSELLABLE_BPS = 10_000n;

/** `wallet` is the one the Terminal API quotes for, `amount` is in base units of the token. */
export interface Sale {
  wallet: string;
  mint: string;
  amount: bigint;
}

/** USDC, in micro-USDC, that a sale of this many base units would bring. */
type Price = (amount: bigint) => Promise<bigint>;

function positive(value: unknown): bigint {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || BigInt(value) === 0n) throw new VibedError(0, 'BAD_ANSWER');
  return BigInt(value);
}

const jupiterAnswer = z.object({ outAmount: z.string() });
// The two ways Jupiter says that it has no buyers for an amount. Its other refusals say nothing about the market.
const noBuyers = z.object({ errorCode: z.enum(['ROUTE_PLAN_DOES_NOT_CONSUME_ALL_THE_AMOUNT', 'NO_ROUTES_FOUND']) });

async function jupiterPrice(mint: string, amount: bigint): Promise<bigint> {
  const url = `${JUPITER_URL}?${new URLSearchParams({ inputMint: mint, outputMint: USDC_MINT, amount: String(amount) })}`;
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new VibedError(0, 'NO_ANSWER');
  }
  if (!res.ok) {
    const known = res.status === 400 ? noBuyers.safeParse(await res.json().catch(() => null)).data : undefined;
    throw new VibedError(res.status, known?.errorCode ?? 'REFUSED');
  }
  return positive(jupiterAnswer.safeParse(await res.json().catch(() => null)).data?.outAmount);
}

/** Both prices are asked from the same source, so its fee and its distance from the chart cancel out. */
async function measure(price: Price, amount: bigint, whole: bigint): Promise<bigint> {
  const fitting = amount * SMALL_PART_USDC / whole;
  // A volume worth less than the small part is its own small part: it moves nothing.
  if (fitting >= amount) return 0n;
  const small = fitting > 0n ? fitting : 1n;
  // 1 − (price of the whole / price of the small part), rounded up so that anything above a limit stays above it.
  const unmoved = await price(small) * amount;
  const lost = unmoved - whole * small;
  return lost > 0n ? (lost * 10_000n + unmoved - 1n) / unmoved : 0n;
}

/**
 * How far the price falls, in basis points, if the whole amount is sold at once. The Terminal API is asked first; if it
 * cannot price both sales, both are asked from Jupiter. A whole amount that Jupiter finds no buyers for counts as the
 * price falling to nothing. Throws `VibedError` when the impact cannot be measured.
 */
export async function sellImpactBps(terminal: TerminalClient, { wallet, mint, amount }: Sale): Promise<bigint> {
  if (amount <= 0n) return 0n;
  try {
    const price: Price = async (part) => {
      const quote = await terminal.quote({ side: 'sell', wallet, mint, amount: String(part) });
      return positive(quote.amountOut);
    };
    return await measure(price, amount, await price(amount));
  } catch (error) {
    if (!(error instanceof VibedError)) throw error;
    console.warn('price impact: asking Jupiter, the Terminal API gave', error.status, error.code);
  }
  const price: Price = (part) => jupiterPrice(mint, part);
  let whole: bigint;
  try {
    whole = await price(amount);
  } catch (error) {
    if (error instanceof VibedError && noBuyers.shape.errorCode.safeParse(error.code).success) return UNSELLABLE_BPS;
    throw error;
  }
  return measure(price, amount, whole);
}
