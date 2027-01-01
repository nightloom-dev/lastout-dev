import { describe, expect, it } from 'vitest'
import { day, hour } from '../words'
import type { SceneCandle } from './scene'
import { footOf, paintWake, rangeOf, yOf, type WakeShot } from './wake'

const MINUTE = 60_000
const START = new Date(2026, 11, 31, 12, 0).getTime()
const box = { x0: 0, x1: 500, top: 20, bottom: 220, step: 5 }

const candles: SceneCandle[] = Array.from({ length: 60 }, (_, i) => ({ t: START + i * MINUTE, o: 10, h: 12, l: 9, c: 11 }))

const shot = (over: Partial<WakeShot> = {}): WakeShot => ({
  width: 700,
  height: 300,
  dpr: 1,
  box,
  candles,
  frame: MINUTE,
  scale: [8, 13],
  price: 11,
  paid: 10,
  lockedAt: START + 30 * MINUTE,
  autoHornAt: START + 180 * MINUTE,
  hornAt: null,
  headstart: 60,
  seats: [],
  you: null,
  sun: [0, 0, 0],
  water: 100,
  crew: true,
  hover: null,
  ...over,
})

/** A canvas that only writes down what it was asked to say. */
function words(s: WakeShot): string[] {
  const said: string[] = []
  const ctx = new Proxy(
    {},
    {
      get: (_, key) => {
        if (key === 'fillText') return (text: string) => said.push(text)
        if (key === 'measureText') return (text: string) => ({ width: text.length * 7 })
        return () => undefined
      },
      set: () => true,
    },
  ) as CanvasRenderingContext2D
  paintWake(ctx, s)
  return said
}

describe('the scale of the wake', () => {
  it('puts the lowest price at the bottom of the box and the highest at the top', () => {
    expect(yOf({ box, scale: [8, 13] }, 8)).toBe(220)
    expect(yOf({ box, scale: [8, 13] }, 13)).toBe(20)
    expect(yOf({ box, scale: [8, 13] }, 10.5)).toBe(120)
  })

  it('holds every candle and every price that has to be seen, with a little air', () => {
    const [lo, hi] = rangeOf(candles, [7, 14])
    expect(lo).toBeCloseTo(7 - 7 * 0.04)
    expect(hi).toBeCloseTo(14 + 7 * 0.04)
  })

  it('has height even when the price never moved', () => {
    const [lo, hi] = rangeOf([{ t: START, o: 5, h: 5, l: 5, c: 5 }], [])
    expect(lo).toBeLessThan(5)
    expect(hi).toBeGreaterThan(5)
  })

  it('leaves room under the candles for the crew only when there is one to draw', () => {
    expect(footOf(true)).toBeGreaterThan(footOf(false))
  })
})

describe('the words under the wake', () => {
  it('name the lock and the hour of the auto-horn before the horn', () => {
    const said = words(shot())
    expect(said).toContain(`Locked ${hour(START + 30 * MINUTE)}`)
    expect(said).toContain(`Auto-horn ${hour(START + 180 * MINUTE)}`)
  })

  it('name the horn once it has sounded, and no auto-horn', () => {
    const said = words(shot({ hornAt: START + 50 * MINUTE }))
    expect(said).toContain(`Horn ${hour(START + 50 * MINUTE)}`)
    expect(said.some((text) => text.startsWith('Auto-horn'))).toBe(false)
  })

  it('give dates where a candle is an hour long or more', () => {
    const hours = candles.map((c, i) => ({ ...c, t: START + i * 60 * MINUTE }))
    expect(words(shot({ candles: hours, frame: 60 * MINUTE, lockedAt: hours[30]!.t }))).toContain(`Locked ${day(hours[30]!.t)}`)
  })

  it('say nothing about a lock on a token without a ship', () => {
    expect(words(shot({ paid: null })).some((text) => text.startsWith('Locked'))).toBe(false)
  })

  it('say nothing without candles', () => {
    expect(words(shot({ candles: [] }))).toEqual([])
  })
})
