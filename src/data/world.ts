/**
 * The demo world. It moves in steps of one second and takes every decision from
 * seeded numbers, so the same start and the same list of actions always end in the
 * same sea. That is why a reload, or a second tab, shows what you left.
 */
import { rngFrom, type Rng } from '../engine/random'
import { demoAddress, demoFleet, demoMarkets, demoPast, demoReserve, demoVoyage, DEMO_WALLET, demoWhales, LISTINGS, type Whale } from './demo'
import { MINUTE, type Market } from './market'
import { captainCut, cents, TRADE_FEE } from './money'
import { mayBoard } from './verdict'
import {
  addStake,
  berthOf,
  board,
  coinsFor,
  evacuate,
  factsOf,
  hornEnds,
  leave,
  notesOf,
  PLACES,
  placesFor,
  recordOf,
  release,
  slippageAt,
  sound,
  worthOf,
  type PastVoyage,
  type Voyage,
} from './voyage'

/** Everything a visitor can do. Each says who and when, and nothing else decides what comes of it. */
export type Action = { who: string; at: number } & (
  | { do: 'hello' }
  | { do: 'board'; ship: string; usd: number }
  | { do: 'leave'; ship: string }
  | { do: 'horn'; ship: string }
  | { do: 'add'; ship: string; usd: number }
  | { do: 'withdraw'; ship: string }
  | { do: 'buy'; symbol: string; usd: number }
  | { do: 'sell' }
  | { do: 'lock'; headstart: number; length: number; why?: string }
  | { do: 'pay'; usd: number }
)

/** Coins a captain bought and has not locked yet. */
export interface Bought {
  symbol: string
  usd: number
  coins: number
  price: number
  at: number
}

/** The demo money of one wallet. */
export interface Purse {
  usdc: number
  bought: Bought | null
  payouts: { at: number; usd: number }[]
}

/** Demo dollars every wallet starts with. */
export const ALLOWANCE = 600
/** Share of a purchase that goes under the lock. The price can slip a little on the way, and the rest stays outside. */
export const LOCKED = 0.99
export const STAKE = { min: 10, max: 500 } as const
export const SEAT = { min: 1, max: 1000 } as const
/** What the program allows, seconds: the crew's headstart, and the longest a voyage can take. */
export const HEADSTART = { min: 60, max: 600 } as const
export const LONGEST = 604_800

const STEP = 1000

export class World {
  readonly markets: Map<string, Market>
  readonly fleet: Voyage[]
  readonly past: PastVoyage[]
  whales: Whale[]
  /** Wallets that decide for themselves. Everybody else follows the script. */
  readonly humans = new Set<string>()
  private readonly purses = new Map<string, Purse>()
  private readonly rngs = new Map<string, Rng>()
  private readonly sea: Rng = rngFrom('open-sea')
  private next: number
  private replaced = 0
  private gap = 0

  constructor(readonly epoch: number) {
    this.markets = demoMarkets(epoch)
    this.fleet = demoFleet(this.markets, epoch)
    this.past = demoPast(epoch)
    this.whales = demoWhales(epoch)
    this.next = epoch + STEP
  }

  ship(address: string): Voyage | undefined {
    return this.fleet.find((v) => v.address === address)
  }

  purse(who: string): Purse {
    let purse = this.purses.get(who)
    if (!purse) this.purses.set(who, (purse = { usdc: ALLOWANCE, bought: null, payouts: [] }))
    return purse
  }

  advance(now: number) {
    for (; this.next <= now; this.next += STEP) this.step(this.next)
  }

  private step(now: number) {
    for (const market of this.markets.values()) market.step(now)
    for (const v of this.fleet) this.sail(v, now)
    if (this.sea.chance(1 / 21)) this.passBy(now)
    this.keepBusy(now)
  }

  private sail(v: Voyage, now: number) {
    if (v.end) return
    if (v.hornAt === null) {
      if (now >= v.autoHornAt) sound(v, 'clock', v.autoHornAt, this.humans)
      else this.bustle(v, now)
      return
    }
    evacuate(v, now)
    // A captain who is here in person takes their coins back themselves.
    if (now >= hornEnds(v) && !this.humans.has(v.captain)) this.finish(v, hornEnds(v), false)
  }

  /** Strangers come and go. */
  private bustle(v: Voyage, now: number) {
    let rng = this.rngs.get(v.address)
    if (!rng) this.rngs.set(v.address, (rng = rngFrom(`bustle/${v.address}`)))
    if (!rng.chance(1 / v.bustle.every)) return
    const { fill, gate } = factsOf(v, now)
    if (rng.chance(fill < v.bustle.until ? 0.85 : 0.35)) {
      if (!mayBoard(gate)) return
      const usd = rng.pick([5, 10, 10, 15, 20, 25, 25, 50])
      if (fill + placesFor(v, usd) / PLACES > 1) return
      board(v, demoAddress(`${v.address}/${now}`), usd, now)
      return
    }
    const strangers = v.seats.filter((s) => !s.out && !this.humans.has(s.wallet) && s.wallet !== DEMO_WALLET)
    if (strangers.length > 3) leave(v, rng.pick(strangers).wallet, now)
  }

  /** Somebody buys a lot on the open market, and nobody locks anything. */
  private passBy(now: number) {
    const rng = this.sea
    const { symbol } = rng.pick(LISTINGS.filter((l) => l.kind === 'token' && !l.refused))
    const usd = Math.round(500 * Math.pow(rng.range(1, 2.6), 2.4))
    this.whales = [{ wallet: demoAddress(`whale/${now}`), symbol, usd, at: now, quickSales: rng.int(6, 18) }, ...this.whales].slice(0, 12)
  }

  /** When one of our ships has come home, another one goes out some time later. */
  private keepBusy(now: number) {
    if (this.fleet.filter((v) => !v.end && !this.humans.has(v.captain)).length >= 4) {
      this.gap = 0
      return
    }
    if (++this.gap < 90) return
    this.gap = 0
    const plan = demoReserve(this.replaced++)
    this.fleet.push(demoVoyage(plan, this.markets.get(plan.symbol)!, now))
  }

  private finish(v: Voyage, now: number, kept: boolean) {
    release(v, now, kept)
    const record = recordOf(v)
    if (record) this.past.unshift(record)
  }

  /** Do what a visitor asked for, or nothing if the rules do not allow it. True when it was done. */
  act(action: Action): boolean {
    this.advance(action.at)
    const { who, at } = action
    if (action.do !== 'horn') this.humans.add(who)
    const purse = this.purse(who)
    const ship = 'ship' in action ? this.ship(action.ship) : undefined
    switch (action.do) {
      case 'hello':
        return true
      case 'board': {
        if (!ship || ship.captain === who || action.usd < SEAT.min || action.usd > purse.usdc) return false
        const facts = factsOf(ship, at)
        if (!mayBoard(facts.gate) || placesFor(ship, action.usd) > PLACES - facts.placesTaken) return false
        purse.usdc = cents(purse.usdc - action.usd)
        board(ship, who, action.usd, at)
        return true
      }
      case 'leave': {
        if (!ship) return false
        const got = leave(ship, who, at)
        purse.usdc = cents(purse.usdc + got)
        return got > 0
      }
      case 'horn':
        if (!ship || ship.hornAt !== null) return false
        sound(ship, 'captain', at, this.humans)
        return true
      case 'add':
        if (!ship || ship.captain !== who || ship.hornAt !== null || action.usd > purse.usdc) return false
        purse.usdc = cents(purse.usdc - action.usd)
        addStake(ship, action.usd, at)
        return true
      case 'withdraw':
        if (!ship || ship.captain !== who || ship.end || at < hornEnds(ship)) return false
        this.finish(ship, at, true)
        return true
      case 'buy': {
        const market = this.markets.get(action.symbol)
        if (!market || market.listing.refused || purse.bought || action.usd > purse.usdc) return false
        purse.usdc = cents(purse.usdc - action.usd)
        purse.bought = { symbol: action.symbol, usd: action.usd, coins: coinsFor(action.usd, market.price), price: market.price, at }
        return true
      }
      case 'sell': {
        if (!purse.bought) return false
        const { symbol, coins } = purse.bought
        purse.usdc = cents(purse.usdc + worthOf(coins, this.markets.get(symbol)!.price))
        purse.bought = null
        return true
      }
      case 'lock': {
        if (!purse.bought) return false
        const { symbol, usd, coins, price } = purse.bought
        const market = this.markets.get(symbol)!
        purse.bought = null
        this.fleet.push({
          address: this.berth(who),
          market,
          symbol,
          kind: market.listing.kind,
          captain: who,
          why: action.why || undefined,
          stakes: [{ at, usd, coins: coins * LOCKED, price }],
          looseCoins: coins * (1 - LOCKED),
          capacityUsd: berthFor(market.listing.liquidity) * PLACES,
          headstart: action.headstart,
          openedAt: at,
          autoHornAt: at + (action.length - action.headstart) * 1000,
          hornAt: null,
          hornBy: null,
          seats: [],
          leaving: [],
          end: null,
          frame: action.length > 86_400 ? 60 * MINUTE : MINUTE,
          bustle: { every: 16, until: 0.34 },
        })
        return true
      }
      case 'pay': {
        if (action.usd > this.fees(who).due + 0.005) return false
        purse.payouts.push({ at, usd: action.usd })
        return true
      }
    }
  }

  /** The address the next ship of this wallet will have. Known beforehand, so its paint can be shown. */
  berth(who: string): string {
    return demoAddress(`launch/${who}/${this.fleet.filter((v) => v.captain === who).length}`)
  }

  /** What a captain has earned with their crews, and how much of it is still here. */
  fees(who: string): Fees {
    const lines: FeeLine[] = []
    for (const v of this.fleet) {
      if (v.captain !== who) continue
      for (const note of notesOf(v)) {
        if ((note.kind !== 'board' && note.kind !== 'leave') || note.who === who) continue
        // What lands after a sale is net. The fee is taken from the whole trade.
        const volume = note.kind === 'board' ? note.usd : note.usd / (1 - TRADE_FEE)
        lines.push({ at: note.at, usd: captainCut(volume), symbol: v.symbol, kind: note.kind, volume })
      }
    }
    for (const p of this.past) {
      if (p.captain !== who || this.fleet.some((v) => v.address === p.address)) continue
      const volume = p.crewUsd * (1 + p.crewExit / p.crewEntry)
      lines.push({ at: p.hornAt, usd: captainCut(volume), symbol: p.symbol, kind: 'voyage', volume })
    }
    lines.sort((a, b) => b.at - a.at)
    const earned = lines.reduce((sum, l) => sum + l.usd, 0)
    const paid = this.purse(who).payouts.reduce((sum, p) => sum + p.usd, 0)
    return { earned, paid, due: Math.max(0, cents(earned - paid)), lines }
  }
}

export interface FeeLine {
  at: number
  usd: number
  symbol: string
  kind: 'board' | 'leave' | 'voyage'
  volume: number
}

export interface Fees {
  earned: number
  paid: number
  due: number
  lines: FeeLine[]
}

/** Dollars one lifeboat place stands for: more where the market is deep. */
export const berthFor = (liquidity: number) => Math.min(20, Math.max(5, Math.round(liquidity / 4e6) * 5))

/** How tight the exit would be with so many dollars more aboard, percent. */
export function slippageWith(v: Voyage, usd: number, placesTaken: number): number {
  return slippageAt((placesTaken + usd / berthOf(v)) / PLACES)
}
