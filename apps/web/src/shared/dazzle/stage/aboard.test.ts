import { describe, expect, it } from 'vitest'
import { shipWindows } from '../engine/ship'
import { PANE_STRIDE } from '../engine/solid-renderer'
import { Aboard, KEPT, seenPanes, type Water } from './aboard'
import type { SceneSeat } from './scene'

/** Places in the lifeboats: every window on the side you see, except the captain's. */
const PLACES = shipWindows().length - 1

const seat = (wallet: string, places: number): SceneSeat => ({ wallet, places, at: 0 })
/** A crew that takes this many places, one to five to a wallet. */
function crew(places: number): SceneSeat[] {
  const out: SceneSeat[] = []
  for (let left = places, n = 0; left > 0; n++) {
    const take = Math.min(left, 1 + (n % 5))
    out.push(seat(`crew${n}`, take))
    left -= take
  }
  return out
}
const taken = (seats: readonly SceneSeat[]) => seats.reduce((sum, s) => sum + (s.out ? 0 : s.places), 0)

describe('the windows of the ship', () => {
  it('are the places in its lifeboats, and a few that are kept for you', () => {
    expect(seenPanes()).toHaveLength(PLACES + KEPT)
  })

  it('are lit by exactly the people who are aboard', () => {
    const aboard = new Aboard()
    for (const places of [0, 1, 40, 150, PLACES]) {
      const seats = crew(places)
      aboard.moveTo(`ship${places}`)
      aboard.follow(seats, null, 0, null)
      expect(aboard.lit, `${places}`).toBe(places)
    }
  })

  it('stay as they are when the same seats are told again', () => {
    const aboard = new Aboard()
    aboard.moveTo('ship')
    aboard.follow(crew(40), null, 0, null)
    aboard.follow(crew(40), null, 1, null)
    expect(aboard.lit).toBe(40)
    aboard.follow(crew(40).map((s) => ({ ...s, out: { at: 2 } })), null, 2, null)
    expect(aboard.lit).toBe(0)
  })

  it('go out one by one when the horn has sounded, and the captain’s last', () => {
    const yours = seat('you', 5)
    const seats = [...crew(100), yours]
    const aboard = new Aboard()
    aboard.moveTo('ship')
    aboard.follow(seats, 'you', 0, null)
    let before = aboard.lit
    for (const [n, s] of seats.slice(0, -1).entries()) {
      s.out = { at: n }
      aboard.follow(seats, 'you', 0, null)
      expect(aboard.lit).toBeLessThan(before)
      expect(aboard.lit).toBe(taken(seats))
      before = aboard.lit
    }
    expect(aboard.lit).toBe(yours.places)
    expect(aboard.captain).toBe(true)
  })

  it('give you one near the bow, and take it back when you leave', () => {
    const yours = seat('you', 1)
    const seats = [...crew(40), yours]
    const aboard = new Aboard()
    aboard.moveTo('ship')
    aboard.follow(seats, 'you', 0, null)
    const [x, y] = aboard.dawnFrom(true)
    expect(Math.hypot(x - 856, y - 92)).toBeLessThan(20)
    const lit = aboard.lit
    yours.out = { at: 1 }
    aboard.follow(seats, 'you', 0, null)
    expect(aboard.lit).toBe(lit - 1)
    expect(aboard.dawnFrom(true)).toEqual(aboard.dawnFrom(false))
  })

  it('fit into the buffer with a full ship and everybody on the water', () => {
    const seats = crew(PLACES)
    const aboard = new Aboard()
    aboard.moveTo('ship')
    aboard.follow(seats, null, 0, null)
    const water: Water = { lens: { eye: [0, 130, 900], heading: 0, focal: 900, cx: 700, horizon: 400 }, width: 1440, pier: [1100, 300] }
    for (const s of seats) s.out = { at: 1 }
    aboard.follow(seats, null, 1, { water, stays: true })
    aboard.captainLeaves(1, { water })
    aboard.update(40, 40, 0)
    expect(aboard.lit).toBe(0)
    expect(aboard.count).toBeGreaterThan(PLACES)
    expect(aboard.data.length).toBeGreaterThanOrEqual(aboard.count * PANE_STRIDE)
    expect([...aboard.data.subarray(0, aboard.count * PANE_STRIDE)].every(Number.isFinite)).toBe(true)
  })
})
