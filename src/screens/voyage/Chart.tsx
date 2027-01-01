import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { useHarbour } from '../../data/harbour'
import { candlesOf } from '../../data/market'
import { entryOf, positionOf, type Voyage } from '../../data/voyage'
import { price } from '../../data/words'
import { footOf, HOURS, paintWake, rangeOf, yOf, type ChartBox } from '../../stage/wake'
import { pixelRatio, useFonts, useSize } from '../../ui/hooks'
import { Frames } from './Day'

const [STEP, TOP, FOOT] = [5, 18, footOf(true) + HOURS + 2]

/**
 * The same chart as behind the ship, as wide as the phone. Next to the ship there
 * is only room for its last half hour.
 */
export function WideChart({ voyage, frame, onFrame }: { voyage: Voyage; frame: number; onFrame: (ms: number) => void }) {
  const { me } = useHarbour()
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useSize(ref)
  const fonts = useFonts()
  const [hover, setHover] = useState<number | null>(null)

  const box: ChartBox = { x0: 0, x1: Math.round(width * 0.74), top: TOP, bottom: height - FOOT, step: STEP }
  const candles = width ? candlesOf(voyage.market.minutes, frame, Math.floor(box.x1 / STEP)) : []
  const paid = entryOf(voyage)
  const now = voyage.end?.captainExit ?? voyage.market.price
  const you = positionOf(voyage, me)
  const seat = you && voyage.seats.find((s) => s.wallet === me && !s.out)
  const scale = rangeOf(candles, you ? [paid, you.price] : [paid])
  const last = candles[candles.length - 1]

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !candles.length) return
    const dpr = pixelRatio()
    const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)]
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    paintWake(ctx, {
      width,
      height,
      dpr,
      box,
      candles,
      frame,
      scale,
      price: now,
      paid,
      lockedAt: voyage.openedAt,
      autoHornAt: voyage.autoHornAt,
      hornAt: voyage.hornAt,
      headstart: voyage.headstart,
      seats: voyage.seats,
      you: you && seat ? { at: seat.at, price: you.price } : null,
      sun: [0, 0, 0],
      water: 0,
      crew: true,
      hover,
    })
    // Prices are written into the last candle in place, so its close stands for all of them.
  }, [width, height, frame, last?.t, last?.c, scale[0], scale[1], voyage, voyage.seats.length, voyage.hornAt, you?.coins, hover, fonts])

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left
    const from = box.x1 - candles.length * STEP
    setHover(Math.min(candles.length - 1, Math.max(0, Math.round((x - from) / STEP - 0.5))))
  }
  const on = hover === null ? undefined : candles[hover]
  const [nowY, paidY] = width ? [yOf({ box, scale }, now), yOf({ box, scale }, paid)] : [0, 0]
  // Two plates that would cover each other move apart.
  const gap = 26 - Math.abs(nowY - paidY)
  const push = gap > 0 ? (gap / 2) * (nowY <= paidY ? 1 : -1) : 0
  return (
    <div className="wide-chart">
      <Frames value={frame} onChange={onFrame} reading={on ? { x: 0, candle: on, gain: on.t + frame > voyage.openedAt ? on.c / paid - 1 : null } : null} />
      <div style={{ position: 'relative' }}>
        <canvas ref={ref} role="img" aria-label={`Price of ${voyage.symbol}. Now ${price(now)}, the captain paid ${price(paid)}.`} onPointerMove={point} onPointerDown={point} onPointerLeave={() => setHover(null)} onPointerUp={() => setHover(null)} />
        {width > 0 && (
          <>
            <p className="plate-price now" style={{ translate: `0 ${(nowY - height - 12 - push).toFixed(1)}px` }}>
              {voyage.end ? 'captain sold' : 'now'} {price(now)}
            </p>
            <p className="plate-price paid" style={{ translate: `0 ${(paidY - height - 12 + push).toFixed(1)}px` }}>
              captain paid {price(paid)}
            </p>
          </>
        )}
      </div>
    </div>
  )
}
