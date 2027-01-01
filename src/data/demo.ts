/**
 * Demo data. Everything in this file is made up in the browser and is shown in
 * the interface next to a "Demo data" plate. No address here belongs to anyone,
 * so nothing links to an explorer.
 *
 * The real sources (Vibed Terminal API and the captain_protocol program) take
 * this module's place: the harbour only needs the shapes below.
 */
import { rngFrom } from '../engine/random'
import { Market, MINUTE, type Listing } from './market'
import type { Kind } from './verdict'
import { coinsFor, PLACES, type PastVoyage, type Seat, type Voyage } from './voyage'

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function demoAddress(seed: string): string {
  const rng = rngFrom(`address/${seed}`)
  let out = ''
  for (let i = 0; i < 44; i++) out += BASE58[rng.int(0, BASE58.length - 1)]
  return out
}

/** The wallet a visitor can borrow. It has a past: a ship of its own and fees that are due. */
export const DEMO_WALLET = `7xKp${demoAddress('visitor').slice(4, 40)}9fQ2`
/** The only captain with a name: our own account. */
export const GENESIS = '@genesis'

// ------------------------------------------------------------------ tokens

type Row = [symbol: string, name: string, kind: Kind, price: number, day: number, marketCap: number, liquidity: number, refused?: string]

const ROWS: Row[] = [
  ['BONK', 'Bonk', 'token', 0.00002341, 0.061, 1.8e9, 21e6],
  ['JUP', 'Jupiter', 'token', 0.4127, 0.034, 1.2e9, 12e6],
  ['WIF', 'dogwifhat', 'token', 0.3871, -0.027, 387e6, 9.4e6],
  ['SOL', 'Solana', 'token', 187.42, 0.018, 101e9, 640e6],
  ['POPCAT', 'Popcat', 'token', 0.1184, 0.118, 116e6, 6.1e6],
  ['JTO', 'Jito', 'token', 0.8412, -0.012, 290e6, 5.2e6],
  ['RAY', 'Raydium', 'token', 1.742, 0.022, 462e6, 18e6],
  ['PYTH', 'Pyth Network', 'token', 0.0913, 0.007, 524e6, 7.7e6],
  ['GOOGL', 'Alphabet', 'stock', 312.4, 0.006, 3.8e12, 4.3e6],
  ['NKE', 'Nike', 'stock', 61.2, 0.011, 90e9, 1.6e6],
  ['AAPL', 'Apple', 'stock', 276.3, -0.004, 4.1e12, 5.8e6],
  ['NVDA', 'Nvidia', 'stock', 188.5, 0.013, 4.6e12, 7.2e6],
  ['KO', 'Coca-Cola', 'stock', 71.3, 0.002, 307e9, 1.1e6],
  ['USDC', 'USD Coin', 'token', 1, 0, 74e9, 310e6, 'Can’t sail: its issuer can freeze it, and then nobody gets out of the lock.'],
  ['PYUSD', 'PayPal USD', 'token', 1, 0, 3.9e9, 24e6, 'Can’t sail: its issuer can take it out of any wallet, and out of the lock too.'],
]

export const LISTINGS: Listing[] = ROWS.map(([symbol, name, kind, price, day, marketCap, liquidity, refused]) => ({
  symbol,
  name,
  kind,
  price,
  day,
  marketCap,
  liquidity,
  refused,
  mint: demoAddress(`mint/${symbol}`),
}))

// ----------------------------------------------------------------- voyages

export interface Whale {
  wallet: string
  symbol: string
  usd: number
  at: number
  /** Of its last twenty buys, sold within five minutes. */
  quickSales: number
}

interface Plan {
  seed: string
  symbol: string
  captain: string
  stake: number
  /** Share of what the captain bought that stayed outside the lock. */
  loose: number
  /** Dollars one window stands for. */
  berth: number
  fill: number
  headstart: number
  gain: number
  openedMinAgo: number
  leftMin: number
  frame: number
  every: number
  why?: string
}

const PLANS: Plan[] = [
  { seed: 'f28', symbol: 'BONK', captain: GENESIS, stake: 420, loose: 0.01, berth: 10, fill: 0.43, headstart: 120, gain: 0.124, openedMinAgo: 37, leftMin: 134, frame: MINUTE, every: 14, why: 'It held the same low three times today.' },
  { seed: 'f30', symbol: 'GOOGL', captain: DEMO_WALLET, stake: 300, loose: 0.01, berth: 20, fill: 0.31, headstart: 300, gain: 0.021, openedMinAgo: 2180, leftMin: 4900, frame: 60 * MINUTE, every: 75, why: 'Holding it over the weekend.' },
  { seed: 'f33', symbol: 'JUP', captain: GENESIS, stake: 250, loose: 0.3, berth: 15, fill: 0.78, headstart: 120, gain: 0.063, openedMinAgo: 41, leftMin: 49, frame: MINUTE, every: 40, why: 'A short trip. Back before dinner.' },
  { seed: 'f4', symbol: 'WIF', captain: GENESIS, stake: 180, loose: 0.01, berth: 5, fill: 0.17, headstart: 60, gain: -0.018, openedMinAgo: 22, leftMin: 218, frame: MINUTE, every: 30 },
  { seed: 'f6', symbol: 'NKE', captain: GENESIS, stake: 500, loose: 0.01, berth: 15, fill: 1, headstart: 180, gain: 0.034, openedMinAgo: 2300, leftMin: 1290, frame: 60 * MINUTE, every: 90, why: 'A slow one. I plan to stay a day or two.' },
]

/** Price of a market at a moment of its past. */
export function priceAt(market: Market, at: number, share = 0.5): number {
  const { minutes } = market
  const last = minutes[minutes.length - 1]
  const i = minutes.length - 1 - Math.max(0, Math.ceil((last.t - at) / MINUTE))
  const c = minutes[Math.max(0, i)]
  return c.l + (c.h - c.l) * share
}

function crewOf(plan: Plan, market: Market, now: number): Seat[] {
  const rng = rngFrom(`crew/${plan.seed}`)
  const seats: Seat[] = []
  const target = Math.round(plan.fill * PLACES)
  let taken = 0
  for (let n = 0; taken < target && n < 600; n++) {
    const usd = rng.pick([1, 5, 5, 10, 10, 15, 20, 25, 25, 40, 50, 75, 100])
    const places = Math.min(Math.max(1, Math.round(usd / plan.berth)), target - taken)
    const at = Math.round(now - plan.openedMinAgo * MINUTE * (1 - Math.pow(rng(), 0.8)) * 0.985 - 9000)
    const price = priceAt(market, at, rng())
    seats.push({ wallet: demoAddress(`${plan.seed}/${n}`), usd, coins: coinsFor(usd, price), places, at, price })
    taken += places
  }
  if (plan.symbol === 'WIF') {
    // The wallet a visitor can borrow is a passenger too.
    const at = now - 14 * MINUTE
    const price = priceAt(market, at)
    seats.push({ wallet: DEMO_WALLET, usd: 5, coins: coinsFor(5, price), places: 1, at, price })
  }
  return seats.sort((a, b) => a.at - b.at)
}

export function demoMarkets(now: number): Map<string, Market> {
  const out = new Map<string, Market>()
  for (const listing of LISTINGS) {
    const plan = PLANS.find((p) => p.symbol === listing.symbol)
    const pins = plan ? [{ ago: plan.openedMinAgo, price: listing.price / (1 + plan.gain) }] : []
    out.set(listing.symbol, new Market(listing, pins, now))
  }
  return out
}

export function demoVoyage(plan: Plan, market: Market, now: number): Voyage {
  const entry = plan.openedMinAgo ? market.listing.price / (1 + plan.gain) : market.price
  const bought = coinsFor(plan.stake / (1 - plan.loose), entry)
  const openedAt = now - plan.openedMinAgo * MINUTE
  return {
    address: demoAddress(plan.seed),
    market,
    symbol: plan.symbol,
    kind: market.listing.kind,
    captain: plan.captain,
    why: plan.why,
    stakes: [{ at: openedAt, usd: plan.stake, coins: bought * (1 - plan.loose), price: entry }],
    looseCoins: bought * plan.loose,
    capacityUsd: plan.berth * PLACES,
    headstart: plan.headstart,
    openedAt,
    autoHornAt: now + plan.leftMin * MINUTE,
    hornAt: null,
    hornBy: null,
    seats: crewOf(plan, market, now),
    leaving: [],
    end: null,
    frame: plan.frame,
    bustle: { every: plan.every, until: plan.fill ? Math.min(1, plan.fill + 0.03) : 0.4 },
  }
}

export function demoFleet(markets: Map<string, Market>, now: number): Voyage[] {
  return PLANS.map((plan) => demoVoyage(plan, markets.get(plan.symbol)!, now))
}

/** Ships that go out when others have come home. */
const RESERVE: Omit<Plan, 'seed'>[] = [
  { symbol: 'POPCAT', captain: GENESIS, stake: 200, loose: 0.01, berth: 10, fill: 0, headstart: 120, gain: 0, openedMinAgo: 0, leftMin: 178, frame: MINUTE, every: 12 },
  { symbol: 'SOL', captain: GENESIS, stake: 350, loose: 0.01, berth: 20, fill: 0, headstart: 120, gain: 0, openedMinAgo: 0, leftMin: 355, frame: MINUTE, every: 15 },
  { symbol: 'AAPL', captain: GENESIS, stake: 400, loose: 0.01, berth: 20, fill: 0, headstart: 300, gain: 0, openedMinAgo: 0, leftMin: 4315, frame: 60 * MINUTE, every: 40 },
  { symbol: 'RAY', captain: GENESIS, stake: 150, loose: 0.01, berth: 10, fill: 0, headstart: 60, gain: 0, openedMinAgo: 0, leftMin: 119, frame: MINUTE, every: 14 },
  { symbol: 'PYTH', captain: GENESIS, stake: 220, loose: 0.01, berth: 10, fill: 0, headstart: 120, gain: 0, openedMinAgo: 0, leftMin: 238, frame: MINUTE, every: 18 },
]

export function demoReserve(n: number): Plan {
  return { ...RESERVE[n % RESERVE.length], seed: `r${n}` }
}

type Ended = [seed: string, symbol: string, captain: string, daysAgo: number, headstart: number, wallets: number, crewUsd: number, stakeUsd: number, entry: number, crewEntry: number, crewExit: number, captainExit: number]

const ENDED: Ended[] = [
  ['p1', 'BONK', GENESIS, 3, 120, 31, 812, 300, 0.00002018, 0.00002081, 0.00002207, 0.00002171],
  ['p2', 'JUP', GENESIS, 4, 120, 24, 540, 200, 0.3912, 0.3958, 0.4075, 0.4031],
  ['p3', 'WIF', GENESIS, 4.3, 60, 12, 163, 150, 0.4022, 0.3997, 0.3904, 0.3921],
  ['p4', 'AAPL', GENESIS, 5, 300, 18, 960, 400, 271.9, 272.6, 276.3, 275.8],
  ['p5', 'BONK', GENESIS, 6, 120, 27, 705, 250, 0.0000189, 0.00001954, 0.00002115, 0.00002052],
  ['p6', 'KO', GENESIS, 8, 300, 9, 210, 300, 70.1, 70.3, 71.4, 71.2],
  ['p7', 'NVDA', DEMO_WALLET, 7, 300, 22, 2046, 250, 184.1, 184.9, 187.2, 186.6],
]

export function demoPast(now: number): PastVoyage[] {
  return ENDED.map(([seed, symbol, captain, daysAgo, headstart, wallets, crewUsd, stakeUsd, entry, crewEntry, crewExit, captainExit]) => ({
    address: demoAddress(seed),
    symbol,
    kind: LISTINGS.find((l) => l.symbol === symbol)!.kind,
    captain,
    hornAt: Math.round(now - daysAgo * 1440 * MINUTE),
    headstart,
    wallets,
    crewUsd,
    stakeUsd,
    entry,
    crewEntry,
    crewExit,
    captainExit,
  }))
}

/** Large buys on the open market. Nobody locked anything there. */
export function demoWhales(now: number): Whale[] {
  return [
    { wallet: demoAddress('w1'), symbol: 'WIF', usd: 1420, at: now - 70_000, quickSales: 14 },
    { wallet: demoAddress('w2'), symbol: 'POPCAT', usd: 860, at: now - 3.2 * MINUTE, quickSales: 17 },
    { wallet: demoAddress('w3'), symbol: 'BONK', usd: 5200, at: now - 4.5 * MINUTE, quickSales: 9 },
    { wallet: demoAddress('w4'), symbol: 'JUP', usd: 2310, at: now - 9 * MINUTE, quickSales: 12 },
  ]
}
