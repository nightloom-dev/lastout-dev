import { describe, expect, it } from 'vitest'
import { demoFleet, demoMarkets } from '../src/data/demo'
import { board, evacuate, factsOf, hornEnds, leave, PLACES, sound } from '../src/data/voyage'
import { PANE_STRIDE } from '../src/film/renderer'
import { Aboard, KEPT, seenPanes, type Water } from '../src/stage/aboard'

const NOW = Date.UTC(2026, 11, 31, 12)
const fleet = () => demoFleet(demoMarkets(NOW), NOW)

describe('the windows of the ship', () => {
  it('are the places in its lifeboats, and a few that are kept for you', () => {
    expect(seenPanes()).toHaveLength(PLACES + KEPT)
  })

  it('are lit by exactly the people who are aboard', () => {
    const aboard = new Aboard()
    for (const v of fleet()) {
      aboard.moveTo(v.address)
      aboard.follow(v.seats, null, 0, null)
      expect(aboard.lit, v.symbol).toBe(factsOf(v, NOW).placesTaken)
    }
  })

  it('go out one by one when the horn has sounded, and the captain’s last', () => {
    const [v] = fleet()
    const aboard = new Aboard()
    aboard.moveTo(v.address)
    board(v, 'you', 25, NOW)
    aboard.follow(v.seats, 'you', 0, null)
    sound(v, 'captain', NOW, new Set(['you']))
    let before = aboard.lit
    for (let ms = NOW; ms <= hornEnds(v); ms += 5000) {
      evacuate(v, ms)
      aboard.follow(v.seats, 'you', 0, null)
      expect(aboard.lit).toBeLessThanOrEqual(before)
      expect(aboard.lit).toBe(factsOf(v, ms).placesTaken)
      before = aboard.lit
    }
    expect(aboard.lit).toBe(v.seats.at(-1)!.places)
    expect(aboard.captain).toBe(true)
  })

  it('give you one near the bow, and take it back when you leave', () => {
    const [v] = fleet()
    const aboard = new Aboard()
    aboard.moveTo(v.address)
    board(v, 'you', 5, NOW)
    aboard.follow(v.seats, 'you', 0, null)
    const [x, y] = aboard.dawnFrom(true)
    expect(Math.hypot(x - 856, y - 92)).toBeLessThan(20)
    const lit = aboard.lit
    leave(v, 'you', NOW)
    aboard.follow(v.seats, 'you', 0, null)
    expect(aboard.lit).toBe(lit - 1)
    expect(aboard.dawnFrom(true)).toEqual(aboard.dawnFrom(false))
  })

  it('fit into the buffer with a full ship and everybody on the water', () => {
    const v = fleet().find((s) => s.symbol === 'NKE')!
    const aboard = new Aboard()
    aboard.moveTo(v.address)
    aboard.follow(v.seats, null, 0, null)
    const water: Water = { lens: { eye: [0, 130, 900], heading: 0, focal: 900, cx: 700, horizon: 400 }, width: 1440, pier: [1100, 300] }
    sound(v, 'captain', NOW, new Set())
    evacuate(v, hornEnds(v))
    aboard.follow(v.seats, null, 1, { water, stays: true })
    aboard.captainLeaves(1, { water })
    aboard.update(40, 40, 0)
    expect(aboard.lit).toBe(0)
    expect(aboard.count).toBeGreaterThan(PLACES)
    expect(aboard.data.length).toBeGreaterThanOrEqual(aboard.count * PANE_STRIDE)
    expect([...aboard.data.subarray(0, aboard.count * PANE_STRIDE)].every(Number.isFinite)).toBe(true)
  })
})
