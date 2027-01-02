/**
 * The wake: the price chart the ship draws behind itself.
 *
 * Before the lock it is unpainted, like any ship nobody has locked. From the lock
 * on it has colour. The captain's price is a line that runs on under the ship, and
 * the sun above it goes down as the hour of the auto-horn comes nearer.
 */
import { PAINT } from '../engine/paints'
import { day, hour } from '../words'
import type { SceneCandle, SceneSeat } from './scene'

export interface ChartBox {
  x0: number
  x1: number
  top: number
  bottom: number
  /** Px per candle. */
  step: number
}

export interface WakeShot {
  width: number
  height: number
  dpr: number
  box: ChartBox
  candles: readonly SceneCandle[]
  /** ms per candle. */
  frame: number
  /** Price at the bottom and at the top of the box. */
  scale: [lo: number, hi: number]
  /** The captain's price, and when they locked. Null on a token without a ship. */
  paid: number | null
  lockedAt: number
  autoHornAt: number
  hornAt: number | null
  headstart: number
  seats: readonly SceneSeat[]
  you: { at: number; price: number } | null
  /** x, y, radius. */
  sun: [number, number, number]
  water: number
  /** A phone has no room for the crew below the candles. */
  crew: boolean
  hover: number | null
}

const FONT = '"Golos Text Variable", sans-serif'
/** Room for the crew between the candles and the line they stand on. Nobody stands on the price. */
const CREW = 36
/** From the candles down to the line of the hours, with the crew on it and without. */
export const footOf = (crew: boolean) => (crew ? CREW + 6 : 20)
/** From that line down to the end of what is written under it. */
export const HOURS = 24

export const yOf = ({ box, scale: [lo, hi] }: Pick<WakeShot, 'box' | 'scale'>, price: number) => box.bottom + ((box.top - box.bottom) * (price - lo)) / (hi - lo)

/** Lowest and highest price the chart has to show, with a little air. */
export function rangeOf(candles: readonly SceneCandle[], also: readonly number[]): [number, number] {
  let [lo, hi] = [Infinity, -Infinity]
  for (const c of candles) {
    if (c.l < lo) lo = c.l
    if (c.h > hi) hi = c.h
  }
  for (const p of also) {
    if (p < lo) lo = p
    if (p > hi) hi = p
  }
  const air = (hi - lo) * 0.04 || hi * 0.01
  return [lo - air, hi + air]
}

/** Time where a candle starts. Dates when a candle is long. */
const when = (t: number, frame: number) => (frame >= 60 * 60_000 ? day(t) : hour(t))

export function paintWake(ctx: CanvasRenderingContext2D, s: WakeShot) {
  const { box, candles, frame, dpr, width } = s
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, s.height)
  const snap = (n: number) => Math.round(n * dpr) / dpr
  const ink = PAINT.ink
  const foot = box.bottom + footOf(s.crew)

  // The sun, cut off by the horizon.
  const [sx, sy, sr] = s.sun
  if (sr > 0 && sy - sr < s.water) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, width, s.water)
    ctx.clip()
    ctx.fillStyle = PAINT.blush
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
  if (!candles.length) return

  const first = candles[0]!.t
  const x = (i: number) => box.x1 - (candles.length - i) * box.step
  const at = (t: number) => x((t - first) / frame)
  const y = (p: number) => yOf(s, p)
  const wide = Math.max(1.6, Math.round(box.step * 0.7))
  const lockI = s.paid === null ? Infinity : (s.lockedAt - first) / frame
  const lockX = Math.max(box.x0, x(lockI))

  if (s.paid !== null) {
    const Y = y(s.paid)
    // The captain's price: from the moment they locked, and on under the ship.
    ctx.fillStyle = ink
    ctx.fillRect(lockX, snap(Y) - 1.5, width - lockX, 3)
    if (lockI > 0) ctx.fillRect(snap(lockX) - 0.75, Y, 1.5, foot - Y)
    // What lies between their price and the market.
    ctx.save()
    ctx.beginPath()
    const from = Math.max(0, Math.floor(lockI))
    ctx.moveTo(x(from), Y)
    for (let i = from; i < candles.length; i++) {
      ctx.lineTo(x(i), y(candles[i]!.c))
      ctx.lineTo(x(i + 1), y(candles[i]!.c))
    }
    ctx.lineTo(x(candles.length), Y)
    ctx.closePath()
    ctx.clip()
    ctx.strokeStyle = ink
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let X = lockX - 400; X < box.x1 + 400; X += 7) {
      ctx.moveTo(X, box.top - 40)
      ctx.lineTo(X + (box.bottom - box.top + 80) * 0.53, box.bottom + 40)
    }
    ctx.stroke()
    ctx.restore()
  }

  candles.forEach((k, i) => {
    const X = snap(x(i))
    const up = k.c >= k.o
    const top = snap(Math.min(y(k.o), y(k.c)))
    const low = snap(Math.max(y(k.o), y(k.c), top + 2))
    ctx.fillStyle = ink
    ctx.fillRect(snap(X + wide / 2 - 0.6), y(k.h), 1.2, y(k.l) - y(k.h))
    if (up && i >= Math.floor(lockI)) {
      ctx.fillStyle = PAINT.blue
      ctx.fillRect(X, top, wide, low - top)
      return
    }
    if (up) {
      ctx.fillRect(X, top, wide, low - top)
      if (low - top > 3 && wide > 3) {
        ctx.fillStyle = PAINT.white
        ctx.fillRect(X + 1, top + 1, wide - 2, low - top - 2)
      }
      return
    }
    ctx.fillStyle = PAINT.white
    ctx.fillRect(X, top, wide, low - top)
    ctx.fillStyle = ink
    for (let Y = Math.floor(top / 4) * 4; Y < low; Y += 4) {
      const a = Math.max(Y, top)
      const b = Math.min(Y + 2, low)
      if (b > a) ctx.fillRect(X, a, wide, b - a)
    }
  })

  if (s.crew) pile(ctx, s, x, snap, wide, foot)

  if (s.you && s.you.at >= first) {
    const X = at(s.you.at)
    const Y = y(s.you.price)
    ctx.fillStyle = PAINT.yours
    ctx.fillRect(X, snap(Y) - 1.5, width - X, 3)
    ctx.fillStyle = ink
    ctx.fillRect(X - 6, Y - 8, 12, 16)
    ctx.fillStyle = PAINT.yours
    ctx.fillRect(X - 4, Y - 6, 8, 12)
  }

  // ------------------------------------------------------------- the hours
  ctx.textBaseline = 'top'
  ctx.fillStyle = ink
  ctx.fillRect(box.x0, foot, box.x1 - box.x0, 1.5)
  const flags: [from: number, to: number][] = []
  const flag = (X: number, text: string, bg: string = ink, fg: string = PAINT.white, side: 'left' | 'right' | 'middle' = 'left') => {
    ctx.font = `600 13px ${FONT}`
    const w = ctx.measureText(text).width + 14
    const L = Math.min(Math.max(side === 'right' ? X - w : side === 'middle' ? X - w / 2 : X, box.x0), width - w)
    // The first to come keeps its place.
    if (flags.some(([a, b]) => L + w > a && L < b)) return
    ctx.fillStyle = bg
    ctx.fillRect(L, foot + 1, w, 22)
    ctx.fillStyle = fg
    ctx.textBaseline = 'middle'
    ctx.fillText(text, L + 7, foot + 12.5)
    ctx.textBaseline = 'top'
    flags.push([L, L + w])
  }
  if (s.hover !== null) {
    // What the pointer is on: a line through the candle, and its hour below.
    const X = snap(x(s.hover) + wide / 2)
    const { t } = candles[s.hover] ?? candles[candles.length - 1]!
    ctx.fillRect(X - 0.75, box.top, 1.5, foot - box.top)
    flag(X, frame >= 60 * 60_000 ? `${day(t)}, ${hour(t)}` : hour(t), PAINT.white, ink, 'middle')
    ctx.fillStyle = ink
  }
  const ahead = s.hornAt === null && s.paid !== null
  const locked = () => s.paid !== null && flag(snap(lockX) - 0.75, `Locked ${lockI > 0 ? when(s.lockedAt, frame) : day(s.lockedAt)}`)
  if (ahead) {
    locked()
    // What is still to come, in stripes, up to the moment the horn sounds by itself.
    ctx.fillStyle = ink
    for (let X = box.x1 + 4; X < width - 4; X += 9) ctx.fillRect(X, foot, 3, 8)
    flag(width, `Auto-horn ${when(s.autoHornAt, frame)}`, ink, PAINT.white, 'right')
  }
  if (s.hornAt !== null && s.hornAt >= first) {
    // The headstart: nobody but the crew could sell in these minutes.
    const X = at(s.hornAt)
    const w = Math.max(3, (s.headstart * 1000 * box.step) / frame)
    ctx.fillStyle = ink
    ctx.fillRect(snap(X) - 0.75, box.top, 1.5, foot - box.top)
    ctx.save()
    ctx.beginPath()
    ctx.rect(X, box.top, w, foot - box.top)
    ctx.clip()
    for (let Y = box.top - w; Y < foot; Y += 6) {
      ctx.beginPath()
      ctx.moveTo(X, Y)
      ctx.lineTo(X + w, Y + w * 0.53)
      ctx.lineTo(X + w, Y + w * 0.53 + 2)
      ctx.lineTo(X, Y + 2)
      ctx.fill()
    }
    ctx.restore()
    flag(X, `Horn ${when(s.hornAt, frame)}`, PAINT.lamp, ink)
  }
  if (!ahead) locked()

  ctx.font = `500 13px ${FONT}`
  ctx.fillStyle = ink
  const every = ticksFor(frame, box.step)
  const shift = new Date(first).getTimezoneOffset() * 60_000
  const stepOf = (t: number) => Math.floor((t - shift) / every)
  for (const [i, k] of candles.entries()) {
    // One mark for a step, on the first candle that falls into it. The oldest candle may be in the middle of a step.
    const opens = i ? stepOf(k.t) !== stepOf(candles[i - 1]!.t) : (k.t - shift) % every < frame
    if (!opens) continue
    const X = snap(x(i))
    const text = every >= 86_400_000 ? day(k.t) : hour(k.t)
    const w = ctx.measureText(text).width
    if (X < box.x0 + 4 || X + w + 9 > box.x1 + 8 || flags.some(([a, b]) => X + w + 9 > a && X - 2 < b)) continue
    ctx.fillRect(X, foot, 1.5, 8)
    ctx.fillText(text, X + 5, foot + 5)
    // Candles with no trades between them are missing, so the next step can open a few px further on.
    flags.push([X, X + w + 5])
  }
}

/** Hours between two marks, so that there is room for the words. */
function ticksFor(frame: number, step: number): number {
  const M = 60_000
  const room = (78 / step) * frame
  return [15 * M, 30 * M, 60 * M, 120 * M, 240 * M, 720 * M, 1440 * M, 2880 * M, 7200 * M].find((t) => t >= room && t % frame === 0) ?? 10080 * M
}

/** Who came when: one window for each boarding, standing on the line of the hours. */
function pile(ctx: CanvasRenderingContext2D, { seats, candles, frame }: WakeShot, x: (i: number) => number, snap: (n: number) => number, wide: number, foot: number) {
  const first = candles[0]!.t
  const piles = new Map<number, number>()
  for (const s of seats) {
    const i = Math.floor((s.at - first) / frame)
    if (!s.out && i >= 0 && i < candles.length) piles.set(i, (piles.get(i) ?? 0) + 1)
  }
  const most = Math.max(1, ...piles.values())
  const unit = Math.min(9, CREW / most)
  for (const [i, n] of piles) {
    const X = snap(x(i))
    if (unit >= 5 && wide >= 4) {
      for (let k = 0; k < n; k++) {
        const Y = snap(foot - (k + 1) * unit)
        ctx.fillStyle = PAINT.ink
        ctx.fillRect(X - 0.5, Y, wide + 1, unit - 1)
        ctx.fillStyle = PAINT.lamp
        ctx.fillRect(X + 0.75, Y + 1.25, wide - 1.5, unit - 3.5)
      }
      continue
    }
    // Too many for windows of their own: a lit column of the same height.
    ctx.fillStyle = PAINT.ink
    ctx.fillRect(X - 0.5, foot - n * unit - 1, wide + 1, n * unit + 1)
    ctx.fillStyle = PAINT.lamp
    ctx.fillRect(X + 0.5, foot - n * unit, Math.max(0.6, wide - 1), n * unit)
  }
}
