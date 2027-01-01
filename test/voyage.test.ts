import { describe, expect, it } from 'vitest'
import { demoFleet, demoMarkets, demoPast, DEMO_WALLET, GENESIS } from '../src/data/demo'
import {
  addStake,
  board,
  coinsFor,
  crewAtHorn,
  crewExit,
  entryOf,
  evacuate,
  factsOf,
  hornEnds,
  landedOf,
  leave,
  notesOf,
  PLACES,
  placesFor,
  positionOf,
  recordOf,
  release,
  slippageAt,
  sound,
  stakeOf,
  standingOf,
  type PastVoyage,
  type Voyage,
} from '../src/data/voyage'

const NOW = Date.UTC(2026, 11, 31, 12)
const SECOND = 1000
const fleet = () => demoFleet(demoMarkets(NOW), NOW)
const ship = (symbol: string): Voyage => fleet().find((v) => v.symbol === symbol)!
const nobody = new Set<string>()

describe('the lifeboats', () => {
  it('are full when leaving together would cost five percent', () => {
    expect(slippageAt(0)).toBe(0)
    expect(slippageAt(0.5)).toBeLessThan(2)
    expect(slippageAt(1)).toBeCloseTo(5)
  })

  it('give every boarding at least one window', () => {
    for (const v of fleet()) {
      expect(placesFor(v, 1)).toBe(1)
      expect(placesFor(v, v.capacityUsd)).toBe(PLACES)
      expect(factsOf(v, NOW).placesTaken).toBeLessThanOrEqual(PLACES)
    }
  })
})

describe('the first five ships', () => {
  it('show every answer to the question whether to board', () => {
    const answer = ({ gate, stand }: { gate: string; stand: string }) => `${gate}, ${stand}`
    const seen = Object.fromEntries(fleet().map((v) => [v.symbol, answer(factsOf(v, NOW))]))
    expect(seen).toEqual({ BONK: 'open, late', GOOGL: 'open, late', JUP: 'tight, late', WIF: 'open, below', NKE: 'full, late' })
  })

  it('stand where their own numbers say', () => {
    for (const v of fleet()) {
      const f = factsOf(v, NOW)
      expect(f.price).toBe(v.market.price)
      expect(f.gain).toBeCloseTo(f.price / entryOf(v) - 1)
      expect(f.skin).toBeCloseTo(f.stakeUsd / (f.stakeUsd + f.crewUsd))
      expect(f.room).toBeCloseTo((PLACES - f.placesTaken) * (v.capacityUsd / PLACES))
      expect(v.openedAt).toBeLessThan(NOW)
      for (const s of v.seats) expect(s.at).toBeGreaterThan(v.openedAt)
    }
  })
})

describe('a passenger', () => {
  it('can leave at any moment, and only their own seats go', () => {
    const v = ship('BONK')
    const before = factsOf(v, NOW)
    board(v, 'you', 25, NOW)
    board(v, 'someone', 10, NOW)
    board(v, 'you', 5, NOW)
    expect(positionOf(v, 'you')!.usd).toBe(30)
    expect(factsOf(v, NOW).wallets).toBe(before.wallets + 2)
    expect(leave(v, 'you', NOW + SECOND)).toBeGreaterThan(29)
    expect(positionOf(v, 'you')).toBeNull()
    expect(factsOf(v, NOW).wallets).toBe(before.wallets + 1)
    expect(landedOf(v, 'you')).toMatchObject({ paid: 30, first: true })
    expect(leave(v, 'you', NOW + 2 * SECOND)).toBe(0)
  })

  it('loses only the fees when the price stands still', () => {
    const v = ship('WIF')
    board(v, 'you', 100, NOW)
    const { worth, gain } = positionOf(v, 'you')!
    expect(worth).toBeCloseTo(100 * 0.988 * 0.988)
    expect(gain).toBeCloseTo(worth - 100)
  })

  it('is told about their last trip when they have made two', () => {
    const v = ship('BONK')
    board(v, 'you', 25, NOW)
    leave(v, 'you', NOW + SECOND)
    board(v, 'you', 5, NOW + 2 * SECOND)
    leave(v, 'you', NOW + 3 * SECOND)
    expect(landedOf(v, 'you')).toMatchObject({ paid: 5, at: NOW + 3 * SECOND })
  })

  it('pushes the price down a little by selling, and nobody is paid out twice', () => {
    const v = ship('JUP')
    const { price } = v.market
    board(v, 'you', 300, NOW)
    leave(v, 'you', NOW)
    expect(v.market.price).toBeLessThan(price)
    expect(v.market.price).toBeGreaterThan(price * 0.98)
  })
})

describe('the horn', () => {
  it('gets everybody off before the captain may sell, except those who decide for themselves', () => {
    for (const v of fleet()) {
      board(v, 'you', 5, NOW)
      sound(v, 'captain', NOW, new Set(['you', DEMO_WALLET]))
      for (const { at } of v.leaving) {
        expect(at).toBeGreaterThan(NOW)
        expect(at).toBeLessThan(hornEnds(v))
      }
      evacuate(v, hornEnds(v))
      const left = new Set(v.seats.filter((s) => !s.out).map((s) => s.wallet))
      expect([...left].every((w) => w === 'you' || w === DEMO_WALLET)).toBe(true)
      expect(left.has('you')).toBe(true)
    }
  })

  it('goes from boarding to leaving to the end, and the clock runs out at the right moment', () => {
    const v = ship('BONK')
    const end = NOW + v.headstart * SECOND
    expect(factsOf(v, NOW)).toMatchObject({ phase: 'active', left: 0 })
    sound(v, 'captain', NOW, nobody)
    expect(factsOf(v, NOW)).toMatchObject({ phase: 'evacuation', gate: 'horn', left: v.headstart * SECOND })
    expect(factsOf(v, end - 1)).toMatchObject({ phase: 'evacuation', left: 1 })
    expect(factsOf(v, end)).toMatchObject({ phase: 'released', gate: 'horn', left: 0 })
    evacuate(v, end)
    release(v, end)
    expect(factsOf(v, end)).toMatchObject({ phase: 'ended', gate: 'ended' })
  })

  it('sounds only once', () => {
    const v = ship('BONK')
    sound(v, 'captain', NOW, nobody)
    sound(v, 'clock', NOW + SECOND, nobody)
    expect(v).toMatchObject({ hornAt: NOW, hornBy: 'captain' })
  })

  it('leaves the captain for last, at a price no better than the one before', () => {
    const v = ship('BONK')
    const crew = factsOf(v, NOW).wallets
    sound(v, 'captain', NOW, nobody)
    evacuate(v, hornEnds(v))
    const { price } = v.market
    release(v, hornEnds(v))
    expect(crewAtHorn(v)).toBe(crew)
    expect(v.end!.captainExit).toBeLessThan(price)
    expect(v.end!.crewExit).toBe(crewExit(v))
    for (const s of v.seats) expect(s.out!.at).toBeLessThanOrEqual(v.end!.at)
    expect(factsOf(v, NOW + 1e9).price).toBe(v.end!.captainExit)
  })

  it('counts who was aboard, not who ever was', () => {
    const v = ship('BONK')
    board(v, 'early', 25, NOW)
    leave(v, 'early', NOW)
    const crew = factsOf(v, NOW).wallets
    sound(v, 'captain', NOW + SECOND, nobody)
    evacuate(v, hornEnds(v))
    expect(crewAtHorn(v)).toBe(crew)
  })
})

describe('the captain', () => {
  it('moves the line on the water when they add to the lock', () => {
    const v = ship('BONK')
    const before = entryOf(v)
    const money = stakeOf(v)
    addStake(v, 100, NOW)
    expect(stakeOf(v)).toBe(money + 100)
    expect(entryOf(v)).toBeGreaterThan(before)
    expect(entryOf(v)).toBeLessThan(v.market.price)
  })

  it('has nothing on record before a voyage is over', () => {
    const v = ship('BONK')
    expect(recordOf(v)).toBeNull()
    sound(v, 'captain', NOW, nobody)
    evacuate(v, hornEnds(v))
    release(v, hornEnds(v))
    expect(recordOf(v)).toMatchObject({ symbol: 'BONK', captain: GENESIS, hornAt: NOW, crewExit: v.end!.crewExit, captainExit: v.end!.captainExit })
  })
})

describe('what happened on a ship', () => {
  it('is told latest first, from the captain’s money to the captain’s sale', () => {
    const v = ship('JUP')
    sound(v, 'clock', NOW, nobody)
    evacuate(v, hornEnds(v))
    release(v, hornEnds(v))
    const notes = notesOf(v)
    expect(notes[0].kind).toBe('captain')
    expect(notes.at(-1)!.kind).toBe('locked')
    for (let i = 1; i < notes.length; i++) expect(notes[i].at).toBeLessThanOrEqual(notes[i - 1].at)
    expect(notes.find((n) => n.kind === 'horn')!.who).toBe('')
    expect(notesOf(v, 3)).toEqual(notes.slice(0, 3))
  })
})

describe('the record of a captain', () => {
  const trip = (crewUsd: number, gain: number, clean: boolean): PastVoyage => ({
    address: `${crewUsd}/${gain}`,
    symbol: 'BONK',
    kind: 'token',
    captain: 'someone',
    hornAt: NOW,
    headstart: 120,
    wallets: 3,
    crewUsd,
    stakeUsd: 100,
    entry: 1,
    crewEntry: 1,
    crewExit: 1 + gain,
    captainExit: clean ? 1 + gain : 2 + gain,
  })

  it('weighs a voyage by the money aboard', () => {
    const past = [trip(900, 0.1, true), trip(100, -0.1, true), trip(0, 0.5, false)]
    expect(standingOf(past, 'someone')).toMatchObject({ voyages: 3, fresh: false })
    expect(standingOf(past, 'someone').crewGain).toBeCloseTo(0.08)
    expect(standingOf(past, 'someone').clean).toBeCloseTo(2 / 3)
  })

  it('says nothing about somebody with fewer than three voyages', () => {
    expect(standingOf([trip(10, 0.1, true), trip(10, 0.1, true)], 'someone').fresh).toBe(true)
    expect(standingOf([], 'someone')).toEqual({ voyages: 0, crewGain: 0, clean: 0, fresh: true })
  })

  it('is enough for our own account', () => {
    const own = standingOf(demoPast(NOW), GENESIS)
    expect(own.fresh).toBe(false)
    expect(own.clean).toBeLessThan(1)
  })
})

describe('coins', () => {
  it('cost their price and the fee', () => {
    expect(coinsFor(100, 2)).toBeCloseTo(49.4)
  })
})
