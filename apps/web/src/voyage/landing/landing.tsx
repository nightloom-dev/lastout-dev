// Tells TypeScript what a picture is where Next has not written its own declarations yet.
/// <reference types="next/image-types/global" />
'use client'

import { HEADSTART_SECS } from '@lastout/core'
import Link from 'next/link'
import { useLayoutEffect, useRef, useState } from 'react'
import { Header } from '../../shared/dazzle/ui/Header'
import { Headline } from '../../shared/dazzle/ui/Headline'
import { useStill } from '../../shared/dazzle/ui/hooks'
import { Wall } from '../../shared/dazzle/ui/Wall'
import type { Span } from './film/cues'
import { Film, type Plan } from './film/film'
import bowDay from './film/stills/bow-day.webp'
import './landing.css'

/** The paint of the ship on this page: rays burst from the bow. It seeds a pattern and is nobody's wallet. */
const OURS = 'ze6abHfa7NBUJbA4oY8Wj7CMQrChCAfNFJ5NAyvwKb3y'

/** The front page asks for one thing. The ways in stay, and the mast gets the rest of the line. */
const LINKS = [
  { to: '/ships', name: 'Ships', current: false },
  { to: '/launch', name: 'Launch', current: false },
]

/** A captain may promise more, never less. */
const LEAST = HEADSTART_SECS.min

const SAY = {
  hero: [
    ['COPY A TRADER', 'WHO CAN’T SELL', 'BEFORE YOU.'],
    ['COPY A', 'TRADER WHO', 'CAN’T SELL', 'BEFORE YOU.'],
  ],
  order: [['WHO GETS OUT FIRST?'], ['WHO GETS', 'OUT FIRST?']],
  captain: [['CAPTAIN'], ['CAP', 'TAIN']],
  you: [['YOU']],
}

/** Who gets out first: everywhere else, or here. */
type Side = 'before' | 'after'

/** The curtain opens once per visit. Coming back from another page, the ship is simply there. */
let seen = false

export function Landing() {
  const root = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const film = useRef<Film | null>(null)
  const still = useStill()
  const [side, setSide] = useState<Side>('before')
  const [flat, setFlat] = useState(false)

  useLayoutEffect(() => {
    const el = root.current!
    const part = (name: string) => el.querySelector<HTMLElement>(`[data-part="${name}"]`)!
    const lanes = part('lanes')
    // A film gives its context back when it ends, and a canvas never gets a second one. So each film brings its own.
    const canvas = document.createElement('canvas')
    canvas.className = 'film'
    screen.current!.append(canvas)
    const next = new Film(
      canvas,
      OURS,
      {
        entered: () => (seen = true),
        order: (share) => {
          lanes.style.setProperty('--swap', share.toFixed(4))
          setSide(share < 0.5 ? 'before' : 'after')
        },
        // The page ends after the queue: nobody is refused, no card is cut, no night falls and no clock runs.
        slam: () => undefined,
        card: () => undefined,
        dark: () => undefined,
        clock: () => undefined,
        act: () => undefined,
      },
      still,
    )
    film.current = next
    setFlat(!next.canDraw)
    const survey = () => next.layout(measure(el, canvas, part))
    survey()
    const watch = new ResizeObserver(survey)
    for (const size of [el, canvas]) watch.observe(size)

    const font = document.fonts.load('900 40px "Anybody Variable"').then(
      () => film.current?.letter(),
      () => undefined,
    )
    if (seen || window.scrollY > 40) next.settle()
    else void next.enter(font)
    next.start()

    const move = (e: PointerEvent) => e.pointerType !== 'touch' && next.setPointer(e.clientX, e.clientY)
    const leave = () => next.setPointer(null)
    window.addEventListener('pointermove', move)
    document.documentElement.addEventListener('pointerleave', leave)
    return () => {
      watch.disconnect()
      window.removeEventListener('pointermove', move)
      document.documentElement.removeEventListener('pointerleave', leave)
      next.dispose()
      canvas.remove()
      film.current = null
    }
  }, [still])

  return (
    <div ref={root} className="landing" data-flat={flat || undefined}>
      <div ref={screen} aria-hidden />

      <div className="shell">
        <Header links={LINKS} />
        <main>
          <section data-part="hero" className="hero">
            <div className="shot">
              {flat && <img className="still bow" src={bowDay.src} alt="" />}
              <div data-part="copy" className="copy">
                <Headline as="h1" label="Copy a trader who can’t sell before you." splits={SAY.hero} />
                <p className="lead">
                  Their coins are locked on Solana. When they want out, a horn sounds and you get at least {LEAST} seconds to sell first.
                </p>
                <div className="pair">
                  <Link className="slab yours" href="/ships">
                    See the ships
                  </Link>
                </div>
              </div>
            </div>
            <p className="caption head">
              This is a trader’s ship. Every lit window is someone copying them, and they can all get off before the captain does.
            </p>
          </section>

          <Order side={side} onShow={(to) => film.current?.show(to)} />
        </main>
      </div>
    </div>
  )
}

/** Where everything stands on the page, for the camera. */
function measure(root: HTMLElement, canvas: HTMLElement, part: (name: string) => HTMLElement): Plan {
  const y = window.scrollY
  const box = (name: string) => part(name).getBoundingClientRect()
  const span = (name: string): Span => ({ top: box(name).top + y, height: box(name).height })
  const copy = box('copy')
  const height = canvas.clientHeight
  // The film goes on to a card, a horn and a last scene. They lie below the end of the page, where nobody scrolls.
  const end = root.getBoundingClientRect().bottom + y
  const beyond = (screens: number): Span => ({ top: end + height * screens, height })
  return {
    width: canvas.clientWidth,
    height,
    copy: { top: copy.top + y, right: copy.right },
    hero: span('hero'),
    order: span('order'),
    card: beyond(1),
    horn: beyond(2),
    ballot: beyond(3),
    plastic: { x: 0, y: 0, width: 1, height: 1 },
    sky: 0,
    stand: { top: 0, right: 0 },
    lamp: [0, 0],
  }
}

/** Two in a queue. Once it has been looked at, they change places. */
function Order({ side, onShow }: { side: Side; onShow: (side: Side) => void }) {
  return (
    <section data-part="order" data-side={side} className="order" aria-labelledby="order">
      <div className="order-stage">
        <div className="order-head">
          <Headline id="order" label="Who gets out first?" splits={SAY.order} />
          <div className="where" role="group" aria-label="Who gets out first">
            <button type="button" className="label" data-for="before" aria-pressed={side === 'before'} onClick={() => onShow('before')}>
              Anywhere else
            </button>
            <button type="button" className="label" data-for="after" aria-pressed={side === 'after'} onClick={() => onShow('after')}>
              On LastOut
            </button>
          </div>
        </div>
        <p className="visually-hidden">
          The captain is the trader you copy. Anywhere else the captain can sell first, you see it on the chart and you pay for it. On LastOut you get at least {LEAST} seconds to sell first, and the captain stays locked until your time is up.
        </p>
        <div data-part="lanes" className="lanes" aria-hidden>
          <div className="lane captain">
            <Wall splits={SAY.captain} className="lane-word" />
            <Note before="The trader you copy. They can sell first, and you see it on the chart." after="The trader you copy. Locked until your time is up." />
          </div>
          <div className="lane you">
            <Wall splits={SAY.you} className="lane-word" />
            <Note before="You find out last, so you pay for their exit." after={`You get at least ${LEAST} seconds to sell first.`} />
          </div>
          <p className="rank label">First out</p>
          <p className="rank label last">Last out</p>
        </div>
      </div>
    </section>
  )
}

function Note({ before, after }: { before: string; after: string }) {
  return (
    <p className="lane-note head">
      <span data-for="before">{before}</span>
      <span data-for="after">{after}</span>
    </p>
  )
}
