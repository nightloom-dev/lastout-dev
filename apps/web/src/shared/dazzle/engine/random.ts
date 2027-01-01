/**
 * Seeded randomness. The same address must always paint the same ship,
 * on every device, so nothing in the engine may call Math.random().
 */

/** 128-bit string hash (cyrb128). Good avalanche, no dependencies. */
function hash128(text: string): [number, number, number, number] {
  let h1 = 1779033703
  let h2 = 3144134277
  let h3 = 1013904242
  let h4 = 2773480762
  for (let i = 0; i < text.length; i++) {
    const k = text.charCodeAt(i)
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067)
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233)
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213)
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179)
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067)
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233)
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213)
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179)
  h1 ^= h2 ^ h3 ^ h4
  return [h1 >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0]
}

export interface Rng {
  /** Uniform in [0, 1). */
  (): number
  range(min: number, max: number): number
  int(min: number, max: number): number
  sign(): 1 | -1
  chance(p: number): boolean
  pick<T>(items: readonly T[]): T
  shuffle<T>(items: readonly T[]): T[]
}

/** sfc32 generator seeded from a string. */
export function rngFrom(text: string): Rng {
  let [a, b, c, d] = hash128(text)
  const next = () => {
    a |= 0
    b |= 0
    c |= 0
    d |= 0
    const t = (((a + b) | 0) + d) | 0
    d = (d + 1) | 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) | 0
    c = (c << 21) | (c >>> 11)
    c = (c + t) | 0
    return (t >>> 0) / 4294967296
  }
  for (let i = 0; i < 12; i++) next()

  const rng = next as Rng
  rng.range = (min, max) => min + (max - min) * next()
  rng.int = (min, max) => Math.floor(min + (max - min + 1) * next())
  rng.sign = () => (next() < 0.5 ? -1 : 1)
  rng.chance = (p) => next() < p
  rng.pick = (items) => items[Math.floor(next() * items.length)]!
  rng.shuffle = (items) => {
    const out = items.slice()
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1))
      ;[out[i], out[j]] = [out[j]!, out[i]!]
    }
    return out
  }
  return rng
}
