import { describe, expect, it } from 'vitest'
import { DEMO_WALLET, GENESIS } from '../src/data/demo'
import { captainCut, TRADE_FEE } from '../src/data/money'
import { mayBoard } from '../src/data/verdict'
import { factsOf, hornEnds, positionOf, stakeOf } from '../src/data/voyage'
import { ALLOWANCE, HEADSTART, LOCKED, LONGEST, slippageWith, World, type Action } from '../src/data/world'

const EPOCH = Date.UTC(2026, 11, 31, 12)
const SECOND = 1000
const MINUTE = 60 * SECOND
const YOU = 'You1111111111111111111111111111111111111111'

const at = (seconds: number) => EPOCH + seconds * SECOND
const find = (world: World, symbol: string) => world.fleet.find((v) => v.symbol === symbol)!
const fresh = () => {
  const world = new World(EPOCH)
  return { world, bonk: find(world, 'BONK'), nke: find(world, 'NKE'), googl: find(world, 'GOOGL'), jup: find(world, 'JUP') }
}
/** Everything a screen could show of a world. */
const sight = (w: World) => JSON.stringify([w.fleet.map((v) => ({ ...v, market: v.market.minutes.slice(-200) })), w.past, w.whales, w.purse(YOU), w.purse(DEMO_WALLET)])

describe('the demo world', () => {
  it('ends in the same sea whenever the same things were done, however often anybody looked', () => {
    const { bonk } = fresh()
    const log: Action[] = [
      { do: 'hello', who: YOU, at: at(3.4) },
      { do: 'board', ship: bonk.address, usd: 25, who: YOU, at: at(41.2) },
      { do: 'buy', symbol: 'SOL', usd: 100, who: YOU, at: at(60) },
      { do: 'lock', headstart: 120, length: 900, who: YOU, at: at(75.9) },
      { do: 'horn', ship: bonk.address, who: YOU, at: at(301.1) },
      { do: 'leave', ship: bonk.address, who: YOU, at: at(333.3) },
    ]
    const watched = new World(EPOCH)
    let n = 0
    for (let ms = EPOCH; ms <= at(1500); ms += 730) {
      while (n < log.length && log[n].at <= ms) expect(watched.act(log[n++])).toBe(true)
      watched.advance(ms)
    }
    watched.advance(at(1500))
    const recalled = new World(EPOCH)
    for (const action of log) recalled.act(action)
    recalled.advance(at(1500))
    expect(sight(recalled)).toBe(sight(watched))
  })

  it('keeps ships at sea for hours, and every number on them stays a number', () => {
    const world = new World(EPOCH)
    for (let m = 10; m <= 420; m += 10) {
      world.advance(EPOCH + m * MINUTE)
      const now = EPOCH + m * MINUTE
      const sea = world.fleet.filter((v) => !v.end)
      expect(sea.length, `after ${m} minutes`).toBeGreaterThanOrEqual(3)
      expect(sea.some((v) => mayBoard(factsOf(v, now).gate)), `after ${m} minutes`).toBe(true)
      for (const v of world.fleet) for (const [name, n] of Object.entries(factsOf(v, now))) if (typeof n === 'number') expect(Number.isFinite(n), `${v.symbol} ${name}`).toBe(true)
    }
    expect(world.past.length).toBeGreaterThan(new World(EPOCH).past.length)
    expect(new Set(world.fleet.map((v) => v.address)).size).toBe(world.fleet.length)
  })

  it('sounds the horn by itself and sends the captain home last', () => {
    const { world, jup } = fresh()
    world.advance(jup.autoHornAt - 1)
    expect(jup.hornAt).toBeNull()
    world.advance(jup.autoHornAt + 2 * SECOND)
    expect(jup).toMatchObject({ hornAt: jup.autoHornAt, hornBy: 'clock', end: null })
    world.advance(hornEnds(jup) + 2 * SECOND)
    expect(jup.end).toMatchObject({ at: hornEnds(jup), kept: false })
    expect(jup.seats.every((s) => s.out && s.out.at <= jup.end!.at)).toBe(true)
    expect(world.past[0]).toMatchObject({ address: jup.address, symbol: 'JUP' })
  })
})

describe('a passenger', () => {
  it('pays from their purse and gets the worth of their coins back', () => {
    const { world, bonk } = fresh()
    expect(world.act({ do: 'board', ship: bonk.address, usd: 100, who: YOU, at: at(5) })).toBe(true)
    expect(world.purse(YOU).usdc).toBe(ALLOWANCE - 100)
    const { worth } = positionOf(bonk, YOU)!
    expect(world.act({ do: 'leave', ship: bonk.address, who: YOU, at: at(5) })).toBe(true)
    expect(world.purse(YOU).usdc).toBeCloseTo(ALLOWANCE - 100 + worth, 1)
  })

  it('can’t do what the rules do not allow', () => {
    const { world, bonk, nke, googl } = fresh()
    const no = (action: Omit<Action, 'who' | 'at'> & Record<string, unknown>, who = YOU) => expect(world.act({ who, at: at(10), ...action } as Action)).toBe(false)
    no({ do: 'board', ship: 'nowhere', usd: 5 })
    no({ do: 'board', ship: bonk.address, usd: 0.5 })
    no({ do: 'board', ship: bonk.address, usd: ALLOWANCE + 1 })
    no({ do: 'board', ship: nke.address, usd: 5 })
    no({ do: 'board', ship: googl.address, usd: 5 }, DEMO_WALLET)
    no({ do: 'leave', ship: bonk.address })
    no({ do: 'add', ship: bonk.address, usd: 20 })
    no({ do: 'withdraw', ship: bonk.address })
    expect(world.purse(YOU).usdc).toBe(ALLOWANCE)
    // After the horn people can only leave.
    expect(world.act({ do: 'board', ship: bonk.address, usd: 5, who: YOU, at: at(20) })).toBe(true)
    expect(world.act({ do: 'horn', ship: bonk.address, who: YOU, at: at(21) })).toBe(true)
    expect(world.act({ do: 'horn', ship: bonk.address, who: YOU, at: at(22) })).toBe(false)
    expect(world.act({ do: 'board', ship: bonk.address, usd: 5, who: YOU, at: at(22) })).toBe(false)
    expect(world.act({ do: 'leave', ship: bonk.address, who: YOU, at: at(23) })).toBe(true)
  })

  it('stays aboard after the horn for as long as they like', () => {
    const { world, bonk } = fresh()
    world.act({ do: 'board', ship: bonk.address, usd: 5, who: YOU, at: at(5) })
    world.act({ do: 'horn', ship: bonk.address, who: YOU, at: at(6) })
    world.advance(hornEnds(bonk) + 60 * SECOND)
    expect(bonk.end).not.toBeNull()
    expect(factsOf(bonk, world.epoch).wallets).toBe(1)
    expect(world.act({ do: 'leave', ship: bonk.address, who: YOU, at: hornEnds(bonk) + 61 * SECOND })).toBe(true)
  })
})

describe('a captain', () => {
  it('buys, locks, and finds the ship at the address it was painted for', () => {
    const { world } = fresh()
    const berth = world.berth(YOU)
    expect(world.act({ do: 'buy', symbol: 'SOL', usd: 200, who: YOU, at: at(10) })).toBe(true)
    expect(world.act({ do: 'buy', symbol: 'JTO', usd: 20, who: YOU, at: at(11) })).toBe(false)
    const { coins } = world.purse(YOU).bought!
    expect(world.act({ do: 'lock', headstart: 120, length: 3600, why: 'A test.', who: YOU, at: at(12) })).toBe(true)
    const ship = world.ship(berth)!
    expect(ship).toMatchObject({ symbol: 'SOL', captain: YOU, why: 'A test.', headstart: 120, seats: [] })
    expect(ship.autoHornAt).toBe(at(12) + 3480 * SECOND)
    expect(stakeOf(ship)).toBe(200)
    expect(ship.stakes[0].coins + ship.looseCoins).toBeCloseTo(coins)
    expect(ship.stakes[0].coins / coins).toBeCloseTo(LOCKED)
    expect(world.purse(YOU)).toMatchObject({ usdc: ALLOWANCE - 200, bought: null })
    expect(world.berth(YOU)).not.toBe(berth)
  })

  it('can change their mind between buying and locking, and it costs the fee', () => {
    const { world } = fresh()
    world.act({ do: 'buy', symbol: 'SOL', usd: 200, who: YOU, at: at(10) })
    expect(world.act({ do: 'sell', who: YOU, at: at(10) })).toBe(true)
    expect(world.purse(YOU).usdc).toBeCloseTo(ALLOWANCE - 200 + 200 * (1 - TRADE_FEE) ** 2, 1)
    expect(world.act({ do: 'lock', headstart: 120, length: 3600, who: YOU, at: at(11) })).toBe(false)
  })

  it('can’t sail with a coin that can be frozen or taken away', () => {
    const { world } = fresh()
    for (const symbol of ['USDC', 'PYUSD', 'NOPE']) expect(world.act({ do: 'buy', symbol, usd: 20, who: YOU, at: at(1) })).toBe(false)
  })

  it('who is here in person takes their coins back themselves, and not a second early', () => {
    const { world, googl } = fresh()
    world.act({ do: 'hello', who: DEMO_WALLET, at: at(1) })
    expect(world.act({ do: 'withdraw', ship: googl.address, who: DEMO_WALLET, at: at(2) })).toBe(false)
    world.act({ do: 'horn', ship: googl.address, who: DEMO_WALLET, at: at(5) })
    expect(world.act({ do: 'withdraw', ship: googl.address, who: DEMO_WALLET, at: hornEnds(googl) - 1 })).toBe(false)
    world.advance(hornEnds(googl) + 10 * MINUTE)
    expect(factsOf(googl, hornEnds(googl) + 10 * MINUTE)).toMatchObject({ phase: 'released', wallets: 0 })
    expect(world.act({ do: 'withdraw', ship: googl.address, who: YOU, at: hornEnds(googl) + 10 * MINUTE })).toBe(false)
    expect(world.act({ do: 'withdraw', ship: googl.address, who: DEMO_WALLET, at: hornEnds(googl) + 10 * MINUTE })).toBe(true)
    expect(googl.end).toMatchObject({ kept: true })
    expect(world.past[0]).toMatchObject({ symbol: 'GOOGL', captain: DEMO_WALLET, kept: true })
  })

  it('earns on their crew’s trades and never on their own', () => {
    const { world } = fresh()
    world.act({ do: 'buy', symbol: 'SOL', usd: 200, who: YOU, at: at(1) })
    world.act({ do: 'lock', headstart: 60, length: 3600, who: YOU, at: at(2) })
    const ship = world.fleet.at(-1)!
    expect(world.fees(YOU)).toMatchObject({ earned: 0, due: 0, lines: [] })
    world.act({ do: 'board', ship: ship.address, usd: 100, who: 'friend', at: at(3) })
    expect(world.fees(YOU).due).toBeCloseTo(captainCut(100))
    world.act({ do: 'leave', ship: ship.address, who: 'friend', at: at(3) })
    // They sold what was left after the fee, and the fee of a sale is taken from the whole sale.
    expect(world.fees(YOU).earned).toBeCloseTo(captainCut(100) + captainCut(100 * (1 - TRADE_FEE)), 2)
  })

  it('is paid what is due, once', () => {
    const { world } = fresh()
    const { due } = world.fees(DEMO_WALLET)
    expect(due).toBeGreaterThan(9)
    expect(world.act({ do: 'pay', usd: due + 1, who: DEMO_WALLET, at: at(1) })).toBe(false)
    const now = world.fees(DEMO_WALLET).due
    expect(world.act({ do: 'pay', usd: now, who: DEMO_WALLET, at: at(1) })).toBe(true)
    expect(world.fees(DEMO_WALLET).due).toBe(0)
    expect(world.act({ do: 'pay', usd: now, who: DEMO_WALLET, at: at(1) })).toBe(false)
    expect(world.fees(GENESIS).earned).toBeGreaterThan(0)
  })
})

describe('the limits', () => {
  it('are the ones the program has', () => {
    expect(HEADSTART).toEqual({ min: 60, max: 600 })
    expect(LONGEST).toBe(7 * 86_400)
    for (const v of fresh().world.fleet) {
      expect(v.headstart).toBeGreaterThanOrEqual(HEADSTART.min)
      expect(v.headstart).toBeLessThanOrEqual(HEADSTART.max)
      expect((v.autoHornAt - v.openedAt) / SECOND + v.headstart).toBeLessThanOrEqual(LONGEST)
    }
  })

  it('tell a passenger what their own money does to the way out', () => {
    const { bonk } = fresh()
    const { placesTaken, slippage } = factsOf(bonk, EPOCH)
    expect(slippageWith(bonk, 0, placesTaken)).toBeCloseTo(slippage)
    expect(slippageWith(bonk, 100, placesTaken)).toBeGreaterThan(slippage)
  })
})
