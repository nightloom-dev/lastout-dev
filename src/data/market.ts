/**
 * A demo market: one price per token, shared by every ship that carries it.
 *
 * Nothing here is random in the ordinary sense. The past is drawn from the
 * token's own seed and the live price is a fixed walk in steps of one second, so
 * the same moment gives the same price in every tab and after every reload.
 */
import { rngFrom, type Rng } from '../engine/random'
import type { Kind } from './verdict'

export interface Candle {
  /** Open time, ms. */
  t: number
  o: number
  h: number
  l: number
  c: number
}

export const MINUTE = 60_000
/** How much of the past a token knows, minutes. Enough for a wide screen of hours. */
export const PAST = 7200

/** Timeframes the chart offers. */
export const FRAMES = [
  { ms: MINUTE, name: '1m' },
  { ms: 5 * MINUTE, name: '5m' },
  { ms: 15 * MINUTE, name: '15m' },
  { ms: 60 * MINUTE, name: '1h' },
] as const

/** A price that has to be met at some moment of the past. */
export interface Pin {
  /** Minutes before now. */
  ago: number
  price: number
}

/**
 * One-minute closes that pass through every pin. Two slow waves and one quick one
 * ride on a straight line between the pins, and lie down as a pin comes near.
 */
export function pastOf(seed: string, pins: Pin[], vol: number, now: number): Candle[] {
  const rng = rngFrom(`past/${seed}`)
  const points = [...pins].sort((a, b) => b.ago - a.ago)
  const end = Math.floor(now / MINUTE) * MINUTE
  const closes = new Float64Array(PAST)
  let [quick, slow, tide] = [0, 0, 0]
  let n = 0
  for (let i = 0; i < PAST; i++) {
    const ago = PAST - 1 - i
    while (n < points.length - 2 && ago < points[n + 1].ago) n++
    const [a, b] = [points[n], points[Math.min(n + 1, points.length - 1)]]
    const span = Math.max(1, a.ago - b.ago)
    const k = Math.min(1, Math.max(0, (a.ago - ago) / span))
    quick = quick * 0.86 + rng.range(-1, 1)
    slow = slow * 0.985 + rng.range(-1, 1)
    tide = tide * 0.9985 + rng.range(-1, 1)
    // Near a pin all three are calm: a quick wave needs minutes to lie down, a tide needs hours.
    const near = Math.min(k, 1 - k) * span
    const wave = quick * 2.6 * Math.min(1, near / 7 + 0.1) + slow * 2.1 * Math.min(1, near / 60) + tide * 2.3 * Math.min(1, near / 700)
    closes[i] = a.price * Math.pow(b.price / a.price, k) * (1 + wave * vol)
  }
  closes[PAST - 1] = points[points.length - 1].price
  const out: Candle[] = new Array(PAST)
  for (let i = 0; i < PAST; i++) {
    const c = closes[i]
    const o = i ? closes[i - 1] : c
    const reach = Math.abs(c - o) + c * vol * 0.35
    out[i] = { t: end - (PAST - 1 - i) * MINUTE, o, c, h: Math.max(o, c) + reach * rng.range(0.1, 0.75), l: Math.min(o, c) - reach * rng.range(0.1, 0.75) }
  }
  return out
}

/** Write a trade into the last candle, or start a new one. */
export function applyTrade(list: Candle[], paid: number, now: number) {
  const last = list[list.length - 1]
  const t = Math.floor(now / MINUTE) * MINUTE
  if (t > last.t) list.push({ t, o: last.c, c: paid, h: Math.max(last.c, paid), l: Math.min(last.c, paid) })
  else {
    last.c = paid
    last.h = Math.max(last.h, paid)
    last.l = Math.min(last.l, paid)
  }
}

/** The last so many candles of a timeframe, built from minutes and aligned to the clock. */
export function candlesOf(minutes: readonly Candle[], frame: number, count: number): Candle[] {
  const out: Candle[] = []
  if (!minutes.length) return out
  // Candles of a day or an hour start with the visitor's own clock.
  const shift = new Date(minutes[minutes.length - 1].t).getTimezoneOffset() * MINUTE
  const slot = (t: number) => Math.floor((t - shift) / frame) * frame + shift
  let open: Candle | null = null
  for (let i = minutes.length - 1; i >= 0; i--) {
    const m = minutes[i]
    const t = slot(m.t)
    if (open && open.t === t) {
      open.o = m.o
      if (m.h > open.h) open.h = m.h
      if (m.l < open.l) open.l = m.l
      continue
    }
    if (out.length === count) break
    open = { t, o: m.o, h: m.h, l: m.l, c: m.c }
    out.push(open)
  }
  return out.reverse()
}

export interface Listing {
  symbol: string
  name: string
  mint: string
  kind: Kind
  price: number
  /** Price change over the last day, a share. */
  day: number
  marketCap: number
  liquidity: number
  /** Why it cannot sail. Leave out when it can. */
  refused?: string
}

export class Market {
  readonly minutes: Candle[]
  private anchor: number
  private vol: number
  private rng: Rng

  constructor(
    readonly listing: Listing,
    pins: Pin[],
    now: number,
  ) {
    const { symbol, price, day, kind } = listing
    const loose = kind === 'token'
    this.vol = loose ? 0.0017 : 0.0005
    this.anchor = price
    this.rng = rngFrom(`market/${symbol}`)
    const old = price / (1 + day)
    this.minutes = pastOf(symbol, [{ ago: PAST, price: old * (loose ? 0.93 : 0.985) }, { ago: 1440, price: old }, ...pins, { ago: 0, price }], loose ? 0.0019 : 0.0006, now)
  }

  get price(): number {
    return this.minutes[this.minutes.length - 1].c
  }

  /** Change over the last day, a share. */
  get day(): number {
    const then = this.minutes[Math.max(0, this.minutes.length - 1 - 1440)]
    return this.price / then.c - 1
  }

  /** One second of trading by people we do not know. The price never wanders far. */
  step(now: number) {
    const { price, anchor, vol } = this
    applyTrade(this.minutes, price * (1 + (this.rng() - 0.5) * 2 * vol + ((anchor - price) / anchor) * 0.05), now)
  }

  /** Somebody sold and pushed the price, and it stays there. */
  push(share: number, now: number) {
    this.anchor *= 1 + share
    applyTrade(this.minutes, this.price * (1 + share), now)
  }
}
