'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useAlarm } from './alarm-slot'
import { useAsking } from './dock'
import { Header, type HeaderLink } from './Header'
import { useDesk, useNarrowing, useSide } from './hooks'
import { NoPaint } from './Pictures'

interface Props {
  links: HeaderLink[]
  /** The quieter line at the foot of the picture. */
  notes?: ReactNode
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
  /** For a page with a moving ship: false when it cannot be drawn, and the page then says why. */
  sails?: boolean
  /** The wallet button. Short where there is little room. */
  wallet: (short: boolean) => ReactNode
  /** The choice of a wallet, in place of the pier while somebody asks for one. Gets what it is needed for. */
  wallets: (what: string) => ReactNode
  /** What the plate on top of the pier says about the data, when they are not the real ones. */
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
 * picture is on top and the pier lies under your thumb. It knows nothing of the
 * data: the wallet and the pier come from the page, and the alarm from whoever watches over all of them.
 */
export function Frame({ links, notes, className, pier, pierLabel = 'What you can do', tone = 'day', night = false, spreading = false, sails, wallet, wallets, plate, plateSwitch, bare = false, away, corner, scene, children }: Props) {
  const side = useSide()
  const desk = useDesk()
  const asking = useAsking()
  const alarm = useAlarm()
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

  useNarrowing(dock, '.go, .sum')

  const [low, setLow] = useState(false)
  useEffect(() => {
    const el = away?.current
    if (!el) return setLow(false)
    const eye = new IntersectionObserver(([entry]) => setLow(!entry?.isIntersecting), { rootMargin: '-35% 0px 0px' })
    eye.observe(el)
    return () => eye.disconnect()
  }, [away])

  const plateTab = !side && plate && !(bare && asking === null)
  const cornerTab = !side && !bare && !low && asking === null && corner

  return (
    <div ref={host} className={`frame ${className}`} data-night={night || undefined} data-spreading={spreading || undefined}>
      <button type="button" className="slab skip" onClick={() => dock.current?.focus()}>
        Skip to: {pierLabel}
      </button>
      <NoPaint sails={sails} />
      {alarm}
      <div className="sea">
        <Header links={links} night={night}>
          {!side && wallet(true)}
        </Header>
        <main>{children}</main>
        {notes && <footer className="sea-notes">{notes}</footer>}
      </div>
      {(plateTab || cornerTab) && (
        <section className="tabs" aria-label="Also here">
          {plateTab && <p className="plate-label small tab">{plate}</p>}
          {cornerTab && <div className="tab corner small">{corner}</div>}
        </section>
      )}
      <aside ref={dock} className="pier" aria-label={pierLabel} data-tone={asking === null ? tone : 'day'} data-low={(low && asking === null) || undefined} tabIndex={-1}>
        {side && (asking !== null || !bare) && (
          <div className="pier-top">
            {plateSwitch ?? (plate && <p className="plate-label small">{plate}</p>)}
            {wallet(!desk)}
          </div>
        )}
        {asking !== null ? wallets(asking) : pier}
      </aside>
    </div>
  )
}
