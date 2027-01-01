import { describe, expect, it } from 'vitest'
import { demoPast } from '../src/data/demo'
import { LENT, LENT_USD, Recording, REEL } from '../src/data/recording'
import { crewAtHorn, crewExit, factsOf, hornEnds, positionOf } from '../src/data/voyage'

const PAST = demoPast(Date.UTC(2026, 11, 31, 12))
const END = REEL.night + REEL.clock + 1

describe('Horn Replay', () => {
  it('runs the whole headstart while the clock is on screen', () => {
    const reel = new Recording(PAST[0])
    expect(reel.at(0)).toBe(PAST[0].hornAt)
    expect(reel.at(REEL.night)).toBe(PAST[0].hornAt)
    expect(reel.at(REEL.night + REEL.clock)).toBe(PAST[0].hornAt + PAST[0].headstart * 1000)
  })

  for (const past of PAST) {
    it(`ends with the prices that are on record: ${past.symbol}, ${past.captain.slice(0, 8)}`, () => {
      const reel = new Recording(past)
      let aboard = Infinity
      for (let s = 0; s <= END; s += 1 / 30) {
        reel.play(s)
        const { wallets } = factsOf(reel.voyage, reel.at(s))
        expect(wallets).toBeLessThanOrEqual(aboard)
        aboard = wallets
        if (s < REEL.night + REEL.clock) expect(reel.voyage.end).toBeNull()
      }
      const v = reel.voyage
      expect(v.end).toMatchObject({ at: hornEnds(v), crewExit: past.crewExit, captainExit: past.captainExit })
      // The crew really sold at what the record says, give or take a thousandth.
      expect(crewExit(v)! / past.crewExit).toBeCloseTo(1, 2)
      for (const s of v.seats) if (s.wallet !== LENT) expect(s.out!.at).toBeLessThan(hornEnds(v))
      // Whoever watches has not left: nobody did it for them.
      expect(factsOf(v, 0).wallets).toBe(1)
    })
  }

  it('lends a seat that is not on the record', () => {
    const reel = new Recording(PAST[0])
    reel.play(0)
    expect(crewAtHorn(reel.voyage)).toBe(PAST[0].wallets + 1)
    expect(positionOf(reel.voyage, LENT)).toMatchObject({ usd: LENT_USD })
    reel.play(REEL.night + 2)
    const got = reel.leave(REEL.night + 2)
    expect(got).toBeCloseTo(reel.worth)
    expect(got / LENT_USD).toBeCloseTo((PAST[0].crewExit / PAST[0].crewEntry) * 0.988 ** 2, 1)
    expect(reel.voyage.seats.find((s) => s.wallet === LENT)!.out!.at).toBeLessThan(hornEnds(reel.voyage))
  })

  it('lays a finished ship into the harbour the way it came home', () => {
    for (const past of PAST) {
      const v = Recording.home(past)
      expect(factsOf(v, past.hornAt)).toMatchObject({ phase: 'ended', wallets: 0 })
      expect(crewAtHorn(v)).toBe(past.wallets)
      expect(v.seats.reduce((sum, s) => sum + s.usd, 0) / past.crewUsd).toBeCloseTo(1, 1)
      expect(v.address).toBe(past.address)
    }
  })

  it('counts the captain’s fee on both sides of every trade', () => {
    const { crewUsd, crewEntry, crewExit: out } = PAST[0]
    expect(new Recording(PAST[0]).fee).toBeCloseTo(crewUsd * (1 + out / crewEntry) * 0.008)
  })
})
