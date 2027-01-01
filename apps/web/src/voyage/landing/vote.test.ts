import { afterEach, describe, expect, it, vi } from 'vitest'
import { CLOSES, keepBallot, pollAt, readBallot } from './vote'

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
    expect(new Date(CLOSES).toISOString()).toBe('2027-01-07T23:59:59.000Z')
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

describe('what the visitor did about the vote', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is kept in this browser until it is taken back', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => kept.get(key) ?? null,
        setItem: (key: string, value: string) => void kept.set(key, value),
        removeItem: (key: string) => void kept.delete(key),
      },
    })
    expect(readBallot()).toBe('none')
    keepBallot('asked')
    expect(readBallot()).toBe('asked')
    keepBallot('cast')
    expect(readBallot()).toBe('cast')
    keepBallot('none')
    expect(kept.size).toBe(0)
  })

  it('is nothing yet where there is no storage', () => {
    expect(() => keepBallot('cast')).not.toThrow()
    expect(readBallot()).toBe('none')
  })
})
