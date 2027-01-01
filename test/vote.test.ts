import { describe, expect, it } from 'vitest'
import { cameFromList, CLOSES, pollAt } from '../src/data/vote'

const HOUR = 3_600_000
const before = (hours: number) => pollAt(CLOSES - hours * HOUR)

describe('the poll', () => {
  it('counts in days, then hours, then minutes, and never says none are left while it is open', () => {
    expect(before(7 * 24 + 5).left).toBe('7 days')
    expect(before(48).left).toBe('2 days')
    expect(before(47.9).left).toBe('47 hours')
    expect(before(2).left).toBe('2 hours')
    expect(before(1.5).left).toBe('90 minutes')
    expect(before(1 / 60).left).toBe('1 minute')
    expect(pollAt(CLOSES - 1).left).toBe('1 minute')
  })

  it('shuts at the second it closes', () => {
    expect(pollAt(CLOSES - 1).open).toBe(true)
    expect(pollAt(CLOSES).open).toBe(false)
    expect(pollAt(CLOSES + HOUR)).toEqual({ open: false, left: '', share: 0 })
  })

  it('gives the letters less room as the last week goes by', () => {
    expect(before(30 * 24).share).toBe(1)
    expect(before(84).share).toBeCloseTo(0.5)
    expect(pollAt(CLOSES - 1).share).toBeCloseTo(0)
  })
})

describe('where a visitor came from', () => {
  it('is only known when our link in the list says so', () => {
    expect(cameFromList('?from=list')).toBe(true)
    expect(cameFromList('?a=1&from=list')).toBe(true)
    expect(cameFromList('')).toBe(false)
    expect(cameFromList('?from=lists')).toBe(false)
  })
})
