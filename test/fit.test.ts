import { describe, expect, it } from 'vitest'
import { CAP, fitBlock, type Ruler } from '../src/ui/fit'

/** Letters of one width, half an em at their narrowest and three times that at their widest. */
const ruler: Ruler = (text, stretch) => text.length * (0.25 + ((stretch - 50) / 100) * 0.5)

const splits = [
  ['COPY A TRADER', 'WHO CAN’T SELL', 'BEFORE YOU.'],
  ['COPY A', 'TRADER WHO', 'CAN’T SELL', 'BEFORE YOU.'],
]

describe('a headline', () => {
  for (const width of [288, 358, 554, 700, 1392]) {
    for (const height of [110, 220, 420, Infinity]) {
      for (const choose of ['cover', 'letters'] as const) {
        it(`stays inside ${width} by ${height}, ${choose}`, () => {
          const gap = 8
          const block = fitBlock(ruler, splits, { width, height, gap }, choose)
          block.lines.forEach((line, i) => expect(ruler(line, block.stretch[i]) * block.size).toBeLessThanOrEqual(width + 0.01))
          const tall = block.lines.length * block.size * CAP + (block.lines.length - 1) * gap
          expect(tall).toBeLessThanOrEqual(height + 0.01)
        })
      }
    }
  }

  it('ends every line at the same edge when the letters can reach it', () => {
    const block = fitBlock(ruler, splits, { width: 554, height: 420, gap: 8 }, 'letters')
    block.lines.forEach((line, i) => expect(ruler(line, block.stretch[i]) * block.size).toBeCloseTo(554, 0))
  })

  it('breaks into more lines where there is more height', () => {
    expect(fitBlock(ruler, splits, { width: 554, height: 150, gap: 8 }, 'letters').lines).toHaveLength(3)
    expect(fitBlock(ruler, splits, { width: 554, height: Infinity, gap: 8 }, 'letters').lines).toHaveLength(4)
  })
})
