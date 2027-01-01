import { describe, expect, it } from 'vitest'
import { actAt, CUT, DAWN, HEADSTART, HORN, leftAt, Scene, standAt, SWAP, ticks, type Act } from './cues'
import { BLAST, BREAK } from '../../../shared/dazzle/stage/pace'

const SCREEN = 900
/** A scene that holds the screen for 1000 px. */
const PART = { top: 2000, height: SCREEN + 1000 }
const at = (y: number, early = 0) => standAt(y, PART, SCREEN, early)

/** Somebody stands at y and watches. */
function watch(scene: Scene, y: number, seconds: number) {
  for (let n = Math.round(seconds * 60); n > 0; n--) scene.step(1 / 60, at(y))
}

describe('where the visitor is', () => {
  it('has a scene ahead until its first pixel shows, and behind once its last one is gone', () => {
    expect(at(1100).away).toBe('ahead')
    expect(at(1101).away).toBeNull()
    expect(at(3899).away).toBeNull()
    expect(at(3900).away).toBe('behind')
  })

  it('calls it whole when it fills the screen, or nearly', () => {
    expect(at(1999).whole).toBe(false)
    expect(at(2000).whole).toBe(true)
    expect(at(1900, 0.12).whole).toBe(true)
    expect(at(1880, 0.12).whole).toBe(false)
  })

  it('knows how much of its stay has been scrolled by', () => {
    expect(at(2000).held).toBe(0)
    expect(at(2500).held).toBe(0.5)
    expect(at(3000).held).toBe(1)
  })
})

describe('a scene with a time of its own', () => {
  const scene = () => new Scene(1.5, 2.5)

  it('waits to be looked at, then plays to its end without a hand on the wheel', () => {
    const s = scene()
    watch(s, 2000, 1.4)
    expect(s.started).toBe(false)
    watch(s, 2000, 0.2)
    expect(s.playing).toBe(true)
    watch(s, 2000, 5)
    expect(s.t).toBe(s.end)
    expect(s.share).toBe(1)
  })

  it('does not begin while only part of it is on the screen', () => {
    const s = scene()
    watch(s, 1900, 10)
    expect(s.started).toBe(false)
    expect(s.t).toBe(0)
  })

  it('begins at once for somebody who scrolls on', () => {
    const s = scene()
    watch(s, 2000, 0.1)
    watch(s, 2310, 1 / 60)
    expect(s.started).toBe(true)
    expect(s.share).toBe(0)
  })

  it('goes on when the visitor moves back and forth, and never backwards', () => {
    const s = scene()
    watch(s, 2000, 1.6)
    let last = s.t
    for (const y of [2600, 1500, 2100, 3500, 1200]) {
      watch(s, y, 0.05)
      expect(s.t).toBeGreaterThan(last)
      last = s.t
    }
  })

  it('has not happened yet seen from above, and is over seen from below', () => {
    const s = scene()
    watch(s, 2000, 2)
    watch(s, 1000, 1 / 60)
    expect(s.t).toBe(0)
    watch(s, 4000, 1 / 60)
    expect(s.t).toBe(s.end)
    // Back from below it stays over for as long as it can be seen.
    watch(s, 2100, 3)
    expect(s.t).toBe(s.end)
  })

  it('is started by the hand alone where nothing may move by itself', () => {
    const s = scene()
    for (let n = 0; n < 600; n++) s.step(0, at(2000))
    expect(s.started).toBe(false)
    s.step(0, at(2310))
    expect(s.started).toBe(true)
  })

  it('takes a second or two, not more', () => {
    for (const { wait, takes } of [SWAP, CUT]) {
      expect(wait).toBeLessThanOrEqual(1.5)
      expect(takes).toBeLessThanOrEqual(2)
    }
  })
})

describe('the horn', () => {
  it('goes from act to act and ends with nobody aboard', () => {
    const seen: Act[] = []
    for (let t = 0; t <= HORN.out; t += 0.01) if (seen.at(-1) !== actAt(t)) seen.push(actAt(t))
    seen.push(actAt(HORN.out))
    expect([...new Set(seen)]).toEqual(['day', 'dusk', 'headstart', 'alone', 'out'])
  })

  it('is dark before the clock starts, and 0:00 before the captain may go', () => {
    expect(HORN.go).toBeCloseTo(HORN.blast + BLAST.seconds)
    expect(HORN.alone).toBeGreaterThan(HORN.zero)
    expect(HORN.leaves).toBeGreaterThan(HORN.alone)
    expect(HORN.out).toBeGreaterThan(HORN.leaves)
  })

  it('shows the whole headstart in about ten seconds', () => {
    expect(HORN.zero - HORN.go).toBeCloseTo(10)
    expect(leftAt(0)).toBe(HEADSTART)
    expect(leftAt(1)).toBe(0)
    for (let k = 0; k < 1; k += 0.01) expect(leftAt(k + 0.01)).toBeLessThan(leftAt(k))
  })

  it('counts by tens, then every one of the last ten', () => {
    const says: number[] = []
    for (let k = 0; k <= 1000; k++) {
      const now = ticks(leftAt(k / 1000))
      if (says.at(-1) !== now) says.push(now)
    }
    expect(says).toEqual([120, 110, 100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
  })

  it('never says less than is left', () => {
    for (let k = 0; k <= 1; k += 0.003) expect(ticks(leftAt(k))).toBeGreaterThanOrEqual(leftAt(k) - 1e-6)
  })

  it('has digits that change slower than they could flash', () => {
    // Two changes make one flash, and three flashes a second are the limit.
    const seconds = HORN.zero - HORN.go
    let last = -1
    let changed = -1
    for (let t = 0; t <= seconds; t += 0.001) {
      const now = ticks(leftAt(t / seconds))
      if (now === last) continue
      if (changed > 0) expect(t - changed).toBeGreaterThan(1 / 6)
      last = now
      changed = t
    }
  })
})

describe('the day a vote brings', () => {
  it('starts in the visitor’s window, and the sun is the last to come', () => {
    expect(DAWN.window[1]).toBeLessThanOrEqual(DAWN.light[0])
    expect(DAWN.light[1] - DAWN.light[0]).toBeCloseTo(BREAK.seconds)
    expect(DAWN.home[0]).toBeGreaterThan(DAWN.light[0])
    expect(DAWN.captain).toBeGreaterThan(DAWN.home[1])
    expect(DAWN.end).toBeGreaterThanOrEqual(Math.max(DAWN.captain, DAWN.sun[1]))
  })
})
