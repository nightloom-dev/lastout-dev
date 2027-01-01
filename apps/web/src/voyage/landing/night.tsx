import { HEADSTART_SECS } from '@lastout/core'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import { Headline } from '../../shared/dazzle/ui/Headline'
import { clock } from '../../shared/dazzle/words'
import type { Act } from './film/cues'
import bowNight from './film/stills/bow-night.webp'
import bowYours from './film/stills/bow-yours.webp'
import sideDay from './film/stills/side-day.webp'
import sideNight from './film/stills/side-night.webp'
import type { Poll } from './vote'
import { VoteLink } from './vote-link'

const LEAST = HEADSTART_SECS.min

const LIMITS = 'The lock holds the coins on the ship. It can’t stop a second wallet, and it can’t stop a falling market.'

const WANTS = [['THE CAPTAIN WANTS OUT.'], ['THE CAPTAIN', 'WANTS OUT.']]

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
    text: 'Everyone is off or the time is up. Not a second earlier: Solana checks that, not us.',
  },
  { act: 'out', splits: [['LAST OUT.'], ['LAST', 'OUT.']], text: LIMITS },
]

/** The last scene: before a vote, after it, and when there is nothing left to vote for. */
const ENDS = {
  dark: {
    title: 'The ship is dark. Light a window.',
    splits: [
      ['THE SHIP IS DARK.', 'LIGHT A WINDOW.'],
      ['THE SHIP', 'IS DARK.', 'LIGHT A', 'WINDOW.'],
    ],
    text: 'LastOut is in the Vibed hackathon. Community choice goes to the project with the most real users and votes.',
  },
  lit: {
    title: 'Your window is lit.',
    splits: [
      ['YOUR WINDOW', 'IS LIT.'],
      ['YOUR', 'WINDOW', 'IS LIT.'],
    ],
    text: 'It is the pink one. Thank you. Now go aboard and look around.',
  },
  closed: {
    title: 'The vote is over.',
    splits: [
      ['THE VOTE', 'IS OVER.'],
      ['THE', 'VOTE IS', 'OVER.'],
    ],
    text: 'Thank you to everyone who voted. The ships are still here, so go aboard and look around.',
  },
}

const PAGES = [
  ['/ships', 'Ships'],
  ['/launch', 'Launch a ship'],
  ['/captains', 'Captains'],
  ['/cards', 'Virtual card'],
  ['/how', 'How the lock works'],
] as const

/**
 * The horn cannot be heard here, so it is seen: night runs out of the funnel and
 * over the words, because they stand under the film. What is said after that
 * stands on top of it.
 */
export function Horn({ act, flat }: { act: Act; flat: boolean }) {
  const before = act === 'day' || act === 'dusk'
  const still = before ? sideDay : act === 'headstart' ? sideNight : null
  return (
    <section data-part="horn" className="horn" aria-labelledby="horn">
      <div className="abyss" />
      <div className="horn-under" aria-hidden>
        <div className="call" data-on={before || undefined}>
          <Headline as="p" splits={WANTS} />
          <p className="lead">While you are aboard, they can’t sell until the horn has sounded.</p>
        </div>
        <p data-part="clock" className="clock" data-on={act === 'headstart' || undefined}>
          {clock(LEAST * 1000)}
        </p>
      </div>
      <div className="horn-over">
        <div className="visually-hidden">
          <h2 id="horn">The captain wants out</h2>
          <p>
            A captain who wants to sell while someone is aboard has to blow the horn first. Then the crew has at least {LEAST} seconds to get out while the captain’s coins stay locked. Only when everyone is off or the time is up may the captain sell. {LIMITS}
          </p>
        </div>
        {ACTS.map((a) => (
          <div key={a.act} data-part={a.act === 'headstart' ? 'call' : undefined} className="call" data-act={a.act} data-on={a.act === act || undefined} aria-hidden>
            <Headline as="p" splits={a.splits} />
            <p className="lead">{a.text}</p>
          </div>
        ))}
        {flat && still && <img className="still side" src={still.src} alt="" />}
      </div>
    </section>
  )
}

interface LightProps {
  poll: Poll
  voted: boolean
  fromList: boolean
  flat: boolean
  /** Somebody is about to press the button. */
  onEager: (on: boolean) => void
}

/** The end: a dark ship, a searchlight in the visitor's hand, and one thing left to do. */
export function Light({ poll, voted, fromList, flat, onEager }: LightProps) {
  const end = !poll.open ? 'closed' : voted ? 'lit' : 'dark'
  const { title, splits, text } = ENDS[end]
  const near = {
    onPointerEnter: () => onEager(true),
    onPointerLeave: () => onEager(false),
    onFocus: () => onEager(true),
    onBlur: () => onEager(false),
  }
  return (
    <section data-part="ballot" className="ballot" tabIndex={-1} aria-labelledby="ballot">
      <div className="shot">
        {flat && <img className="still bow" src={(voted ? bowYours : bowNight).src} alt="" />}
        <div data-part="stand" className="copy">
          <Headline key={end} id="ballot" label={title} splits={splits} />
          <p className="lead">{text}</p>
          <div className="pair">
            {end === 'dark' ? (
              <VoteLink fromList={fromList} {...near} />
            ) : (
              <Link className="slab yours" href="/ships" {...near}>
                Go aboard
              </Link>
            )}
          </div>
          {end === 'dark' && (
            <>
              <p className="small">Sign in to Vibed, then press ↑ next to LastOut until it turns green.</p>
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

export function Foot() {
  return (
    <footer className="foot">
      <nav aria-label="Pages">
        {PAGES.map(([to, name]) => (
          <Link key={to} href={to}>
            {name}
          </Link>
        ))}
      </nav>
      <p className="small">The lock covers one position on Solana. It is not a promise that a trade will make money.</p>
    </footer>
  )
}
