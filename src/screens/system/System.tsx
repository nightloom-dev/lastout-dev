import { useEffect, useRef, type ReactNode } from 'react'
import { useHarbour } from '../../data/harbour'
import { FEE, VIBED } from '../../data/money'
import { factsOf, stakeOf, type Voyage } from '../../data/voyage'
import { count, stretchOf, usd } from '../../data/words'
import { HEADSTART, LONGEST, SEAT, STAKE } from '../../data/world'
import { toShip } from '../../routes'
import { Frame } from '../../ui/Frame'
import { Headline } from '../../ui/Headline'
import { useDesk, useSide, useStill } from '../../ui/hooks'
import { OpenSeaStrip, ShipPicture } from '../../ui/Pictures'
import { Lines } from '../../ui/Pier'
import { nameOf } from '../voyage/Day'
import { Tale, useStory, type Story } from './Tale'
import './system.css'

/** How the lock works, what it can't do, and where to check both. */
export function System({ part }: { part: string | null }) {
  const harbour = useHarbour()
  const { world } = harbour
  const still = useStill()
  // The ship that is shown stays the same one while you read.
  const first = useRef<{ world: unknown; ship: Voyage } | null>(null)
  if (first.current?.world !== world) first.current = { world, ship: harbour.flagship }
  const { ship } = first.current!
  const story = useStory(stakeOf(ship))
  const hero = useRef<HTMLElement>(null)

  // A link can lead to one part of the page. The picture above it is still finding its height, so look twice.
  useEffect(() => {
    if (!part) return
    const go = () => document.getElementById(part)?.scrollIntoView()
    go()
    const again = window.setTimeout(go, 160)
    return () => clearTimeout(again)
  }, [part])

  const toTop = () => window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
  const betray = () => {
    const far = window.scrollY > 200
    toTop()
    window.setTimeout(story.betray, far && !still ? 450 : 0)
  }

  return (
    <Frame
      page="system"
      className="how"
      night={story.shade === 'night'}
      spreading={story.shade === 'turning'}
      pierLabel="Try to break it"
      scene={story.refusal === 'told' ? 'told' : ''}
      away={hero}
      pier={
        <>
          <button type="button" className="pier-ship" onClick={toTop}>
            <b>One voyage</b>
            <span>from open sea to the last light</span>
          </button>
          <Try story={story} ship={ship} onBetray={betray} />
        </>
      }
    >
      <h1 className="visually-hidden">How the lock works</h1>
      <section ref={hero} aria-label="One voyage, from beginning to end">
        <Tale story={story} address={ship.address} />
      </section>
      <div className="how-rest">
        <Cant />
        <Pair ship={ship} />
        <Check />
      </div>
    </Frame>
  )
}

/** The promise, and a button that tries to break it. */
function Try({ story, ship, onBetray }: { story: Story; ship: Voyage; onBetray: () => void }) {
  const { now } = useHarbour()
  const side = useSide()
  const desk = useDesk()
  const { refusal } = story
  const busy = refusal === 'pulling' || refusal === 'shut' || refusal === 'closing'
  const facts = factsOf(ship, now)
  if (refusal === 'told')
    return (
      <>
        <h2 className="title verdict" tabIndex={-1} data-arrive>
          The program said no
        </h2>
        <div className="refusal how-no" role="alert">
          <p>
            <b>withdraw() failed: PassengersAboard (6000)</b>
          </p>
          {side && (
            <ol>
              <li>Instruction: Withdraw</li>
              <li>AnchorError occurred. Error Code: PassengersAboard. Error Number: 6000.</li>
              <li>failed: custom program error: 0x1770</li>
            </ol>
          )}
        </div>
        <p className="why">
          {nameOf(ship.captain)} tried to take {usd(facts.stakeUsd)} out of {ship.symbol} while {count(facts.wallets, 'wallet is', 'wallets are')} aboard, and the horn has not sounded.
        </p>
        <a className="slab go calm-go" href={toShip(ship.address)}>
          See the {ship.symbol} ship
        </a>
        <button type="button" className="link back" onClick={onBetray}>
          Try again
        </button>
        {desk && <p className="aside-note">Demo: this ran in your browser. The program is not on mainnet yet.</p>}
      </>
    )
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        The captain can’t leave first
      </h2>
      <p className="why">{side ? 'Everything on this page comes from that one rule. Try to break it: take the captain’s money out while a crew is aboard.' : 'Try to break it: take the captain’s money out while a crew is aboard.'}</p>
      <button type="button" className="slab danger go calm-go" disabled={busy} onClick={onBetray}>
        Simulate Betrayal
      </button>
      {side && (
        <Lines
          rows={[
            ['A captain locks', `${usd(STAKE.min)} to ${usd(STAKE.max)}`],
            ['A seat', `from ${usd(SEAT.min)}`],
            ['Headstart for the crew', `${HEADSTART.min / 60} to ${HEADSTART.max / 60} minutes`],
            ['Longest voyage', `${LONGEST / 86_400} days`],
            ['Fee on every trade', `${(FEE * 100).toFixed(1)}% + ${(VIBED * 100).toFixed(1)}% Vibed`],
            ['The captain gets', '80% of our 1.0%'],
          ]}
        />
      )}
      {desk && (
        <p className="aside-note">
          Nothing is signed here and no wallet is needed. Once the program is live, the same button asks Solana itself.
        </p>
      )}
    </>
  )
}

/** What the lock is not. The title is the first half of every sentence. */
function Cant() {
  const harbour = useHarbour()
  // The ship whose captain kept the most outside the lock is the best example.
  const loose = harbour.atSea
    .filter((v) => v.hornAt === null)
    .map((v) => ({ v, usd: v.looseCoins * v.market.price }))
    .sort((a, b) => b.usd - a.usd)[0]
  const rows: [can: string, why: ReactNode][] = [
    ['see another wallet', 'A captain can hold the same coin somewhere else and sell it there. Nobody can rule that out. It does show in what their crews made, and that number stays on their profile.'],
    [
      'hold what was kept outside',
      <>
        A captain may lock only a part of what they bought. The rest is theirs to sell at any moment, so every ship says how much it is.
        {loose && loose.usd >= 1 && (
          <>
            {' '}
            On <a href={toShip(loose.v.address)}>{loose.v.symbol}</a> it is {usd(Math.round(loose.usd))} right now.
          </>
        )}
      </>,
    ],
    ['stop a price from falling', 'You leave before the captain, and that is all it promises. If the coin falls, everybody aboard loses, and the captain loses more.'],
    ['overrule an issuer', 'The company behind a tokenized stock can freeze it for everybody, the lock included. Other coins with such a switch can’t sail at all.'],
    [
      'vouch for us',
      `The program has had no outside audit. That is why a captain locks ${usd(STAKE.max)} at most, why your money never goes through it, and why it opens after ${LONGEST / 86_400} days whatever happens.`,
    ],
  ]
  return (
    <section id="limits" className="how-cant" aria-labelledby="cant-title">
      <Headline id="cant-title" as="h2" label="The lock can’t" splits={[['THE LOCK CAN’T']]} className="how-cant-title" />
      <dl>
        {rows.map(([can, why]) => (
          <div key={can}>
            <dt>{can}</dt>
            <dd>{why}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

/** The same paint twice: under the lock, and on the open sea. Under each, who left first there. */
function Pair({ ship }: { ship: Voyage }) {
  const harbour = useHarbour()
  const { atSea, world, now } = harbour
  const facts = atSea.map((v) => factsOf(v, now))
  const wallets = new Set(atSea.flatMap((v) => v.seats.filter((s) => !s.out).map((s) => s.wallet))).size
  const sum = (key: 'crewUsd' | 'stakeUsd') => facts.reduce((all, f) => all + f[key], 0)
  const { whales, past } = world
  const quick = whales.reduce((all, w) => all + w.quickSales, 0)
  const since = now - Math.min(...whales.map((w) => w.at))
  const ours: [string, string, string][] = [
    ['Ships at sea', String(atSea.length), '#ships'],
    ['Wallets aboard', wallets.toLocaleString('en-US'), '#ships'],
    ['Their money', usd(Math.round(sum('crewUsd'))), '#ships'],
    ['Captains’ own money, locked', usd(Math.round(sum('stakeUsd'))), '#captains'],
  ]
  const theirs: [string, string, string][] = [
    [`Big buys, last ${stretchOf(since)}`, String(whales.length), '#ships'],
    ['For', usd(whales.reduce((all, w) => all + w.usd, 0)), '#ships'],
    ['Locked by them', '$0', '#ships'],
  ]
  return (
    <section className="how-pair" aria-label="With a lock and without one">
      <div>
        <ShipPicture address={ship.address} turn={0} mirror={0} pad={0} fill={0.43} label="A painted ship: under the lock the stripes stand still" />
        <h2 className="title">Under the lock</h2>
        <p className="how-sum">
          <b>0 of {past.length}</b>
        </p>
        <p className="how-what">captains sold before their crew, on the voyages that have come home. The program does not let them.</p>
        <Count rows={ours} />
      </div>
      <div>
        <OpenSeaStrip address={ship.address} units={1034} />
        <h2 className="title">On the open sea</h2>
        <p className="how-sum">
          <b>
            {quick} of {whales.length * 20}
          </b>
        </p>
        <p className="how-what">big buys were sold again within five minutes. These are the last twenty of each wallet that has just bought for $500 or more.</p>
        <Count rows={theirs} />
      </div>
      <p className="how-note small">Both are demo data. What happens on our ships and what happens on the open market is counted apart, here and everywhere else.</p>
    </section>
  )
}

/** Every number leads to the list it was counted from. */
const Count = ({ rows }: { rows: [name: string, value: string, to: string][] }) => (
  <dl className="how-count">
    {rows.map(([name, value, to]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>
          <a href={to} aria-label={`${name}: ${value}`}>
            {value}
          </a>
        </dd>
      </div>
    ))}
  </dl>
)

/** Where the proof will be. None of it is there yet, and the page says so. */
function Check() {
  const rows: [what: string, text: string, state: string][] = [
    ['The program', 'captain_protocol on Solana. It holds the captain’s coins and the hour of the horn, and the crew’s money never goes through it.', 'not on mainnet yet'],
    ['Every lock', 'Each voyage has an account of its own on the chain, and its ship will link to it.', 'with the program'],
    ['The source', 'Open, with its interface verified and a recipe that rebuilds exactly what is running.', 'with the program'],
    ['The key', 'Who can change the program, and how many people have to agree to it.', 'will be named here'],
  ]
  return (
    <section id="check" className="how-check" aria-labelledby="check-title">
      <h2 id="check-title" className="title">
        Don’t take our word for it
      </h2>
      <p className="lead">When the program is on mainnet, every line here becomes a link. Until then this whole site is a demo, and everything in it was made up in your browser.</p>
      <ul>
        {rows.map(([what, text, state]) => (
          <li key={what}>
            <b className="head">{what}</b>
            <span>{text}</span>
            <i>{state}</i>
          </li>
        ))}
      </ul>
      <p className="how-links">
        <a href="#launch">Launch a ship</a>
        <a href="#about">Front page</a>
        <a href="#design">The design system</a>
      </p>
    </section>
  )
}
