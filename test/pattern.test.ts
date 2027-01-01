import { describe, expect, it } from 'vitest'
import { demoAddress } from '../src/data/demo'
import { HULL_PAINTS } from '../src/engine/paints'
import { MAX_BANDS, MAX_CUTS, MAX_DRIFT, patternFrom, pennant, SCHOOLS } from '../src/engine/pattern'

const addresses = Array.from({ length: 400 }, (_, i) => demoAddress(`test/${i}`))

describe('the paint scheme', () => {
  it('is the same for the same address, every time', () => {
    for (const a of addresses.slice(0, 40)) expect(patternFrom(a)).toEqual(patternFrom(a))
  })

  it('differs from address to address', () => {
    const seen = new Set(addresses.map((a) => JSON.stringify(patternFrom(a).cuts)))
    expect(seen.size).toBe(addresses.length)
  })

  it('never matches on the two sides of one ship, but keeps one hand', () => {
    for (const a of addresses) {
      const port = patternFrom(a, 'port')
      const starboard = patternFrom(a, 'starboard')
      expect(port.school).toBe(starboard.school)
      expect(port.cuts).not.toEqual(starboard.cuts)
    }
  })

  it('uses every school', () => {
    expect(new Set(addresses.map((a) => patternFrom(a).school))).toEqual(new Set(SCHOOLS))
  })

  it('fits the shader', () => {
    for (const a of addresses) {
      const p = patternFrom(a)
      expect(p.cuts.length).toBeLessThanOrEqual(MAX_CUTS)
      expect(p.zones.length).toBe(p.cuts.length + 1)
      expect(p.bands.length).toBeLessThanOrEqual(MAX_BANDS)
    }
  })

  it('lands back on itself after a whole turn of the phase', () => {
    for (const z of addresses.flatMap((a) => patternFrom(a).zones)) {
      expect(Number.isInteger(z.drift)).toBe(true)
      expect(Math.abs(z.drift)).toBeGreaterThanOrEqual(1)
      expect(Math.abs(z.drift)).toBeLessThanOrEqual(MAX_DRIFT)
    }
  })

  it('has no red on a hull and never paints a stripe onto itself', () => {
    for (const z of addresses.flatMap((a) => patternFrom(a).zones)) {
      expect(z.a).toBeLessThan(HULL_PAINTS.length)
      expect(z.b).toBeLessThan(HULL_PAINTS.length)
      expect(z.a).not.toBe(z.b)
    }
  })

  it('takes the mark on the bow from the address', () => {
    expect(pennant('UqFYiXBN')).toBe('UQFY')
  })
})
