import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import './landing.css'
import { demoAddress } from '../data/demo'
import type { Ballot, Poll } from '../data/vote'
import { HEADSTART, type Act, type Span } from '../film/cues'
import { Film, type Plan } from '../film/film'
import bowDay from '../film/stills/bow-day.webp'
import bowNight from '../film/stills/bow-night.webp'
import bowYours from '../film/stills/bow-yours.webp'
import sideDay from '../film/stills/side-day.webp'
import sideNight from '../film/stills/side-night.webp'
import { AlarmBand } from '../ui/Alarm'
import { Header } from '../ui/Header'
import { Headline } from '../ui/Headline'
import { useStill } from '../ui/hooks'
import { Plastic } from '../ui/Plastic'
import { AfterVote, useBallot, usePoll, VoteLink } from '../ui/Vote'
import { Wall } from '../ui/Wall'

/** The paint of our own ship: rays burst from the bow. */
const OURS = demoAddress('g9')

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
  wants: [['THE CAPTAIN WANTS OUT.'], ['THE CAPTAIN', 'WANTS OUT.']],
  dark: [
    ['THE SHIP IS DARK.', 'LIGHT A WINDOW.'],
    ['THE SHIP', 'IS DARK.', 'LIGHT A', 'WINDOW.'],
  ],
  lit: [
    ['YOUR WINDOW', 'IS LIT.'],
    ['YOUR', 'WINDOW', 'IS LIT.'],
  ],
  closed: [
    ['THE VOTE', 'IS OVER.'],
    ['THE', 'VOTE IS', 'OVER.'],
  ],
}

const LIMITS = 'The lock holds the coins on the ship. It can’t stop a second wallet, and it can’t stop a falling market.'

/** After the horn, act by act. */
const ACTS: { act: Act; splits: string[][]; text: string }[] = [
  {
    act: 'headstart',
    splits: [['YOU GET OUT FIRST.'], ['YOU GET', 'OUT FIRST.']],
    text: 'Every light is someone aboard, and the pink one is you. The captain can only watch: their coins are still locked.',
  },
  {
    act: 'alone',
    splits: [['NOW THE CAPTAIN MAY GO.'], ['NOW THE', 'CAPTAIN MAY GO.']],
    text: 'Everyone is off. Not a second earlier: Solana checks that, not us.',
  },
  { act: 'out', splits: [['LAST OUT.'], ['LAST', 'OUT.']], text: LIMITS },
]

/** Who gets out first: everywhere else, or here. */
type Side = 'before' | 'after'

/** The curtain opens once per visit. Coming back from another page, the ship is simply there. */
let seen = false

export function Landing() {
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const film = useRef<Film | null>(null)
  const sell = useRef<HTMLButtonElement>(null)
  const still = useStill()
  const poll = usePoll()
  const [ballot, setBallot] = useBallot()
  const [side, setSide] = useState<Side>('before')
  const [act, setAct] = useState<Act>('day')
  const [pulling, setPulling] = useState(false)
  const [refused, setRefused] = useState(false)
  const [asking, setAsking] = useState(false)
  const [flat, setFlat] = useState(false)
  const voted = ballot === 'cast'
  /** What had the focus before we asked about the vote. */
  const held = useRef<Element | null>(null)

  useLayoutEffect(() => {
    const el = root.current!
    const part = (name: string) => el.querySelector<HTMLElement>(`[data-part="${name}"]`)!
    const [lanes, clock, call] = [part('lanes'), part('clock'), part('call')]
    const next = new Film(
      canvas.current!,
      OURS,
      {
        entered: () => (seen = true),
        slam: () => {
          setPulling(false)
          setRefused(true)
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
          clock.textContent = `${Math.floor(says / 60)}:${String(says % 60).padStart(2, '0')}`
          clock.style.setProperty('--left', share.toFixed(4))
        },
        // In the same frame as the picture: one later, and dark words stand on the night.
        act: (next) => flushSync(() => setAct(next)),
      },
      still,
    )
    film.current = next
    if (import.meta.env.DEV) (window as unknown as { film: Film }).film = next
    setFlat(!next.canDraw)
    const survey = () => {
      // The clock is under the film and the words are over it, so it cannot simply follow them.
      el.style.setProperty('--call', `${call.offsetHeight}px`)
      next.layout(measure(el, canvas.current!, part))
    }
    survey()
    const watch = new ResizeObserver(survey)
    for (const size of [el, canvas.current!, call]) watch.observe(size)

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
      film.current = null
    }
  }, [still])

  useEffect(() => film.current?.setVoted(voted), [voted, still])

  // Someone we sent to the list is back in this tab.
  useEffect(() => {
    if (ballot !== 'asked') return
    const back = () => {
      if (document.visibilityState !== 'visible') return
      held.current = document.activeElement
      setAsking(true)
    }
    const wait = window.setTimeout(back, 1500)
    document.addEventListener('visibilitychange', back)
    return () => {
      window.clearTimeout(wait)
      document.removeEventListener('visibilitychange', back)
    }
  }, [ballot])

  const cast = () => {
    // The words change first: they decide how high the scene is.
    flushSync(() => {
      setAsking(false)
      setBallot('cast')
    })
    const stage = root.current!.querySelector<HTMLElement>('[data-part="ballot"]')!
    window.scrollTo(0, stage.getBoundingClientRect().top + window.scrollY)
    stage.focus({ preventScroll: true })
  }

  const notYet = () => {
    flushSync(() => {
      setAsking(false)
      setBallot('none')
    })
    // The button in the corner was taken away while we asked: then it is a new one.
    const { current: from } = held
    const to = from?.isConnected ? from : root.current!.querySelector('.pin .slab')
    if (to instanceof HTMLElement) to.focus({ preventScroll: true })
  }

  const trySelling = () => {
    if (pulling) return
    setPulling(true)
    void film.current?.refuse()
  }

  const backToShip = useCallback(() => {
    // The page is inert until the dialog is gone, and nothing inert takes the focus.
    flushSync(() => setRefused(false))
    sell.current?.focus({ preventScroll: true })
  }, [])

  const visible = usePresence(root)
  return (
    <div ref={root} className="landing" data-flat={flat || undefined}>
      <canvas key={String(still)} ref={canvas} className="film" aria-hidden />
      <AlarmBand watching={null} />

      <div className="shell" inert={refused}>
        <Header page="landing" />
        <main>
          <section data-part="hero" className="hero">
            <div className="frame">
              {flat && <img className="still bow" src={bowDay} alt="" />}
              <div data-part="copy" className="copy">
                <Headline as="h1" label="Copy a trader who can’t sell before you." splits={SAY.hero} />
                <p className="lead">
                  Their coins are locked on Solana. When they want out, a horn sounds and you get {HEADSTART} seconds to sell first.
                </p>
                <div className="pair">
                  <button ref={sell} type="button" className="slab danger" aria-describedby="sell-note" disabled={pulling} onClick={trySelling}>
                    {pulling ? 'Selling…' : 'Sell first'}
                  </button>
                  <VoteLink poll={poll} />
                </div>
                <p id="sell-note" className="small aside">
                  Play the trader: try to sell before your crew.
                </p>
              </div>
            </div>
            <p className="caption head">
              This is a trader’s ship. Every lit window is someone copying them, and they all get off before the captain does.
            </p>
          </section>

          <Order side={side} onShow={(to) => film.current?.show(to)} />
          <Cut />
          <Horn act={act} flat={flat} />
          <Light ballot={ballot} poll={poll} flat={flat} onEager={(on) => film.current?.setEager(on)} />
        </main>
        <Foot />
      </div>

      {!visible && !asking && !refused && poll.open && !voted && (
        <div className="pin">
          <VoteLink poll={poll} />
        </div>
      )}
      {asking && <AfterVote onCast={cast} onClose={notYet} />}
      {refused && <Refusal poll={poll} onClose={backToShip} />}
    </div>
  )
}

/** Where everything stands on the page, for the camera. */
function measure(root: HTMLElement, canvas: HTMLElement, part: (name: string) => HTMLElement): Plan {
  const y = window.scrollY
  const box = (name: string) => part(name).getBoundingClientRect()
  const span = (name: string): Span => ({ top: box(name).top + y, height: box(name).height })
  const [copy, stage, card, words] = [box('copy'), box('cut-stage'), box('plastic'), box('stand')]
  const clock = part('clock')
  const ballot = span('ballot')
  const vote = root.querySelector('[data-part="ballot"] .slab')!.getBoundingClientRect()
  return {
    width: canvas.clientWidth,
    height: canvas.clientHeight,
    copy: { top: copy.top + y, right: copy.right },
    hero: span('hero'),
    order: span('order'),
    card: span('cut'),
    horn: span('horn'),
    ballot,
    plastic: { x: card.left - stage.left, y: card.top - stage.top, width: card.width, height: card.height },
    sky: clock.offsetTop + clock.offsetHeight * 0.45,
    stand: { top: words.top + y - ballot.top, right: words.right },
    lamp: [vote.right, vote.top + vote.height / 2 + y - ballot.top],
  }
}

/** One of the two vote buttons that belong to the page is on the screen. */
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
    for (const el of root.current!.querySelectorAll('.copy .pair, [data-part="ballot"], .foot')) eye.observe(el)
    return () => eye.disconnect()
  }, [root])
  return on
}

// ------------------------------------------------------------------- scenes

function Refusal({ poll, onClose }: { poll: Poll; onClose: () => void }) {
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
    <div className="refusal" role="alertdialog" aria-modal="true" aria-labelledby="no" aria-describedby="no-text">
      <Wall splits={SAY.no} className="shout" />
      <div className="verdict">
        <div id="no">
          <Headline label="No. You can’t sell before your crew. No captain can." splits={SAY.crew} />
        </div>
        <div id="no-text" className="verdict-text">
          <p className="head">withdraw() failed: PassengersAboard</p>
          <p className="small">Demo: this ran in your browser. The mainnet program is not connected yet.</p>
        </div>
        <div className="pair">
          <button ref={button} type="button" className="slab" onClick={onClose}>
            Back to the ship
          </button>
          <VoteLink poll={poll} />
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
          <div id="order">
            <Headline label="Who gets out first?" splits={SAY.order} />
          </div>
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
          The captain is the trader you copy. Anywhere else the captain sells first, you see it on the chart and you pay for it. On LastOut you get {HEADSTART} seconds to sell first, and the captain stays locked until your time is up.
        </p>
        <div data-part="lanes" className="lanes" aria-hidden>
          <div className="lane captain">
            <Wall splits={SAY.captain} className="lane-word" />
            <Note before="The trader you copy. They sell first, and you see it on the chart." after="The trader you copy. Locked until your time is up." />
          </div>
          <div className="lane you">
            <Wall splits={SAY.you} className="lane-word" />
            <Note before="You find out last, so you pay for their exit." after={`You get ${HEADSTART} seconds to sell first.`} />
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
          <div id="cut">
            <Headline label="Why would a trader agree?" splits={SAY.why} />
          </div>
          <p className="lead">
            Because you pay them to stay. 80% of our fee on every trade their crew makes goes to the captain’s virtual card. They don’t need to dump on you to get paid.
          </p>
          <p className="small soft">The card works in the Vibed sandbox today. No real money moves.</p>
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

/**
 * The horn cannot be heard here, so it is seen: night runs out of the funnel and
 * over the words, because they stand under the film. What is said after that
 * stands on top of it.
 */
function Horn({ act, flat }: { act: Act; flat: boolean }) {
  const before = act === 'day' || act === 'dusk'
  const still = before ? sideDay : act === 'headstart' ? sideNight : null
  return (
    <section data-part="horn" className="horn" aria-labelledby="horn">
      <div className="abyss" />
      <div className="horn-under" aria-hidden>
        <div className="call" data-on={before || undefined}>
          <Headline as="p" splits={SAY.wants} />
          <p className="lead">Before they can sell, the horn has to sound. It reaches everyone aboard.</p>
        </div>
        <p data-part="clock" className="clock" data-on={act === 'headstart' || undefined}>
          2:00
        </p>
      </div>
      <div className="horn-over">
        <div className="visually-hidden">
          <h2 id="horn">The captain wants out</h2>
          <p>
            A captain who wants to sell has to blow the horn first. Then the crew has {HEADSTART} seconds to get out while the captain’s coins stay locked. Only when everyone is off or the time is up may the captain sell. {LIMITS}
          </p>
        </div>
        {ACTS.map((a) => (
          <div key={a.act} data-part={a.act === 'headstart' ? 'call' : undefined} className="call" data-act={a.act} data-on={a.act === act || undefined} aria-hidden>
            <Headline as="p" splits={a.splits} />
            <p className="lead">{a.text}</p>
          </div>
        ))}
        {flat && still && <img className="still side" src={still} alt="" />}
      </div>
    </section>
  )
}

/** The end: a dark ship, a searchlight in the visitor's hand, and one thing left to do. */
function Light({ ballot, poll, flat, onEager }: { ballot: Ballot; poll: Poll; flat: boolean; onEager: (on: boolean) => void }) {
  const voted = ballot === 'cast'
  const [title, splits] = !poll.open
    ? ['The vote is over.', SAY.closed]
    : voted
      ? ['Your window is lit.', SAY.lit]
      : ['The ship is dark. Light a window.', SAY.dark]
  let words: ReactNode
  if (!poll.open) words = <p className="lead">Thank you to everyone who lit a window. The terminal stays open.</p>
  else if (voted) words = <p className="lead">It is the pink one. Thank you. The terminal is a demo for now, so go aboard and look around: nothing you press there costs money.</p>
  else words = <p className="lead">LastOut is in the Vibed hackathon. Community choice goes to the project with the most real users and votes.</p>
  return (
    <section data-part="ballot" className="ballot" tabIndex={-1} aria-labelledby="ballot">
      <div className="frame">
        {flat && <img className="still bow" src={voted ? bowYours : bowNight} alt="" />}
        <div data-part="stand" className="copy">
          <div id="ballot">
            <Headline key={title} label={title} splits={splits} />
          </div>
          {words}
          <div className="pair">
            <VoteLink poll={poll} onEager={onEager} />
          </div>
          {poll.open && !voted && (
            <>
              <p className="small aside">Sign in with your email, then press ↑ next to LastOut until it turns green.</p>
              <p className="closes" style={{ '--left': poll.share } as CSSProperties}>
                <span className="label">Voting closes in</span> <b className="clock">{poll.left}</b>
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  )
}

function Foot() {
  return (
    <footer className="foot">
      <nav aria-label="Pages">
        <a href="#terminal">Terminal</a>
        <a href="#launch">Launch a ship</a>
        <a href="#captains">Captains</a>
        <a href="#card">Virtual card</a>
        <a href="#system">How the lock works</a>
      </nav>
      <p className="small">
        Demo build. Ships, prices and wallets are generated in your browser, and nothing is traded. The lock covers one position on Solana. It is not a promise that a trade will make money.
      </p>
    </footer>
  )
}
