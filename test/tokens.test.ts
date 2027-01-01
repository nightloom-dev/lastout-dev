import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { contrast, PAINT, type PaintName } from '../src/engine/paints'

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8')
const token = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1].toUpperCase()

describe('tokens', () => {
  it('exist wherever a style asks for one', () => {
    const src = fileURLToPath(new URL('../src/', import.meta.url))
    const read = (pattern: string) => globSync(pattern, { cwd: src }).map((f) => readFileSync(src + f, 'utf8')).join('\n')
    const styles = read('**/*.css')
    const code = read('**/*.{ts,tsx}')
    const asked = new Set([...styles.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]))
    const missing = [...asked].filter((name) => !new RegExp(`${name}\\s*[:{]`).test(styles) && !code.includes(`'${name}'`))
    expect(missing).toEqual([])
  })

  it('are the same paints in the interface and in the engine', () => {
    for (const [name, hex] of Object.entries(PAINT)) {
      const kebab = name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
      expect(token(kebab), kebab).toBe(hex.toUpperCase())
    }
  })

  // Every pair the interface sets text in. Keep this list in step with docs/design-system.md.
  const pairs: [PaintName, PaintName][] = [
    ['ink', 'fog'],
    ['ink', 'white'],
    ['ink', 'pink'],
    ['ink', 'blush'],
    ['ink', 'lamp'],
    ['ink', 'yours'],
    ['white', 'ink'],
    ['white', 'blue'],
    ['white', 'red'],
    ['white', 'night'],
    ['white', 'hullNight'],
    ['white', 'glass'],
    ['fog', 'night'],
    ['fog', 'glass'],
    ['yours', 'night'],
  ]
  it.each(pairs)('%s on %s can be read', (text, ground) => {
    expect(contrast(PAINT[text], PAINT[ground])).toBeGreaterThanOrEqual(4.5)
  })

  it('keeps secondary text readable too', () => {
    const soft = token('ink-soft')!
    expect(contrast(soft, PAINT.fog)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(soft, PAINT.white)).toBeGreaterThanOrEqual(4.5)
    // A button that cannot be pressed: white words over stripes of ink and soft ink.
    expect(contrast(PAINT.white, soft)).toBeGreaterThanOrEqual(4.5)
  })

  it('knows that red letters on fog would be too faint, which is why red is a slab', () => {
    expect(contrast(PAINT.red, PAINT.fog)).toBeLessThan(4.5)
  })
})
