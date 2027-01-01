import { describe, expect, it } from 'vitest'
import { PLACES } from '../src/data/voyage'
import { describe as inWords, dialAt, FULL, LENGTH, PARTS, toldAt } from '../src/screens/system/story'

const steps = Array.from({ length: 501 }, (_, i) => i / 500)

describe('one voyage on the dial of the System page', () => {
  it('has its parts in order, and every handle inside its own part', () => {
    PARTS.forEach((p, i) => {
      if (i) expect(p.from).toBeGreaterThan(PARTS[i - 1].from)
      expect(toldAt(p.at, 420).part).toBe(p)
      expect(toldAt(p.from, 420).part).toBe(p)
      for (const lines of p.splits) expect(lines.join(' ')).toBe(p.title.toUpperCase())
    })
  })

  it('takes nobody aboard before the lock is shut, and nobody after the horn', () => {
    let before = 0
    for (const v of steps) {
      const t = toldAt(v, 420)
      if (!t.locked) expect(t).toMatchObject({ aboard: 0, dark: false, you: false })
      if (t.part.moment === 'lock') expect(t.aboard).toBe(0)
      if (t.dark) expect(t.fill).toBeLessThanOrEqual(before)
      before = t.fill
    }
    expect(toldAt(0.6, 420).aboard).toBe(Math.round(FULL * PLACES))
  })

  it('lets the captain go only when nobody else is aboard and the time is up', () => {
    for (const v of steps) {
      const t = toldAt(v, 420)
      if (t.forsaken) expect(t).toMatchObject({ aboard: 0, left: 0, you: false, dark: true })
    }
    expect(toldAt(1, 420).forsaken).toBe(true)
  })

  it('lets you go before the crew', () => {
    const gone = steps.find((v) => v > 0.6 && !toldAt(v, 420).you)!
    expect(toldAt(gone, 420).aboard).toBeGreaterThan(PLACES * FULL * 0.8)
  })

  it('says what the picture shows', () => {
    expect(toldAt(0, 420).says).toBe('nothing is locked')
    expect(toldAt(0.2, 420).says).toBe('$420 locked')
    expect(toldAt(0.6, 420).says).toBe(`2:00 to leave, ${Math.round(FULL * PLACES)} aboard`)
    expect(toldAt(1, 420).says).toBe('the captain is off')
    for (const v of steps) expect(inWords(toldAt(v, 420))).not.toMatch(/undefined|NaN/)
  })

  it('turns itself from one end to the other and never back', () => {
    expect(dialAt(0)).toBe(0)
    expect(dialAt(LENGTH)).toBe(1)
    let before = 0
    for (let s = 0; s <= LENGTH + 1; s += 0.05) {
      const v = dialAt(s)
      expect(v).toBeGreaterThanOrEqual(before)
      before = v
    }
  })
})
