import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_WALLET } from '../src/data/demo'
import { Harbour, stillFresh } from '../src/data/harbour'
import { mayBoard } from '../src/data/verdict'
import { factsOf, hornEnds, positionOf } from '../src/data/voyage'
import { ALLOWANCE } from '../src/data/world'
import { fakeBrowser } from './browser'

const NOW = Date.UTC(2026, 11, 31, 12)
const MINUTE = 60_000
const YOU = 'You1111111111111111111111111111111111111111'

beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ['Date'] }))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the sea a browser remembers', () => {
  it('is the same after a reload: the ship, the price and the money', () => {
    fakeBrowser()
    const before = new Harbour(NOW)
    before.greet(YOU)
    const { address } = before.flagship
    expect(before.does({ do: 'board', ship: address, usd: 25 }, NOW + 5000)).toBe(true)
    before.tick(NOW + 90_000)

    vi.setSystemTime(NOW + 90_000)
    const after = new Harbour()
    after.recall()
    after.greet(YOU)
    expect(after.purse).toEqual(before.purse)
    expect(positionOf(after.world.ship(address)!, YOU)).toEqual(positionOf(before.world.ship(address)!, YOU))
    expect(after.world.ship(address)!.market.price).toBe(before.world.ship(address)!.market.price)
  })

  it('starts over when nobody touched it for a while, and much later when somebody traded', () => {
    const calm = { v: 1 as const, epoch: NOW, log: [{ do: 'hello' as const, who: YOU, at: NOW }] }
    expect(stillFresh(calm, NOW + 19 * MINUTE)).toBe(true)
    expect(stillFresh(calm, NOW + 21 * MINUTE)).toBe(false)
    const touched = { ...calm, log: [{ do: 'board' as const, ship: 'x', usd: 5, who: YOU, at: NOW + 10 * MINUTE }] }
    expect(stillFresh(touched, NOW + 100 * MINUTE)).toBe(true)
    expect(stillFresh(touched, NOW + 191 * MINUTE)).toBe(false)
    expect(stillFresh(calm, NOW - 1)).toBe(false)
  })

  it('survives what it can’t read', () => {
    fakeBrowser({ sea: { v: 7, epoch: 'yesterday' } })
    const harbour = new Harbour(NOW)
    harbour.recall(NOW)
    expect(harbour.world.epoch).toBe(NOW)
    expect(harbour.fleet.length).toBe(5)
  })

  it('works without any storage at all', () => {
    const harbour = new Harbour(NOW)
    harbour.greet(YOU)
    expect(harbour.does({ do: 'board', ship: harbour.flagship.address, usd: 5 }, NOW + 1000)).toBe(true)
  })
})

describe('the harbour', () => {
  it('leads a guest to a ship they may board', () => {
    const harbour = new Harbour(NOW)
    expect(mayBoard(factsOf(harbour.flagship, NOW).gate)).toBe(true)
    expect(harbour.flagship.symbol).toBe('BONK')
  })

  it('never recommends the ship you are looking at, or your own', () => {
    const harbour = new Harbour(NOW)
    harbour.greet(DEMO_WALLET)
    for (const v of harbour.fleet) {
      const other = harbour.another(v.address)!
      expect(other.address).not.toBe(v.address)
      expect(other.captain).not.toBe(DEMO_WALLET)
      expect(mayBoard(factsOf(other, NOW).gate)).toBe(true)
    }
    // Cheapest against its captain first.
    expect(harbour.another(harbour.flagship.address)!.symbol).toBe('WIF')
  })

  it('knows a guest from a wallet, and one wallet from another', () => {
    const harbour = new Harbour(NOW)
    expect([harbour.purse, harbour.fees, harbour.aboard, harbour.commands]).toEqual([null, null, [], []])
    harbour.greet(DEMO_WALLET)
    expect(harbour.aboard.map((a) => a.voyage.symbol)).toEqual(['WIF'])
    expect(harbour.commands.map((v) => v.symbol)).toEqual(['GOOGL'])
    harbour.greet(YOU)
    expect(harbour.purse!.usdc).toBe(ALLOWANCE)
    expect(harbour.aboard).toEqual([])
    harbour.greet(null)
    expect(harbour.purse).toBeNull()
  })

  it('puts the ship whose horn has sounded first', () => {
    const harbour = new Harbour(NOW)
    harbour.greet(DEMO_WALLET)
    const [bonk] = harbour.fleet
    harbour.does({ do: 'board', ship: bonk.address, usd: 5 }, NOW + 1000)
    expect(harbour.aboard.map((a) => a.voyage.symbol)).toEqual(['BONK', 'WIF'])
    const wif = harbour.fleet.find((v) => v.symbol === 'WIF')!
    harbour.does({ do: 'horn', ship: wif.address }, NOW + 2000)
    expect(harbour.aboard.map((a) => a.voyage.symbol)).toEqual(['WIF', 'BONK'])
  })

  it('tells everybody who listens, and forgets what was refused', () => {
    const { read } = fakeBrowser()
    const harbour = new Harbour(NOW)
    harbour.greet(YOU)
    let heard = 0
    const stop = harbour.subscribe(() => heard++)
    expect(harbour.does({ do: 'board', ship: harbour.flagship.address, usd: 1e6 }, NOW + 1000)).toBe(false)
    expect((read('sea') as { log: unknown[] }).log).toHaveLength(1)
    harbour.tick(NOW + 2000)
    expect(heard).toBeGreaterThanOrEqual(2)
    stop()
    const before = heard
    harbour.tick(NOW + 3000)
    expect(heard).toBe(before)
  })

  it('can be started over, and the wallet stays', () => {
    fakeBrowser()
    const harbour = new Harbour(NOW)
    harbour.greet(YOU)
    const { address } = harbour.flagship
    harbour.does({ do: 'board', ship: address, usd: 5 }, NOW + 1000)
    harbour.does({ do: 'horn', ship: address }, NOW + 2000)
    harbour.tick(hornEnds(harbour.world.ship(address)!) + 5000)
    vi.setSystemTime(NOW + 20 * MINUTE)
    harbour.startOver()
    expect(harbour.me).toBe(YOU)
    expect(harbour.purse!.usdc).toBe(ALLOWANCE)
    expect(harbour.world.ship(address)!.hornAt).toBeNull()
  })
})
