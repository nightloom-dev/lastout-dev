import { describe, expect, it } from 'vitest'
import { captainCut, TRADE_FEE, volumeFor } from '../src/data/money'
import { ago, brief, capital, clock, coins, count, exact, gain, large, minutes, percent, price, short, stretchOf, usd, widthOf } from '../src/data/words'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

describe('money in words', () => {
  it('shows cents only where there are some', () => {
    expect(usd(5)).toBe('$5')
    expect(usd(4.8)).toBe('$4.80')
    expect(usd(-3)).toBe('−$3')
    expect(usd(-0.001)).toBe('$0')
    expect(usd(1234)).toBe('$1,234')
  })

  it('always shows them on an account and in a result', () => {
    expect(exact(12)).toBe('$12.00')
    expect(exact(12345.6)).toBe('$12,345.60')
    expect(exact(-0.004)).toBe('$0.00')
    expect(gain(0.004)).toBe('$0.00')
    expect(gain(2.5)).toBe('+$2.50')
    expect(gain(-2.5)).toBe('−$2.50')
  })

  it('keeps four digits of a price, however small the coin is', () => {
    expect(price(0.00002341)).toBe('$0.00002341')
    expect(price(0.4127)).toBe('$0.4127')
    expect(price(1.742)).toBe('$1.742')
    expect(price(312.4)).toBe('$312.40')
  })

  it('never puts a sign on nothing', () => {
    expect(percent(0.00004)).toBe('0.0%')
    expect(percent(-0.00004)).toBe('0.0%')
    expect(percent(0.124)).toBe('+12.4%')
    expect(percent(-0.018)).toBe('−1.8%')
  })

  it('writes the size of a market short', () => {
    expect([3.8e12, 1.8e9, 21e6, 640e3].map(large)).toEqual(['$3.8T', '$1.8B', '$21M', '$640K'])
  })

  it('counts coins without useless digits', () => {
    expect(coins(1_068_374.12)).toBe('1,068,374')
    expect(coins(0.01234567)).toBe('0.01235')
  })
})

describe('time in words', () => {
  it('reaches zero only when the time is up', () => {
    expect(clock(120_000)).toBe('2:00')
    expect(clock(1)).toBe('0:01')
    expect(clock(0)).toBe('0:00')
    expect(clock(-5000)).toBe('0:00')
  })

  it('says a headstart the way people do', () => {
    expect([60, 90, 120, 150, 300].map(minutes)).toEqual(['1 minute', '90 seconds', '2 minutes', '2 min 30 s', '5 minutes'])
  })

  it('has a long and a short way to say how long something takes', () => {
    expect([20_000, 49 * MINUTE, 2 * HOUR, 134 * MINUTE, 81 * HOUR, 3 * DAY].map(stretchOf)).toEqual(['under 1 min', '49 min', '2 h', '2 h 14 min', '3 d 9 h', '3 d'])
    expect([49 * MINUTE, 134 * MINUTE, 81 * HOUR].map(brief)).toEqual(['49 min', '2 h', '3 d'])
  })

  it('says how long ago something was', () => {
    expect([0, 61_000, 5 * MINUTE, 61 * MINUTE, 5 * HOUR, 25 * HOUR, 4 * DAY].map(ago)).toEqual(['just now', 'a minute ago', '5 minutes ago', 'an hour ago', '5 hours ago', 'a day ago', '4 days ago'])
  })

  it('makes letters wider the longer something takes, and never wider than the typeface', () => {
    const times = [0, MINUTE, 2 * MINUTE, 10 * MINUTE, HOUR, DAY, 7 * DAY, 70 * DAY]
    const widths = times.map(widthOf)
    expect(widths[0]).toBe(50)
    expect(widths.at(-1)).toBe(150)
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThanOrEqual(widths[i - 1])
  })
})

describe('other words', () => {
  it('fit one and many', () => {
    expect(count(1, 'wallet')).toBe('1 wallet')
    expect(count(1200, 'wallet')).toBe('1,200 wallets')
    expect(count(2, 'window is', 'windows are')).toBe('2 windows are')
    expect(capital('same price')).toBe('Same price')
  })

  it('shorten an address, not a name', () => {
    expect(short('UqFYiXBNfNbhmEGRRxSCapkZtMpjRbSodFAZJ7FaWzAd')).toBe('UqFY…WzAd')
    expect(short('@genesis')).toBe('@genesis')
  })
})

describe('the fee', () => {
  it('is 1.2% of a trade, and eight tenths of our percent go to the captain', () => {
    expect(TRADE_FEE).toBeCloseTo(0.012)
    expect(captainCut(5000)).toBeCloseTo(40)
    expect(volumeFor(captainCut(777))).toBeCloseTo(777)
  })
})
