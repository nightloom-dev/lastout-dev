import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { Page } from '../routes'
import { AlarmBand } from './Alarm'
import { useAsking } from './dock'
import { Header, WalletButton } from './Header'
import { useDesk, useNarrowing, useSide } from './hooks'
import { NoPaint } from './Pictures'
import { Wallets } from './Wallets'
import './frame.css'

interface Props {
  page: Page
  /** The name of the page's own rules. */
  className: string
  /** What you can do here. */
  pier: ReactNode
  /** What the pier is called for those who can't see it. */
  pierLabel?: string
  /** yours: the horn has sounded for you. night: it has sounded, but not for you. */
  tone?: 'day' | 'yours' | 'night'
  /** The whole page is dark. */
  night?: boolean
  /** Night is spreading over the picture right now. */
  spreading?: boolean
  /** Address of the ship this page is about: it tells of its horn itself. */
  watching?: string | null
  /** What the plate on top of the pier says about the data. */
  plate?: string
  /** At the side: a switch in place of the plate, for a page that can show more than one kind of data. */
  plateSwitch?: ReactNode
  /** The pier is a single button and needs no plate and no wallet above it. */
  bare?: boolean
  /** The picture. Once it has scrolled away the pier says which ship it is about, and on a phone it keeps to one line. */
  away?: RefObject<HTMLElement | null>
  /** On a phone: what else there is, on the other corner of the sheet. */
  corner?: ReactNode
  /** What the pier is showing. When it changes under somebody's hands, they are told where they are now. */
  scene?: string
  children: ReactNode
}

/**
 * Every page of the product. On the left is the picture, on the right the pier:
 * your side of it, always in the same place, with one thing to do. On a phone the
 * picture is on top and the pier lies under your thumb.
 */
export function Frame({ page, className, pier, pierLabel = 'What you can do', tone = 'day', night = false, spreading = false, watching = null, plate = 'Demo data', plateSwitch, bare = false, away, corner, scene, children }: Props) {
  const side = useSide()
  const desk = useDesk()
  const asking = useAsking()
  const host = useRef<HTMLDivElement>(null)
  const dock = useRef<HTMLElement>(null)

  // The picture ends where the pier begins, however tall the pier is.
  useLayoutEffect(() => {
    const [el, root] = [dock.current, host.current]
    if (!el || !root || side) {
      root?.style.removeProperty('--pier')
      return
    }
    const read = () => root.style.setProperty('--pier', `${el.offsetHeight}px`)
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [side])

  // A button that was pressed is often gone afterwards, and the focus with it. It goes on to what
  // the pier says now, and never straight to the button that sells everything.
  const shows = `${asking === null ? '' : 'wallets'}${scene ?? ''}`
  const showed = useRef(shows)
  useEffect(() => {
    if (showed.current === shows) return
    showed.current = shows
    const el = dock.current
    if (!el || (document.activeElement && document.activeElement !== document.body)) return
    const words = el.querySelector<HTMLElement>('[data-arrive]') ?? el
    words.focus({ preventScroll: true })
  }, [shows])

  useNarrowing(dock, '.go')

  const [low, setLow] = useState(false)
  useEffect(() => {
    const el = away?.current
    if (!el) return setLow(false)
    const eye = new IntersectionObserver(([entry]) => setLow(!entry.isIntersecting), { rootMargin: '-35% 0px 0px' })
    eye.observe(el)
    return () => eye.disconnect()
  }, [away])

  return (
    <div ref={host} className={`frame ${className}`} data-night={night || undefined} data-spreading={spreading || undefined}>
      <button type="button" className="slab skip" onClick={() => dock.current?.focus()}>
        Skip to: {pierLabel}
      </button>
      <NoPaint />
      <AlarmBand watching={watching} />
      <div className="sea">
        <Header page={page} night={night} wallet={!side} />
        <main>{children}</main>
      </div>
      {!side && !(bare && asking === null) && <p className="plate-label small tab">{plate}</p>}
      {!side && !bare && !low && asking === null && corner && <div className="tab corner small">{corner}</div>}
      <aside ref={dock} className="pier" aria-label={pierLabel} data-tone={asking === null ? tone : 'day'} data-low={(low && asking === null) || undefined} tabIndex={-1}>
        {side && (asking !== null || !bare) && (
          <div className="pier-top">
            {plateSwitch ?? <p className="plate-label small">{plate}</p>}
            <WalletButton short={!desk} />
          </div>
        )}
        {asking !== null ? <Wallets what={asking} /> : pier}
      </aside>
    </div>
  )
}
