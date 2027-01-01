'use client'

import Link from 'next/link'
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { usd } from '../words'
import { Clock } from './Clock'
import { useBeat } from './hooks'

interface Props {
  symbol: string
  /** The page of that ship. The way out is there: leaving needs a signature. */
  href: string
  /** The moment the captain may sell, ms. */
  until: number
  /** The whole head start, ms. */
  total: number
  /** The hour on the ship, ms: the same one the clock goes by. */
  now: () => number
  /** What was paid for the seat and what it is worth, in dollars. Left out while it is not known. */
  seat?: { paid: number; worth: number }
}

/**
 * The band over every page but the one of the ship itself: a horn has sounded, this
 * much time is left, and here is the way out. It goes into the slot in alarm-slot.ts.
 */
export function AlarmBand({ symbol, href, until, total, now, seat }: Props) {
  const [over, setOver] = useState(() => now() >= until)
  const time = useRef(now)
  time.current = now
  useBeat(useCallback(() => setOver(time.current() >= until), [until]), 200)

  const band = useRef<HTMLDivElement>(null)
  // The page begins where the band ends, however tall it is.
  useLayoutEffect(() => {
    const [el, page] = [band.current, band.current?.parentElement]
    if (!el || !page) return
    const read = () => page.style.setProperty('--alarm', `${el.offsetHeight}px`)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => {
      watch.disconnect()
      page.style.removeProperty('--alarm')
    }
  }, [])

  return (
    <div ref={band} className="alarm" role="alert">
      {over ? <p className="clock alarm-clock" style={{ '--left': 0 } as CSSProperties}>0:00</p> : <Clock until={until} total={total} now={now} className="alarm-clock" />}
      <p className="alarm-words">
        <b className="head">{over ? `The ${symbol} captain can sell now` : `The ${symbol} horn has sounded`}</b>
        <span>
          <span className="alarm-why">{over ? 'You are still aboard. You can leave at any moment.' : 'Until the clock runs out the captain can’t sell.'} </span>
          <Link href={href}>See the ship</Link>
        </span>
      </p>
      <Link className="alarm-exit" href={href}>
        <b>Leave ship</b>
        {/* The price moves all the time, and that is no reason to read the whole alert out again. */}
        <span aria-live="off">{seat ? `Your ${usd(seat.paid)} is worth ${usd(seat.worth)}` : 'Your way out is on its page'}</span>
      </Link>
    </div>
  )
}
