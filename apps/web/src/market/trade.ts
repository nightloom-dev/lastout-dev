import { ApiError, buildInput, MAX_IMPACT_BPS, MICRO_USDC, MIN_BOARDING, quoteInput, STAKE, submitInput, voyagePhase, type BuildOutput, type TradeQuote } from '@lastout/core';
import { tradeIntents, trades, voyages } from '@lastout/core/db';
import { voyageVolume } from '@lastout/core/volume';
import { VibedError } from '@lastout/vibed/cards';
import { createTerminalClient, sellImpactBps, type TerminalClient } from '@lastout/vibed/terminal';
import { and, eq } from 'drizzle-orm';
import type { z } from 'zod';
import { getDb } from '../shared/db';
import { readBody, route } from '../shared/http';
import { limit } from '../shared/rate-limit';
import { fromVibed } from './proxy';

/** Calls a minute from one address, over the three trade routes together. */
const TRADES_PER_MINUTE = 60;

type Order = z.infer<typeof buildInput>;

const boardingClosed = () => new ApiError(409, 'BOARDING_CLOSED', 'Boarding is closed for this voyage.');
const dollars = (micro: bigint) => `$${micro / MICRO_USDC}`;

/**
 * Decides who is trading and whether a purchase may be built. A sale is never refused: a passenger can always leave.
 * After the horn nobody buys, the captain included: the program takes no more stake. A voyage that is not in the database yet is the one its captain is about to open.
 */
async function roleOf(order: Order): Promise<Order['role']> {
  const [voyage] = await getDb().select().from(voyages).where(eq(voyages.pda, order.pda));
  const role = voyage ? (voyage.captain === order.wallet ? 'captain' : 'passenger') : order.role;
  if (order.side === 'sell') return role;
  if (voyage && order.role === 'captain' && role !== 'captain') {
    throw new ApiError(403, 'NOT_CAPTAIN', 'Only the captain can buy for this voyage.');
  }
  if (voyage && voyage.mint !== order.mint) throw new ApiError(400, 'BAD_REQUEST', 'mint: not the token of this voyage');

  if (voyage && voyagePhase(voyage, new Date()) !== 'active') throw boardingClosed();
  const usdc = BigInt(order.usdc);
  if (role === 'captain') {
    if (usdc < STAKE.min || usdc > STAKE.max) {
      throw new ApiError(400, 'STAKE_LIMIT', `The stake is from ${dollars(STAKE.min)} to ${dollars(STAKE.max)}.`);
    }
    return role;
  }
  // Closing the boarding stops passengers only: the captain may still add to the stake.
  if (!voyage?.boardingOpen) throw boardingClosed();
  if (usdc < MIN_BOARDING) throw new ApiError(400, 'BELOW_MINIMUM', `Boarding starts at ${dollars(MIN_BOARDING)}.`);
  return role;
}

/**
 * The answer to `/build` may repeat only the expected output of its quote. The missing numbers come from `/quote`, and the
 * minimum is lowered if the transaction expects less than that quote did: a captain locks this minimum, so a purchase
 * without it fails. A sale must not depend on a second call: without a usable quote its unknown numbers are zero.
 */
async function quoteOf(terminal: TerminalClient, order: Order, built: Partial<TradeQuote> & { amountOut: string }) {
  const { amountIn, minAmountOut, feeOut, partnerFee } = built;
  if (amountIn && minAmountOut && feeOut && partnerFee) return { ...built, amountIn, minAmountOut, feeOut, partnerFee };
  try {
    const quoted = await terminal.quote(order);
    const [min, expected, actual] = [quoted.minAmountOut, quoted.amountOut, built.amountOut].map((n) => BigInt(n));
    if (expected! <= 0n) throw new VibedError(0, 'BAD_ANSWER');
    const scaled = min! * actual! / expected!;
    return { ...quoted, ...built, minAmountOut: minAmountOut ?? String(scaled < min! ? scaled : min!) };
  } catch (error) {
    if (order.side === 'buy') throw error;
    console.error('sale built without a quote', error instanceof VibedError ? error.code : error);
    return { amountIn: order.amount, minAmountOut: '0', feeOut: '0', partnerFee: '0', ...built };
  }
}

/**
 * Refuses a passenger whose purchase would make the exit of the whole ship move the price too far. When the impact cannot
 * be measured, the last `boardingOpen` of the voyage has already decided: a failure of a price source blocks nobody.
 */
async function keepRoom(terminal: TerminalClient, order: Order, bought: string) {
  const volume = await voyageVolume(getDb(), order.pda);
  let impact: bigint;
  try {
    impact = await sellImpactBps(terminal, { wallet: order.wallet, mint: order.mint, amount: volume + BigInt(bought) });
  } catch (error) {
    console.error('price impact not measured', error instanceof VibedError ? `${error.status} ${error.code}` : error);
    return;
  }
  if (impact > BigInt(MAX_IMPACT_BPS)) throw boardingClosed();
}

/** The handlers of `/api/trade`. */
export function createTrade(terminal: TerminalClient = createTerminalClient()) {
  const answer = (handle: (req: Request) => Promise<unknown>, failed = fromVibed) =>
    route(async (req) => {
      limit(req, 'trade', TRADES_PER_MINUTE);
      try {
        return Response.json(await handle(req));
      } catch (error) {
        if (!(error instanceof VibedError)) throw error;
        const answered = failed(error);
        if (answered.status >= 500) console.error(req.method, new URL(req.url).pathname, error.status, error.code);
        throw answered;
      }
    });

  return {
    quote: answer(async (req) => terminal.quote(await readBody(req, quoteInput))),

    build: answer(async (req): Promise<BuildOutput> => {
      const order = await readBody(req, buildInput);
      const role = await roleOf(order);
      const { transaction, fingerprint, quote } = await terminal.build(order);
      if (order.side === 'buy' && role === 'passenger') await keepRoom(terminal, order, quote.amountOut);
      const full = await quoteOf(terminal, order, quote);
      const { pda, wallet, side } = order;
      await getDb().insert(tradeIntents).values({ fingerprint, pda, wallet, side, role }).onConflictDoNothing();
      return { transaction, fingerprint, quote: full };
    }),

    submit: answer(
      async (req) => {
        const input = await readBody(req, submitInput);
        const db = getDb();
        const [intent] = await db.select().from(tradeIntents)
          .where(and(eq(tradeIntents.fingerprint, input.fingerprint), eq(tradeIntents.wallet, input.wallet)));
        if (!intent) throw new ApiError(404, 'UNKNOWN_TRADE', 'This trade was not built here. Build it again.');
        const { signature } = await terminal.submit(input);
        const { pda, wallet, role, side } = intent;
        // Amounts stay empty: they are read from the chain later. A repeat returns the same signature and adds nothing.
        await db.insert(trades).values({ signature, pda, wallet, role, side }).onConflictDoNothing();
        return { signature };
      },
      // Without an answer the transaction may still land, so the text must not invite a second purchase.
      (error) => error.status === 0 || error.status >= 500
        ? new ApiError(502, 'TRADE_UNCONFIRMED', 'The trade may have been sent. Check your wallet before trying again.')
        : fromVibed(error),
    ),
  };
}

export const trade = createTrade();
