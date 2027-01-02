import { describe, expect, it } from 'vitest'
import { day, hour } from '../words'
import { listening } from './canvas.fixture'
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

/** What the wake says. */
function words(s: WakeShot): string[] {
  const { ctx, said } = listening()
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

describe('the hours under the wake', () => {
  /** The words of the chart that lie on the words before them. */
  function crowded(s: WakeShot): string[] {
    const { ctx, said, spans } = listening()
    paintWake(ctx, s)
    return said.filter((_, i) => spans.slice(0, i).some(([a, b]) => spans[i]![0] < b && spans[i]![1] > a))
  }
  const marks = (s: WakeShot) => words(s).filter((text) => /^\d\d:\d\d$/.test(text))
  const wideBox = { ...box, step: 7 }
  /** An hour of one-minute candles while a candle of the chart is five minutes long: several fall into one step of the marks. */
  const short = { box: wideBox, frame: 5 * MINUTE, lockedAt: START + 150 * MINUTE, autoHornAt: START + 180 * MINUTE, width: 700 }

  it('are written once for each step, however many candles fall into it', () => {
    expect(marks(shot({ ...short, paid: null }))).toEqual([hour(START)])
  })

  it('never lie on each other or on the plates, on a short voyage and on a long one', () => {
    expect(crowded(shot(short))).toEqual([])
    const long = candles.map((c, i) => ({ ...c, t: START + i * 5 * MINUTE }))
    expect(crowded(shot({ candles: long, box: wideBox, frame: 5 * MINUTE, lockedAt: long[20]!.t, autoHornAt: START + 1440 * MINUTE }))).toEqual([])
  })

  it.each([20, 35, 60])('never lie on each other when a trade comes only every %i minutes', (gap) => {
    const sparse = Array.from({ length: 24 }, (_, i) => ({ ...candles[0]!, t: START + i * gap * MINUTE }))
    const s = shot({ candles: sparse, box: wideBox, frame: 5 * MINUTE, paid: null })
    expect(marks(s).length).toBeGreaterThan(1)
    expect(crowded(s)).toEqual([])
  })

  it('step far enough apart to be read', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ ...candles[0]!, t: START + i * 5 * MINUTE }))
    const { ctx, said, spans } = listening()
    paintWake(ctx, shot({ candles: many, box: { ...box, x1: 600, step: 10 }, frame: 5 * MINUTE, paid: null }))
    const lefts = spans.map(([left]) => left)
    expect(said.length).toBeGreaterThan(2)
    expect(lefts.slice(1).every((left, i) => left - lefts[i]! >= 78)).toBe(true)
  })

  it('keep their step across a hole in the candles', () => {
    const holed = candles.filter((_, i) => i < 14 || i > 16)
    expect(marks(shot({ candles: holed, box: wideBox, paid: null }))).toContain(hour(START + 17 * MINUTE))
  })
})
