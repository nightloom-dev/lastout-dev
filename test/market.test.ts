import { describe, expect, it } from 'vitest'
import { demoMarkets, LISTINGS } from '../src/data/demo'
import { applyTrade, candlesOf, FRAMES, Market, MINUTE, PAST, pastOf, type Candle } from '../src/data/market'

const NOW = Date.UTC(2026, 11, 31, 12, 0, 30)

const whole = (c: Candle) => c.l <= Math.min(c.o, c.c) && c.h >= Math.max(c.o, c.c) && c.l > 0

describe('the past of a market', () => {
  it('goes through every price it has to', () => {
    const pins = [
      { ago: PAST, price: 0.8 },
      { ago: 600, price: 1.3 },
      { ago: 37, price: 1 },
      { ago: 0, price: 1.12 },
    ]
    const list = pastOf('pins', pins, 0.0019, NOW)
    expect(list).toHaveLength(PAST)
    expect(list.at(-1)!.c).toBe(1.12)
    for (const { ago, price } of pins.slice(1)) expect(list[PAST - 1 - ago].c / price - 1).toBeCloseTo(0, 2)
  })

  it('has a whole candle for every minute', () => {
    for (const listing of LISTINGS) {
      const { minutes } = new Market(listing, [], NOW)
      expect(minutes.every(whole), listing.symbol).toBe(true)
      for (let i = 1; i < minutes.length; i++) expect(minutes[i].t - minutes[i - 1].t).toBe(MINUTE)
      expect(minutes.at(-1)!.t).toBe(Math.floor(NOW / MINUTE) * MINUTE)
    }
  })

  it('says the change of the day it is meant to have', () => {
    for (const [symbol, market] of demoMarkets(NOW)) expect(market.day, symbol).toBeCloseTo(market.listing.day, 2)
  })
})

describe('trading', () => {
  it('writes a trade into the last candle, or opens the next one', () => {
    const list: Candle[] = [{ t: 0, o: 1, h: 1.1, l: 0.9, c: 1 }]
    applyTrade(list, 1.2, 30_000)
    expect(list).toEqual([{ t: 0, o: 1, h: 1.2, l: 0.9, c: 1.2 }])
    applyTrade(list, 1.15, 61_000)
    expect(list[1]).toEqual({ t: MINUTE, o: 1.2, h: 1.2, l: 1.15, c: 1.15 })
  })

  it('is the same walk every time, and never wanders far', () => {
    const [a, b] = [demoMarkets(NOW).get('BONK')!, demoMarkets(NOW).get('BONK')!]
    for (let s = 1; s <= 7200; s++) {
      a.step(NOW + s * 1000)
      b.step(NOW + s * 1000)
      expect(Math.abs(a.price / a.listing.price - 1)).toBeLessThan(0.03)
    }
    expect(a.minutes.slice(-130)).toEqual(b.minutes.slice(-130))
    expect(a.minutes.every(whole)).toBe(true)
  })

  it('remembers a sale that pushed the price', () => {
    const market = demoMarkets(NOW).get('BONK')!
    market.push(-0.1, NOW)
    for (let s = 1; s <= 600; s++) market.step(NOW + s * 1000)
    expect(market.price / market.listing.price).toBeCloseTo(0.9, 1)
  })
})

describe('candles of a timeframe', () => {
  const { minutes } = demoMarkets(NOW).get('JUP')!

  it('hold what happened in between, and nothing else', () => {
    for (const { ms, name } of FRAMES) {
      const out = candlesOf(minutes, ms, 90)
      expect(out.length, name).toBe(90)
      expect(out.every(whole)).toBe(true)
      expect(out.at(-1)!.c).toBe(minutes.at(-1)!.c)
      for (let i = 1; i < out.length; i++) {
        expect(out[i].t - out[i - 1].t).toBe(ms)
        const part = minutes.filter((m) => m.t >= out[i].t && m.t < out[i].t + ms)
        expect(out[i]).toEqual({ t: out[i].t, o: part[0].o, h: Math.max(...part.map((m) => m.h)), l: Math.min(...part.map((m) => m.l)), c: part.at(-1)!.c })
      }
    }
  })

  it('start at full hours of the visitor’s own clock', () => {
    for (const c of candlesOf(minutes, 60 * MINUTE, 20)) expect(new Date(c.t).getMinutes()).toBe(0)
  })

  it('are as many as there are', () => {
    expect(candlesOf([], MINUTE, 10)).toEqual([])
    expect(candlesOf(minutes.slice(-3), MINUTE, 10)).toHaveLength(3)
  })
})
