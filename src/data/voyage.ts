/**
 * One voyage: who is aboard, who may board, and what the horn does. Pure rules
 * over plain data. The harbour and the recording both sail their ships with them.
 */
import { rngFrom } from '../engine/random'
import { shipWindows } from '../engine/ship'
import type { Market } from './market'
import { TRADE_FEE } from './money'
import { gateOf, standOf, type Gate, type Kind, type Phase, type Stand } from './verdict'

/** Places in the lifeboats: every window on the side you see, except the captain's. */
export const PLACES = shipWindows().length - 1

/** Slippage in percent if everyone left at once, for a given share of places taken. */
export function slippageAt(fill: number): number {
  return 5 * Math.pow(Math.max(fill, 0), 1.35)
}

/** Coins that so many dollars buy, and dollars that so many coins bring. Both after the fee. */
export const coinsFor = (usd: number, price: number) => (usd * (1 - TRADE_FEE)) / price
export const worthOf = (coins: number, price: number) => coins * price * (1 - TRADE_FEE)

/** One boarding, and the way out of it. */
export interface Seat {
  wallet: string
  /** What they paid, dollars. */
  usd: number
  coins: number
  /** Windows this seat lights. */
  places: number
  at: number
  price: number
  out?: Exit
}

export interface Exit {
  at: number
  price: number
  /** What landed in the wallet, dollars. */
  usd: number
}

/** The captain puts coins under the lock: at the start, and whenever they add some. */
export interface Stake {
  at: number
  usd: number
  coins: number
  price: number
}

export interface Ending {
  at: number
  /** What the crew got on average after the horn. Null when nobody was aboard. */
  crewExit: number | null
  /** What the captain sold for, or the price at the moment they took their coins back. */
  captainExit: number
  /** Nobody sold anything: the coins went back to the captain's wallet. */
  kept?: boolean
}

export interface Voyage {
  address: string
  market: Market
  symbol: string
  kind: Kind
  /** A name, or the address of a captain who has none. */
  captain: string
  /** Why this token, in the captain's words. */
  why?: string
  stakes: Stake[]
  /** Coins of the same kind the captain kept outside. They can sell those at any moment. */
  looseCoins: number
  /** Crew money that can leave at once before it costs 5%. */
  capacityUsd: number
  /** Seconds the crew gets after the horn. */
  headstart: number
  openedAt: number
  /** The horn sounds by itself at this moment. */
  autoHornAt: number
  hornAt: number | null
  hornBy: 'captain' | 'clock' | null
  seats: Seat[]
  /** After the horn: when each of the others leaves. Soonest last. */
  leaving: { wallet: string; at: number }[]
  end: Ending | null
  /** Candles to start with, ms. */
  frame: number
  /** How often strangers come and go, seconds, and the share of places they keep taken. */
  bustle: { every: number; until: number }
}

/** A finished voyage: what the record of a captain is made of. */
export interface PastVoyage {
  address: string
  symbol: string
  kind: Kind
  captain: string
  hornAt: number
  headstart: number
  wallets: number
  crewUsd: number
  stakeUsd: number
  /** The captain's price, and what the crew paid on average. */
  entry: number
  crewEntry: number
  crewExit: number
  captainExit: number
  /** The captain took the coins back. What they did with them afterwards is not on record. */
  kept?: boolean
}

// ------------------------------------------------------------------- facts

export const berthOf = (v: Voyage) => v.capacityUsd / PLACES
export const placesFor = (v: Voyage, usd: number) => Math.max(1, Math.round(usd / berthOf(v)))

/** What the captain paid on average. */
export function entryOf(v: Voyage): number {
  let [usd, coins] = [0, 0]
  for (const s of v.stakes) {
    usd += s.coins * s.price
    coins += s.coins
  }
  return usd / coins
}

export const stakeOf = (v: Voyage) => v.stakes.reduce((sum, s) => sum + s.usd, 0)
export const stakeCoins = (v: Voyage) => v.stakes.reduce((sum, s) => sum + s.coins, 0)
export const hornEnds = (v: Voyage) => (v.hornAt === null ? Infinity : v.hornAt + v.headstart * 1000)

export function phaseOf(v: Voyage, now: number): Phase {
  if (v.end) return 'ended'
  if (v.hornAt === null) return 'active'
  return now < hornEnds(v) ? 'evacuation' : 'released'
}

export interface Facts {
  phase: Phase
  gate: Gate
  stand: Stand
  price: number
  /** The captain's price, and how far we are from it, a share. */
  entry: number
  gain: number
  stakeUsd: number
  wallets: number
  crewUsd: number
  /** Share of everything aboard that belongs to the captain. */
  skin: number
  placesTaken: number
  fill: number
  slippage: number
  headstart: number
  /** Dollars that still fit. */
  room: number
  /** ms to the auto-horn. */
  toHorn: number
  /** ms of the headstart that are left. */
  left: number
}

export function factsOf(v: Voyage, now: number): Facts {
  let [crewUsd, placesTaken] = [0, 0]
  const wallets = new Set<string>()
  for (const seat of v.seats) {
    if (seat.out) continue
    crewUsd += seat.usd
    placesTaken += seat.places
    wallets.add(seat.wallet)
  }
  const fill = Math.min(1, placesTaken / PLACES)
  const slippage = slippageAt(fill)
  const phase = phaseOf(v, now)
  const price = v.end ? v.end.captainExit : v.market.price
  const entry = entryOf(v)
  const gain = price / entry - 1
  const stakeUsd = stakeOf(v)
  const toHorn = Math.max(0, v.autoHornAt - now)
  return {
    phase,
    gate: gateOf(phase, slippage, toHorn),
    stand: standOf(gain, v.kind),
    price,
    entry,
    gain,
    stakeUsd,
    wallets: wallets.size,
    crewUsd,
    skin: stakeUsd / (stakeUsd + crewUsd),
    placesTaken,
    fill,
    slippage,
    headstart: v.headstart,
    room: Math.max(0, PLACES - placesTaken) * berthOf(v),
    toHorn,
    left: phase === 'evacuation' ? Math.max(0, hornEnds(v) - now) : 0,
  }
}

/** What one wallet has aboard. */
export interface Position {
  usd: number
  coins: number
  places: number
  price: number
  /** What lands in the wallet if they leave now. */
  worth: number
  gain: number
  /** The same as a share of what they paid. */
  up: number
}

export function positionOf(v: Voyage, wallet: string | null): Position | null {
  let [usd, coins, places, paid] = [0, 0, 0, 0]
  for (const s of v.seats) {
    if (s.out || s.wallet !== wallet) continue
    usd += s.usd
    coins += s.coins
    places += s.places
    paid += s.coins * s.price
  }
  if (!coins) return null
  // The market goes on after the voyage is over.
  const worth = worthOf(coins, v.market.price)
  return { usd, coins, places, price: paid / coins, worth, gain: worth - usd, up: worth / usd - 1 }
}

/** What one wallet took out of a ship it has left. */
export interface Landed {
  at: number
  price: number
  paid: number
  usd: number
  gain: number
  /** They were off before the captain could sell. */
  first: boolean
}

export function landedOf(v: Voyage, wallet: string | null): Landed | null {
  const seats = v.seats.filter((s) => s.out && s.wallet === wallet)
  if (!seats.length) return null
  const last = seats.reduce((a, b) => (b.out!.at > a.out!.at ? b : a)).out!
  // A wallet can board again: only the last time out counts.
  const trip = seats.filter((s) => s.out!.at === last.at)
  const paid = trip.reduce((sum, s) => sum + s.usd, 0)
  const usd = trip.reduce((sum, s) => sum + s.out!.usd, 0)
  return { at: last.at, price: last.price, paid, usd, gain: usd - paid, first: !v.end || last.at < v.end.at }
}

export type NoteKind = 'locked' | 'added' | 'board' | 'leave' | 'horn' | 'captain'

export interface Note {
  at: number
  kind: NoteKind
  who: string
  usd: number
  price: number
}

/** Everything that happened on a ship, latest first. */
export function notesOf(v: Voyage, most = Infinity): Note[] {
  const out: Note[] = []
  v.stakes.forEach((s, i) => out.push({ at: s.at, kind: i ? 'added' : 'locked', who: v.captain, usd: s.usd, price: s.price }))
  for (const s of v.seats) {
    out.push({ at: s.at, kind: 'board', who: s.wallet, usd: s.usd, price: s.price })
    if (s.out) out.push({ at: s.out.at, kind: 'leave', who: s.wallet, usd: s.out.usd, price: s.out.price })
  }
  if (v.hornAt !== null) out.push({ at: v.hornAt, kind: 'horn', who: v.hornBy === 'captain' ? v.captain : '', usd: 0, price: 0 })
  if (v.end) out.push({ at: v.end.at, kind: 'captain', who: v.captain, usd: stakeCoins(v) * v.end.captainExit, price: v.end.captainExit })
  return out.sort((a, b) => b.at - a.at).slice(0, most)
}

// ------------------------------------------------------------------- moves

export function board(v: Voyage, wallet: string, usd: number, now: number): Seat {
  const { price } = v.market
  const seat: Seat = { wallet, usd, coins: coinsFor(usd, price), places: placesFor(v, usd), at: now, price }
  v.seats.push(seat)
  return seat
}

/** Sell everything one wallet has aboard. Possible at any moment, in any phase. */
export function leave(v: Voyage, wallet: string, now: number): number {
  const { price } = v.market
  let [total, places] = [0, 0]
  for (const s of v.seats) {
    if (s.out || s.wallet !== wallet) continue
    const usd = worthOf(s.coins, price)
    s.out = { at: now, price, usd }
    total += usd
    places += s.places
  }
  const plan = v.leaving.findIndex((l) => l.wallet === wallet)
  if (plan >= 0) v.leaving.splice(plan, 1)
  // Every sale pushes the price a little, and it stays there.
  if (places) v.market.push(-0.00016 * places, now)
  return total
}

/**
 * The horn. Boarding closes and the crew goes: everybody but those who decide for
 * themselves leaves by a schedule, most of them early, the last ones close to the end.
 */
export function sound(v: Voyage, by: 'captain' | 'clock', now: number, decide: ReadonlySet<string>) {
  if (v.hornAt !== null) return
  v.hornAt = now
  v.hornBy = by
  const rng = rngFrom(`horn/${v.address}`)
  const wallets = rng.shuffle([...new Set(v.seats.filter((s) => !s.out && !decide.has(s.wallet)).map((s) => s.wallet))])
  v.leaving = wallets
    .map((wallet, n) => ({ wallet, at: now + v.headstart * 1000 * (0.03 + 0.86 * Math.pow((n + rng()) / wallets.length, 1.35)) }))
    .sort((a, b) => b.at - a.at)
}

/** What the crew got on average after the horn. */
export function crewExit(v: Voyage): number | null {
  let [usd, coins] = [0, 0]
  for (const s of v.seats) {
    if (!s.out || v.hornAt === null || s.out.at < v.hornAt) continue
    usd += s.coins * s.out.price
    coins += s.coins
  }
  return coins ? usd / coins : null
}

/** Wallets that were aboard when the horn sounded. */
export function crewAtHorn(v: Voyage): number {
  if (v.hornAt === null) return 0
  return new Set(v.seats.filter((s) => !s.out || s.out.at >= v.hornAt!).map((s) => s.wallet)).size
}

/** Whoever is due leaves. True when somebody did. */
export function evacuate(v: Voyage, now: number): boolean {
  let moved = false
  while (v.leaving.length && v.leaving[v.leaving.length - 1].at <= now) {
    const { wallet, at } = v.leaving.pop()!
    leave(v, wallet, at)
    moved = true
  }
  return moved
}

/** The lock opens and the captain goes, last. Their sale is the largest, so it gets a little less. */
export function release(v: Voyage, now: number, kept = false) {
  const price = v.market.price * (kept ? 1 : 0.9962)
  v.end = { at: now, crewExit: crewExit(v), captainExit: price, kept }
  if (!kept) v.market.push(-0.0038, now)
}

export function addStake(v: Voyage, usd: number, now: number) {
  const { price } = v.market
  v.stakes.push({ at: now, usd, coins: coinsFor(usd, price), price })
}

/** A finished voyage as a line of its captain's record. */
export function recordOf(v: Voyage): PastVoyage | null {
  if (!v.end || v.hornAt === null) return null
  const crew = v.seats.filter((s) => s.out && s.out.at >= v.hornAt!)
  const coins = crew.reduce((sum, s) => sum + s.coins, 0)
  return {
    address: v.address,
    symbol: v.symbol,
    kind: v.kind,
    captain: v.captain,
    hornAt: v.hornAt,
    headstart: v.headstart,
    wallets: new Set(crew.map((s) => s.wallet)).size,
    crewUsd: crew.reduce((sum, s) => sum + s.usd, 0),
    stakeUsd: stakeOf(v),
    entry: entryOf(v),
    crewEntry: coins ? crew.reduce((sum, s) => sum + s.coins * s.price, 0) / coins : entryOf(v),
    crewExit: v.end.crewExit ?? v.end.captainExit,
    captainExit: v.end.captainExit,
    kept: v.end.kept,
  }
}

// ------------------------------------------------------------------ record

export interface Standing {
  voyages: number
  /** What the crews made on average, a share, after nothing but price. */
  crewGain: number
  /** Share of voyages on which the crew got no worse a price than the captain. */
  clean: number
  /** Fewer than three finished voyages say nothing about anyone. */
  fresh: boolean
}

export function standingOf(past: readonly PastVoyage[], captain: string): Standing {
  const own = past.filter((p) => p.captain === captain)
  const volume = own.reduce((sum, p) => sum + p.crewUsd, 0)
  return {
    voyages: own.length,
    crewGain: volume ? own.reduce((sum, p) => sum + p.crewUsd * (p.crewExit / p.crewEntry - 1), 0) / volume : 0,
    clean: own.length ? own.filter((p) => p.crewExit >= p.captainExit).length / own.length : 0,
    fresh: own.length < 3,
  }
}
