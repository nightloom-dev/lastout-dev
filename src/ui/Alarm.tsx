import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { alarmsOf, ring } from '../data/alarm'
import { useHarbour } from '../data/harbour'
import { clock, usd } from '../data/words'
import { hornEnds, landedOf, type Landed, type Voyage } from '../data/voyage'
import { toShip } from '../routes'
import { Clock } from './Clock'

/** What the tab says, and the notification of the browser. Lives as long as the app. */
export function useAlarm(title: string) {
  const harbour = useHarbour()
  const alarms = alarmsOf(harbour)
  const urgent = alarms.find((a) => a.facts.left > 0)
  const told = useRef(new Set<string>())
  useEffect(() => {
    for (const a of alarms) {
      if (told.current.has(a.voyage.address)) continue
      told.current.add(a.voyage.address)
      if (a.facts.left > 0) ring(a)
    }
  }, [alarms])
  const says = urgent ? `${clock(hornEnds(urgent.voyage) - harbour.now)} Leave ${urgent.voyage.symbol} | LastOut` : title
  useEffect(() => {
    document.title = says
  }, [says])
}

/**
 * The band. On every page but the one of the ship itself: a horn has sounded, this
 * much time is left, and here is the way out.
 */
export function AlarmBand({ watching }: { watching: string | null }) {
  const harbour = useHarbour()
  const alarm = alarmsOf(harbour).find((a) => a.voyage.address !== watching && a.facts.phase !== 'ended')
  const [left, setLeft] = useState<{ voyage: Voyage; landed: Landed } | null>(null)
  useEffect(() => {
    if (!left) return
    const timer = window.setTimeout(() => setLeft(null), 9000)
    return () => clearTimeout(timer)
  }, [left])

  const ashore = !alarm && left && left.voyage.address !== watching ? left : null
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
  }, [alarm !== undefined, ashore !== null])

  if (ashore)
    return (
      <div ref={band} className="alarm calm" role="status">
        <p className="alarm-words">
          <b className="head">{ashore.landed.first ? 'You left first' : 'You are off'}</b>
          <span>
            {usd(ashore.landed.usd)} for your {ashore.voyage.symbol} is in your wallet.
          </span>
        </p>
        <a className="slab pale" href={toShip(ashore.voyage.address)}>
          See the ship
        </a>
      </div>
    )
  if (!alarm) return null
  const { voyage, position, facts } = alarm
  const go = () => {
    if (!harbour.does({ do: 'leave', ship: voyage.address })) return
    const landed = landedOf(voyage, harbour.me)
    if (landed) setLeft({ voyage, landed })
  }
  return (
    <div ref={band} className="alarm" role="alert">
      {facts.left > 0 ? <Clock until={hornEnds(voyage)} total={voyage.headstart * 1000} className="alarm-clock" /> : <p className="clock alarm-clock" style={{ '--left': 0 } as CSSProperties}>0:00</p>}
      <p className="alarm-words">
        <b className="head">{facts.left > 0 ? `The ${voyage.symbol} horn has sounded` : `The ${voyage.symbol} captain can sell now`}</b>
        <span>
          <span className="alarm-why">{facts.left > 0 ? 'Until the clock runs out the captain can’t sell.' : 'You are still aboard. You can leave at any moment.'} </span>
          <a href={toShip(voyage.address)}>See the ship</a>
        </span>
      </p>
      <button type="button" className="alarm-exit" onClick={go}>
        <b>Leave ship</b>
        <span>
          Your {usd(position.usd)} is worth {usd(position.worth)}
        </span>
      </button>
    </div>
  )
}
