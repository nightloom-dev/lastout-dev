import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { PAINT_ORDER } from './paints'
import { MAX_BANDS, MAX_CUTS, MAX_DRIFT, patternFrom, pennant, SCHOOLS } from './pattern'
import { rngFrom } from './random'

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

/** A made-up address: 44 base58 characters, the same for the same seed. */
function address(seed: string): string {
  const rng = rngFrom(`address/${seed}`)
  return Array.from({ length: 44 }, () => BASE58.charAt(rng.int(0, BASE58.length - 1))).join('')
}

const addresses = Array.from({ length: 400 }, (_, i) => address(`test/${i}`))

describe('the paint scheme', () => {
  it('is the same for the same address, every time', () => {
    for (const a of addresses.slice(0, 40)) expect(patternFrom(a)).toEqual(patternFrom(a))
  })

  it('stays exactly what it was: a ship keeps its paint between releases', () => {
    // Rounded: Math.pow differs in the last digit between JavaScript engines, far below anything a pixel shows.
    const scheme = JSON.stringify(patternFrom('7xKpGolden'), (_, v) => (typeof v === 'number' ? Number(v.toFixed(9)) : v))
    const digest = createHash('sha256').update(scheme).digest('hex')
    expect(digest).toBe('fa6c7613e599944552bd3d631e2a8faa95d2df61d9b31186f42b80ed3cbaa1ed')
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
      expect(z.a).toBeLessThan(PAINT_ORDER.indexOf('fog'))
      expect(z.b).toBeLessThan(PAINT_ORDER.indexOf('fog'))
      expect(z.a).not.toBe(z.b)
    }
  })

  it('takes the mark on the bow from the address', () => {
    expect(pennant('UqFYiXBN')).toBe('UQFY')
  })
})
