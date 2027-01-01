import { describe, expect, it } from 'vitest'
import { MAX_DRIFT } from '../src/engine/pattern'
import { LOOSE, TUGS } from '../src/screens/system/story'
import { BLAST, BREAK, glideTo, PULL, RUN, slamTo, STOP } from '../src/stage/pace'
import { easeInOut, linear, punch, slam, Tweener } from '../src/stage/tween'

/** A stripe pair passing a point is one flash. WCAG 2.3.1 allows three in any second. */
describe('flicker', () => {
  it('stays under three a second while the stripes run', () => {
    for (const speed of Object.values(RUN)) expect(speed * MAX_DRIFT).toBeLessThan(3)
  })

  it('stays under three in the second when they stop, wherever they were', () => {
    const seconds = (STOP.ms / 1000) * STOP.brisk
    for (let phase = 0; phase < 1; phase += 0.01) {
      const turns = glideTo(phase) - phase + RUN.first * (1 - seconds)
      expect(turns * MAX_DRIFT).toBeLessThan(3)
    }
  })

  it('stays under three when the hull shuts on the captain', () => {
    const pulled = (RUN.betrayal * PULL) / 1000
    const turns = pulled + Math.abs(slamTo(pulled) - pulled)
    expect(turns * MAX_DRIFT).toBeLessThan(3)
  })

  it('stays under three when night runs out of the horn, and when day comes back', () => {
    // So many rings pass a point, and then one more that stays.
    for (const { seconds, turns } of [BLAST, BREAK]) {
      expect(seconds).toBeGreaterThan(1)
      expect(turns + 1).toBeLessThan(3)
    }
  })

  it('stays under three when the captain pulls on the ship of the System page', () => {
    // Stripes run only as far as the paint has come off: paintScene takes one times the other.
    const run = (pull: number) => pull * LOOSE * pull
    let [turns, before] = [0, 0]
    for (const [pull] of [...TUGS, [0]]) {
      turns += Math.abs(run(pull) - before)
      before = run(pull)
    }
    expect(turns * MAX_DRIFT).toBeLessThan(3)
  })
})

describe('the tweener', () => {
  it('runs from where the value is, after its delay', async () => {
    const v = { a: 0 }
    const t = new Tweener(v)
    const done = t.to({ a: 10 }, 100, linear, 50)
    t.tick(20)
    expect(v.a).toBe(0)
    v.a = 2
    t.tick(50)
    t.tick(100)
    expect(v.a).toBeCloseTo(6)
    t.tick(150)
    expect(v.a).toBe(10)
    await done
    expect(t.busy).toBe(false)
  })

  it('gives a value to the latest call and lets the earlier one go', async () => {
    const v = { a: 0 }
    const t = new Tweener(v)
    const first = t.to({ a: 10 }, 100, linear)
    void t.to({ a: -1 }, 100, linear)
    await first
    t.tick(0)
    t.tick(100)
    expect(v.a).toBe(-1)
  })

  it('starts and ends where it should', () => {
    expect(easeInOut(0)).toBe(0)
    expect(easeInOut(1)).toBe(1)
    expect(slam(1)).toBeCloseTo(1, 2)
    expect(punch(0)).toBeCloseTo(0)
    expect(punch(1)).toBeCloseTo(1, 2)
  })

  it('draws back before it goes, without a jump on the way', () => {
    const way = Array.from({ length: 1001 }, (_, i) => punch(i / 1000))
    expect(Math.min(...way)).toBeCloseTo(-0.055, 3)
    expect(Math.max(...way)).toBeLessThan(1.05)
    for (let i = 1; i < way.length; i++) expect(Math.abs(way[i] - way[i - 1])).toBeLessThan(0.01)
  })
})
