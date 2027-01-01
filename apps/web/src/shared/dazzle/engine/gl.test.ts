import { describe, expect, it } from 'vitest'
import { PAINTS, sendPattern } from './gl'
import { FIELD, MAX_BANDS, MAX_CUTS, MAX_ZONES, type Pattern, patternFrom } from './pattern'

/** A context that records what reaches each uniform. */
function upload(pattern: Pattern) {
  const sent = new Map<string, number | Float32Array>()
  const keep = (name: string, value: number | Float32Array) => sent.set(name, value)
  const gl = { uniform1i: keep, uniform3fv: keep, uniform4fv: keep } as unknown as WebGL2RenderingContext
  sendPattern(gl, { id: {}, at: (name) => name }, pattern)
  return sent
}

describe('sendPattern', () => {
  const pattern = patternFrom('Fixture1111111111111111111111111111111111111', 'starboard')

  it('lays a scheme out the way the shader reads it', () => {
    const sent = upload(pattern)
    const vec4 = (name: string, i: number) => Array.from((sent.get(name) as Float32Array).slice(i * 4, i * 4 + 4))
    const floats = (...values: number[]) => Array.from(new Float32Array(values))

    expect(sent.get('uCutCount')).toBe(pattern.cuts.length)
    expect(sent.get('uBandCount')).toBe(pattern.bands.length)
    expect(sent.get('uPaint')).toBe(PAINTS)
    pattern.cuts.forEach((c, i) => expect(vec4('uCut', i)).toEqual(floats(c.at, c.slope, c.bend, c.wobble)))
    pattern.zones.forEach((z, i) => {
      expect(vec4('uZoneA', i)).toEqual(floats(FIELD[z.field], z.angle, z.period, z.duty))
      expect(vec4('uZoneB', i)).toEqual(floats(z.a, z.b, z.drift, z.taper))
      expect(vec4('uZoneC', i)).toEqual(floats(z.ox, z.oy, z.e1, z.e2))
    })
    pattern.bands.forEach((b, i) => {
      expect(vec4('uBandA', i)).toEqual(floats(b.x, b.y, b.angle, b.half))
      expect(vec4('uBandB', i)).toEqual(floats(b.bend, b.shift, 0, 0))
    })
  })

  it('fills the shader arrays to their declared length', () => {
    const sent = upload(pattern)
    expect(sent.get('uCut')).toHaveLength(MAX_CUTS * 4)
    for (const name of ['uZoneA', 'uZoneB', 'uZoneC']) expect(sent.get(name)).toHaveLength(MAX_ZONES * 4)
    for (const name of ['uBandA', 'uBandB']) expect(sent.get(name)).toHaveLength(MAX_BANDS * 4)
  })
})
