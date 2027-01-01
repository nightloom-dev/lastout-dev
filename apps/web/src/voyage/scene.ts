import { unlockTime, type TradeView, type VoyageView } from '@lastout/core';
import type { Scene, SceneSeat } from '../shared/dazzle/stage/scene';
import { clock, minutes } from '../shared/dazzle/words';
import type { Mint } from './chain';
import type { Candle } from './chart';
import { hornedAt, timesOf } from './view';

const FRAME_MS = 300_000;
const USDC_UNITS = 1e6;
/** One window of the ship is lit for every so many dollars of a boarding. */
const USDC_PER_WINDOW = 5;

interface Boarding extends SceneSeat { usdc: number; left: bigint; bought: bigint }
interface Exit { wallet: string; at: number; price: number | null }

/** What was paid for one token as the market counts it; null while the mint has not been read. */
function priceOf(usdc: number, units: bigint, mint: Pick<Mint, 'decimals' | 'multiplier'> | undefined): number | null {
  return mint && units > 0n ? usdc / USDC_UNITS / ((Number(units) / 10 ** mint.decimals) * mint.multiplier) : null;
}

/** Every purchase of a passenger is a seat. Sales empty the seats of that wallet from the oldest one on. */
function boardings(trades: readonly TradeView[]): Boarding[] {
  const seats: Boarding[] = [];
  for (const t of trades) {
    if (t.role !== 'passenger') continue;
    const at = Date.parse(t.at);
    let units = BigInt(t.tokenAmount);
    if (t.side === 'buy') {
      const usdc = Number(t.usdcAmount);
      const places = Math.max(1, Math.round(usdc / USDC_UNITS / USDC_PER_WINDOW));
      seats.push({ wallet: t.wallet, at, places, usdc, left: units, bought: units });
      continue;
    }
    for (const seat of seats) {
      if (seat.wallet !== t.wallet || seat.out || units <= 0n) continue;
      const sold = units < seat.left ? units : seat.left;
      seat.left -= sold;
      units -= sold;
      if (seat.left === 0n) seat.out = { at };
    }
  }
  return seats;
}

/** What the wallets still have aboard: the tokens left, in base units, and the micro-dollars paid for them. Null without a seat. */
export function seatOf(trades: readonly TradeView[], wallets: readonly string[]): { paid: number; units: bigint } | null {
  const mine = boardings(trades).filter((s) => wallets.includes(s.wallet) && s.left > 0n);
  return mine.length ? {
    paid: mine.reduce((all, s) => all + s.usdc * (Number(s.left) / Number(s.bought)), 0),
    units: mine.reduce((all, s) => all + s.left, 0n),
  } : null;
}

interface Facts {
  voyage: VoyageView;
  trades: readonly TradeView[];
  candles: readonly Candle[];
  wallet?: string;
  mint?: Pick<Mint, 'decimals' | 'multiplier'>;
  now: number;
}

/** Our voyage, its trades and the candles of the market, as the stage draws them. */
export function sceneOf({ voyage, trades, candles, wallet, mint, now }: Facts): Scene {
  const seats = boardings(trades);
  const horn = hornedAt(voyage, now);
  const mine = seats.filter((s) => s.wallet === wallet && !s.out);
  const sum = mine.reduce((all, s) => ({ usdc: all.usdc + s.usdc, units: all.units + s.bought }), { usdc: 0, units: 0n });
  const price = priceOf(sum.usdc, sum.units, mint);
  return {
    address: voyage.pda,
    candles: candles.map((c) => ({ t: c.t * 1000, o: c.o, h: c.h, l: c.l, c: c.c })),
    frame: FRAME_MS,
    paid: Number(voyage.entryPrice) || null,
    you: mine[0] && price !== null ? { at: mine[0].at, price } : null,
    openedAt: Date.parse(voyage.createdAt),
    autoHornAt: Date.parse(voyage.autoHornAt),
    seats: seats.map(({ wallet, places, at, out }) => ({ wallet, places, at, ...(out && { out }) })),
    hornAt: horn ? Date.parse(horn) : null,
    headstart: voyage.headstartSecs,
    end: voyage.closedAt
      ? { at: Date.parse(voyage.closedAt), kept: !trades.some((t) => t.role === 'captain' && t.side === 'sell') }
      : null,
  };
}

/** Until when the captain is held. */
export const lockEnd = (voyage: VoyageView): number => unlockTime(timesOf(voyage)).getTime();

/** Who was aboard when the horn sounded, how many still are, and who has left since, the first one first. */
export function crewOf(scene: Scene, trades: readonly TradeView[], mint?: Facts['mint']) {
  const horn = scene.hornAt ?? Infinity;
  const aboard = new Set(scene.seats.filter((s) => s.at <= horn && !(s.out && s.out.at < horn)).map((s) => s.wallet));
  const still = new Set(scene.seats.filter((s) => !s.out).map((s) => s.wallet));
  const exits: Exit[] = [...aboard].filter((wallet) => !still.has(wallet)).map((wallet) => {
    const sales = trades.filter((t) => t.wallet === wallet && t.side === 'sell' && Date.parse(t.at) >= horn);
    const usdc = sales.reduce((n, t) => n + Number(t.usdcAmount), 0);
    const units = sales.reduce((n, t) => n + BigInt(t.tokenAmount), 0n);
    return { wallet, at: Math.max(...sales.map((t) => Date.parse(t.at))), price: priceOf(usdc, units, mint) };
  });
  return { aboard: aboard.size, left: aboard.size - exits.length, exits: exits.sort((a, b) => a.at - b.at) };
}

/** What is said aloud after the horn: how long there is, a few calls on the way, and the end. The alert has said the rest. */
export function hornCall(name: string, headstart: number, left: number): string {
  if (left <= 0) return `Time is up. The ${name} captain can sell now.`;
  const mark = [10, 30, 60].find((s) => left <= s * 1000 && s * 2 <= headstart);
  return mark ? `${minutes(mark)} left to leave the ${name} ship.` : `The crew has ${minutes(headstart)} to leave the ${name} ship.`;
}

/** The title of the tab while the clock runs: it is seen from another tab as well. */
export const tabTitle = (name: string, left: number, site: string): string =>
  left > 0 ? `${clock(left)} to leave ${name} · ${site}` : `The captain can sell ${name} · ${site}`;
