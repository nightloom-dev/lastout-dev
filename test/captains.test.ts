import { describe, expect, it } from 'vitest'
import { DEMO_WALLET, GENESIS } from '../src/data/demo'
import { Harbour } from '../src/data/harbour'
import { mayBoard } from '../src/data/verdict'
import { factsOf, stakeOf } from '../src/data/voyage'
import { bestOf, captainOf, captainsOf, ENOUGH, ORDERS } from '../src/screens/captains/crew'

const NOW = Date.UTC(2026, 11, 31, 12)

describe('captains', () => {
  const harbour = new Harbour(NOW)

  it('are ranked only when they have sailed enough', () => {
    for (const { id } of ORDERS) {
      const all = captainsOf(harbour, id)
      expect(all.map((c) => c.who).sort()).toEqual([DEMO_WALLET, GENESIS].sort())
      if (id === 'locked') continue
      const fresh = all.map((c) => c.past.length < ENOUGH)
      expect(fresh.indexOf(true)).toBeGreaterThan(fresh.lastIndexOf(false))
    }
  })

  it('are ordered by the money they have locked when that is asked for', () => {
    const locked = captainsOf(harbour, 'locked').map((c) => c.locked)
    expect(locked).toEqual([...locked].sort((a, b) => b - a))
    expect(captainOf(harbour, GENESIS)!.locked).toBe(harbour.atSea.filter((v) => v.captain === GENESIS).reduce((sum, v) => sum + stakeOf(v), 0))
  })

  it('are led to by the ship of theirs that is best to board', () => {
    const best = bestOf(captainOf(harbour, GENESIS)!, NOW)!
    expect(best.symbol).toBe('WIF')
    expect(mayBoard(factsOf(best, NOW).gate)).toBe(true)
  })

  it('are not made up when nobody knows them', () => {
    expect(captainOf(harbour, '@nobody')).toBeNull()
  })
})
