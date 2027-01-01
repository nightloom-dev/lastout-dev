// Tells TypeScript what a picture is where Next has not written its own declarations yet.
/// <reference types="next/image-types/global" />
'use client'

import { HEADSTART_SECS } from '@lastout/core'
import Link from 'next/link'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CAPTAIN_SHARE } from '../../shared/dazzle/money'
import { useAlarm } from '../../shared/dazzle/ui/alarm-slot'
import { Header } from '../../shared/dazzle/ui/Header'
import { Headline } from '../../shared/dazzle/ui/Headline'
import { useStill } from '../../shared/dazzle/ui/hooks'
import { Plastic } from '../../shared/dazzle/ui/Plastic'
import { Wall } from '../../shared/dazzle/ui/Wall'
import { clock } from '../../shared/dazzle/words'
import type { Act, Span } from './film/cues'
import { Film, type Plan } from './film/film'
import bowDay from './film/stills/bow-day.webp'
import { Foot, Horn, Light } from './night'
import { AfterVote, useBallot, usePoll, VoteLink } from './vote-link'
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
  no: [['NO'], ['N', 'O']],
  crew: [
    ['YOU CAN’T SELL', 'BEFORE YOUR CREW.', 'NO CAPTAIN CAN.'],
    ['YOU CAN’T SELL BEFORE', 'YOUR CREW. NO CAPTAIN CAN.'],
  ],
  order: [['WHO GETS OUT FIRST?'], ['WHO GETS', 'OUT FIRST?']],
  captain: [['CAPTAIN'], ['CAP', 'TAIN']],
  you: [['YOU']],
  why: [
    ['WHY WOULD', 'A TRADER AGREE?'],
    ['WHY WOULD', 'A TRADER', 'AGREE?'],
  ],
}

/** Who gets out first: everywhere else, or here. */
type Side = 'before' | 'after'

/** The curtain opens once per visit. Coming back from another page, the ship is simply there. */
let seen = false

interface Props {
  /** When the server wrote the page, ms. The browser starts from the same moment. */
  now: number
  /** The visitor followed our link in the list of the hackathon. */
  fromList: boolean
}

export function Landing({ now, fromList }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const film = useRef<Film | null>(null)
  const sell = useRef<HTMLButtonElement>(null)
  const still = useStill()
  const [side, setSide] = useState<Side>('before')
  const [pulling, setPulling] = useState(false)
  const [refused, setRefused] = useState(false)
  const [flat, setFlat] = useState(false)
  const poll = usePoll(now)
  const [ballot, setBallot] = useBallot()
  const [act, setAct] = useState<Act>('day')
  const [asking, setAsking] = useState(false)
  // The refusal is open, or the focus is not yet back from it: the vote question has to wait.
  const [held, setHeld] = useState(false)
  const voted = ballot === 'cast'
  const canVote = poll.open && !voted

  useLayoutEffect(() => {
    const el = root.current!
    const part = (name: string) => el.querySelector<HTMLElement>(`[data-part="${name}"]`)!
    const [lanes, timer, call] = [part('lanes'), part('clock'), part('call')]
    // A film gives its context back when it ends, and a canvas never gets a second one. So each film brings its own.
    const canvas = document.createElement('canvas')
    canvas.className = 'film'
    screen.current!.append(canvas)
    const next = new Film(
      canvas,
      OURS,
      {
        entered: () => (seen = true),
        slam: () => {
          setPulling(false)
          setRefused(true)
          setHeld(true)
        },
        order: (share) => {
          lanes.style.setProperty('--swap', share.toFixed(4))
          el.toggleAttribute('data-behind', share < 0.5)
          setSide(share < 0.5 ? 'before' : 'after')
        },
        card: (open) => void el.toggleAttribute('data-card', open !== null),
        dark: (on, deep) => {
          el.toggleAttribute('data-dark', on)
          el.toggleAttribute('data-deep', deep)
        },
        clock: (says, share) => {
          timer.textContent = clock(says * 1000)
          timer.style.setProperty('--left', share.toFixed(4))
        },
        // In the same frame as the picture: one later, and dark words stand on the night.
        act: (to) => flushSync(() => setAct(to)),
      },
      still,
    )
    film.current = next
    setFlat(!next.canDraw)
    const survey = () => {
      // The clock is under the film and the words are over it, so it cannot simply follow them.
      el.style.setProperty('--call', `${call.offsetHeight}px`)
      next.layout(measure(el, canvas, part))
    }
    survey()
    const watch = new ResizeObserver(survey)
    // The words of the last scene change after a vote, and the camera stands by them.
    for (const size of [el, canvas, call, part('stand')]) watch.observe(size)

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

  const trySelling = () => {
    if (pulling) return
    setPulling(true)
    void film.current?.refuse()
  }

  const backToShip = useCallback(() => {
    // The page is inert until the dialog is gone, and nothing inert takes the focus.
    flushSync(() => setRefused(false))
    sell.current?.focus({ preventScroll: true })
    // Only now: a question that opens takes the focus, and gives it back to where it found it.
    setHeld(false)
  }, [])

  useEffect(() => film.current?.setVoted(voted), [voted, still])

  // Someone we sent to the list is back in this tab.
  useEffect(() => {
    if (ballot !== 'asked') return
    const back = () => document.visibilityState === 'visible' && setAsking(true)
    const wait = window.setTimeout(back, 1500)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearTimeout(wait)
      document.removeEventListener('visibilitychange', back)
    }
  }, [ballot])

  const answer = (value: 'cast' | 'none') => {
    // The words change first: they decide how high the scene is, and what there is to give the focus to.
    flushSync(() => {
      setAsking(false)
      setBallot(value)
    })
    const find = (what: string) => root.current!.querySelector<HTMLElement>(what)
    if (value === 'none') {
      // The button in the corner was taken away while we asked: then it is a new one.
      if (document.activeElement === document.body) find('.pin .slab')?.focus({ preventScroll: true })
      return
    }
    const stage = find('[data-part="ballot"]')!
    window.scrollTo(0, stage.getBoundingClientRect().top + window.scrollY)
    stage.focus({ preventScroll: true })
  }

  const inSight = usePresence(root)
  const alarm = useAlarm()
  return (
    <div ref={root} className="landing" data-flat={flat || undefined}>
      {alarm}
      <div ref={screen} aria-hidden />

      <div className="shell" inert={refused}>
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
                  <button ref={sell} type="button" className="slab danger" aria-describedby="sell-note" disabled={pulling} onClick={trySelling}>
                    {pulling ? 'Selling…' : 'Sell first'}
                  </button>
                  {canVote && <VoteLink fromList={fromList} />}
                  <Link className={canVote ? 'slab' : 'slab yours'} href="/ships">
                    See the ships
                  </Link>
                </div>
                <p id="sell-note" className="small aside">
                  Play the trader: try to sell before your crew.
                </p>
              </div>
            </div>
            <p className="caption head">
              This is a trader’s ship. Every lit window is someone copying them, and they can all get off before the captain does.
            </p>
          </section>

          <Order side={side} onShow={(to) => film.current?.show(to)} />
          <Cut />
          <Horn act={act} flat={flat} />
          <Light poll={poll} voted={voted} fromList={fromList} flat={flat} onEager={(on) => film.current?.setEager(on)} />
        </main>
        <Foot />
      </div>

      {refused && <Refusal onClose={backToShip} />}
      {canVote && !inSight && !refused && !asking && (
        <aside className="pin" aria-label="Vote">
          <VoteLink fromList={fromList} />
        </aside>
      )}
      {canVote && asking && !held && <AfterVote onCast={() => answer('cast')} onClose={() => answer('none')} />}
    </div>
  )
}

/** Where everything stands on the page, for the camera. */
function measure(root: HTMLElement, canvas: HTMLElement, part: (name: string) => HTMLElement): Plan {
  const y = window.scrollY
  const box = (name: string) => part(name).getBoundingClientRect()
  const span = (name: string): Span => ({ top: box(name).top + y, height: box(name).height })
  const [copy, words] = [box('copy'), box('stand')]
  const [stage, card] = [box('cut-stage'), box('plastic')]
  const timer = part('clock')
  const ballot = span('ballot')
  const vote = part('ballot').querySelector('.slab')!.getBoundingClientRect()
  const height = canvas.clientHeight
  return {
    width: canvas.clientWidth,
    height,
    copy: { top: copy.top + y, right: copy.right },
    hero: span('hero'),
    order: span('order'),
    card: span('cut'),
    horn: span('horn'),
    ballot,
    plastic: { x: card.left - stage.left, y: card.top - stage.top, width: card.width, height: card.height },
    sky: timer.offsetTop + timer.offsetHeight * 0.45,
    stand: { top: words.top + y - ballot.top, right: words.right },
    lamp: [vote.right, vote.top + vote.height / 2 + y - ballot.top],
  }
}

/** One of the buttons that belong to the page is on the screen, or the page is over. */
function usePresence(root: { current: HTMLElement | null }): boolean {
  const [on, setOn] = useState(true)
  useEffect(() => {
    const shown = new Set<Element>()
    const eye = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) shown.add(e.target)
        else shown.delete(e.target)
      }
      setOn(shown.size > 0)
    })
    for (const el of root.current!.querySelectorAll('.hero .pair, .ballot, .foot')) eye.observe(el)
    return () => eye.disconnect()
  }, [root])
  return on
}

// ------------------------------------------------------------------- scenes

export function Refusal({ onClose }: { onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    button.current?.focus({ preventScroll: true })
    const html = document.documentElement
    html.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => {
      html.style.overflow = ''
      window.removeEventListener('keydown', key)
    }
  }, [onClose])
  return (
    <div className="denial" role="alertdialog" aria-modal="true" aria-labelledby="no" aria-describedby="no-text">
      <Wall splits={SAY.no} className="shout" />
      <div className="denial-words">
        <Headline id="no" label="No. You can’t sell before your crew. No captain can." splits={SAY.crew} />
        <div id="no-text" className="denial-text">
          <p className="head">withdraw() fails: PassengersAboard</p>
          <p className="small">
            This was a picture: nothing was sent. On a ship’s page, Simulate Betrayal puts the same question to the program on Solana.
          </p>
        </div>
        <div className="pair">
          <button ref={button} type="button" className="slab" onClick={onClose}>
            Back to the ship
          </button>
          <Link className="slab yours" href="/ships">
            See the ships
          </Link>
        </div>
      </div>
    </div>
  )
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

/** The virtual card is cut out of the hull. The words were behind it all the time. */
function Cut() {
  return (
    <section data-part="cut" className="cut" aria-labelledby="cut">
      <div className="cut-copy">
        <div className="cut-words">
          <Headline id="cut" label="Why would a trader agree?" splits={SAY.why} />
          <p className="lead">
            Because you pay them to stay. {CAPTAIN_SHARE * 100}% of our fee on every trade their crew makes goes to the captain, who can take it to a virtual card. They don’t need to dump on you to get paid.
          </p>
          <p className="small soft">
            Guests see a sandbox card. No real money moves on it. The lock has limits: <Link href="/how">see what it can’t stop</Link>.
          </p>
          <div className="pair">
            <Link className="slab" href="/launch">
              Launch a ship
            </Link>
          </div>
        </div>
      </div>
      <div data-part="cut-stage" className="cut-stage">
        <div data-part="plastic" className="cut-card">
          <Plastic address={OURS} state="live" back={false} />
        </div>
      </div>
    </section>
  )
}
