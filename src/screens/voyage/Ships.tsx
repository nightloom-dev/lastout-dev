import { useMemo, useState } from 'react'
import { useHarbour } from '../../data/harbour'
import { GATE_WORDS, mayBoard, STAND_WORDS } from '../../data/verdict'
import { crewAtHorn, factsOf, notesOf, standingOf, type Note, type PastVoyage, type Voyage } from '../../data/voyage'
import { ago, clock, count, day, hour, large, moment, percent, price, short, stretchOf, usd, widthOf } from '../../data/words'
import type { Kind } from '../../data/verdict'
import { toCaptain, toLaunch, toShip } from '../../routes'
import { OpenSeaStrip, ShipPicture } from '../../ui/Pictures'
import { nameStyle } from '../../ui/letters'
import { nameOf } from './Day'
import './ships.css'

/** One screen below the picture: every ship, what happened on this one, and the sea without locks. */
export function Ships({ current }: { current: Voyage }) {
  return (
    <div className="ships">
      <Board current={current} />
      <div className="records">
        <Log key={current.address} voyage={current} />
        <Record voyage={current} />
      </div>
      <OpenSea />
      <Radar />
      <Limits />
    </div>
  )
}

// ------------------------------------------------------------------- board

const FILTERS = [
  { id: 'all', name: 'All' },
  { id: 'token', name: 'Tokens' },
  { id: 'stock', name: 'Stocks' },
  { id: 'ended', name: 'Ended' },
] as const
type Filter = (typeof FILTERS)[number]['id']

const HEADS = { sea: ['Ship', 'Time left', 'Your price', 'If all left', 'Crew', 'Locked'], ended: ['Ship', 'Ended', 'Crew made', 'Captain', 'Crew', 'Locked'] }

/** Departures. The nearest horn is on top, and a name is as wide as the time is long. */
function Board({ current }: { current: Voyage }) {
  const harbour = useHarbour()
  const [filter, setFilter] = useState<Filter>('all')
  const ended = filter === 'ended'
  const due = (v: Voyage) => (v.hornAt === null ? v.autoHornAt : v.hornAt - 1e12)
  const sea = harbour.atSea.filter((v) => filter === 'all' || v.kind === filter).sort((a, b) => due(a) - due(b))
  return (
    <section id="ships" aria-labelledby="ships-title">
      <div className="ships-head">
        <h2 id="ships-title" className="title">
          Ships at sea
        </h2>
        <div className="choice" role="group" aria-label="Which ships">
          {FILTERS.map(({ id, name }) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
              {name}
            </button>
          ))}
        </div>
      </div>
      <Heads of={ended ? 'ended' : 'sea'} />
      <ol className="board">
        {ended ? harbour.world.past.map((p) => <PastRow key={p.address} past={p} on={p.address === current.address} />) : sea.map((v) => <Row key={v.address} voyage={v} on={v.address === current.address} />)}
      </ol>
      {!ended && sea.length === 0 && <p className="ships-none">None at sea right now. You can be the first: <a className="link" href={toLaunch()}>launch a ship</a>.</p>}
    </section>
  )
}

function Heads({ of }: { of: keyof typeof HEADS }) {
  return (
    <p className="board-head small" aria-hidden>
      {HEADS[of].map((name) => (
        <span key={name}>{name}</span>
      ))}
    </p>
  )
}

/** The same rows for the ships of one captain. */
export function Seas({ voyages }: { voyages: readonly Voyage[] }) {
  return (
    <div className="ships">
      <Heads of="sea" />
      <ol className="board">
        {voyages.map((v) => (
          <Row key={v.address} voyage={v} on={false} />
        ))}
      </ol>
    </div>
  )
}

function Row({ voyage: v, on }: { voyage: Voyage; on: boolean }) {
  const { now, me } = useHarbour()
  const f = factsOf(v, now)
  const horn = f.phase !== 'active'
  const aboard = me !== null && v.seats.some((s) => s.wallet === me && !s.out)
  const mine = v.captain === me
  return (
    <li data-horn={horn || undefined} data-on={on || undefined}>
      <ShipPicture address={v.address} turn={0} mirror={0} pad={0} fill={f.fill} night={horn ? 1 : 0} className="b-ship" />
      <p className="b-name">
        <a href={toShip(v.address)} aria-current={on ? 'true' : undefined} style={nameStyle(v.symbol, widthOf(horn ? f.left : f.toHorn))}>
          {v.symbol}
        </a>
        <span>
          {aboard ? (
            <>
              <i className="pane you" /> you are aboard
            </>
          ) : v.kind === 'stock' ? (
            'US stock'
          ) : (
            'token'
          )}
        </span>
      </p>
      <p className="b-time">
        <b>{horn ? clock(f.left) : stretchOf(f.toHorn)}</b>
        <span>{horn ? (f.left > 0 ? 'the crew is leaving' : 'the captain can sell') : `horn at ${moment(v.autoHornAt, now)}`}</span>
      </p>
      <p className="b-price">
        <i className="visually-hidden">Your price:</i>
        <b>{percent(f.gain)}</b>
        <span>{horn ? `${price(f.price)}` : STAND_WORDS[f.stand]}</span>
      </p>
      <p className="b-exit" data-shut={(!horn && !mayBoard(f.gate)) || undefined}>
        <i className="visually-hidden">If all left now:</i>
        <b>{f.slippage.toFixed(1)}%</b>
        <span>{horn ? 'boarding is over' : <><i className="b-only-small">exit </i>{GATE_WORDS[f.gate]}</>}</span>
      </p>
      <p className="b-crew">
        <i className="visually-hidden">Crew:</i>
        <b>{horn ? `${f.wallets} of ${crewAtHorn(v)}` : f.wallets}</b>
        <span>{usd(f.crewUsd)}</span>
      </p>
      <p className="b-stake">
        <i className="visually-hidden">Locked:</i>
        <b>{usd(f.stakeUsd)}</b>
        <span>
          by <a href={toCaptain(v.captain)}>{mine ? 'you' : nameOf(v.captain)}</a>
        </span>
      </p>
    </li>
  )
}

/** A ship that came home. The lock is open, so the paint is off. */
function PastRow({ past: p, on }: { past: PastVoyage; on: boolean }) {
  return (
    <li data-on={on || undefined}>
      <ShipPicture address={p.address} turn={0} mirror={0} pad={0} bare className="b-ship" />
      <p className="b-name">
        <a href={toShip(p.address)} aria-current={on ? 'true' : undefined} style={nameStyle(p.symbol, 78)}>
          {p.symbol}
        </a>
        <span>{p.kind === 'stock' ? 'US stock' : 'token'}</span>
      </p>
      <p className="b-time">
        <b>{day(p.hornAt)}</b>
        <span>horn at {hour(p.hornAt)}</span>
      </p>
      <p className="b-price">
        <i className="visually-hidden">The crew made:</i>
        <b>{percent(p.crewExit / p.crewEntry - 1)}</b>
        <span>sold first</span>
      </p>
      <p className="b-exit">
        <i className="visually-hidden">The captain made:</i>
        <b>{percent(p.captainExit / p.entry - 1)}</b>
        <span>
          <i className="b-only-small">captain {percent(p.captainExit / p.entry - 1)}, </i>sold last
        </span>
      </p>
      <p className="b-crew">
        <i className="visually-hidden">Crew:</i>
        <b>{p.wallets}</b>
        <span>{usd(p.crewUsd)}</span>
      </p>
      <p className="b-stake">
        <i className="visually-hidden">Locked:</i>
        <b>{usd(p.stakeUsd)}</b>
        <span>
          by <a href={toCaptain(p.captain)}>{nameOf(p.captain)}</a>
        </span>
      </p>
    </li>
  )
}

// --------------------------------------------------------------------- log

const FEW = 8

/** Everything that happened on this ship, and the chart in words. */
function Log({ voyage }: { voyage: Voyage }) {
  const { me, now } = useHarbour()
  const [all, setAll] = useState(false)
  const notes = notesOf(voyage)
  const long = now - voyage.openedAt > 20 * 3_600_000
  return (
    <section className="log" aria-labelledby="log-title">
      <h2 id="log-title" className="head">
        Log of {voyage.symbol}
      </h2>
      <ol>
        {notes.slice(0, all ? 200 : FEW).map((n) => (
          <li key={`${n.kind}${n.who}${n.at}`} data-kind={n.kind}>
            <time dateTime={new Date(n.at).toISOString()}>{long ? moment(n.at, now) : hour(n.at)}</time>
            <i className={`pane ${paneOf(n, me)}`} />
            <span>{wordsOf(n, me, voyage)}</span>
            <b>{n.price ? price(n.price) : ''}</b>
          </li>
        ))}
      </ol>
      {notes.length > FEW && (
        <button type="button" className="link" aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show the last eight' : `Show all ${notes.length}`}
        </button>
      )}
    </section>
  )
}

const paneOf = ({ kind, who }: Note, me: string | null) => (kind === 'leave' ? 'off' : kind === 'board' ? (who === me ? 'you' : '') : 'captain')

function wordsOf({ kind, who, usd: amount }: Note, me: string | null, v: Voyage): string {
  const name = who === me ? 'You' : nameOf(who)
  switch (kind) {
    case 'locked':
      return `${name} locked ${usd(amount)}`
    case 'added':
      return `${name} locked ${usd(amount)} more`
    case 'board':
      return `${name} boarded with ${usd(amount)}`
    case 'leave':
      return `${name} left with ${usd(amount)}`
    case 'horn':
      return who ? `${name} sounded the horn` : 'The horn sounded by itself'
    case 'captain':
      return v.end?.kept ? `${name} took their coins back, last` : `${name} sold, last`
  }
}

/** Who is steering: what came of the voyages before this one. */
function Record({ voyage }: { voyage: Voyage }) {
  const { world, me } = useHarbour()
  const own = world.past.filter((p) => p.captain === voyage.captain)
  const s = standingOf(own, voyage.captain)
  const name = voyage.captain === me ? 'You' : nameOf(voyage.captain)
  const better = Math.round(s.clean * own.length)
  return (
    <section className="record" aria-labelledby="record-title">
      <h2 id="record-title" className="head">
        {name}, before this
      </h2>
      {own.length === 0 ? (
        <p>This is the first voyage of this captain. There is nothing to go by but the lock.</p>
      ) : (
        <p>
          {count(own.length, 'voyage')}. Crews made {percent(s.crewGain)} on average and got a better price than the captain on {better} of {own.length}.
        </p>
      )}
      <ol>
        {own.slice(0, 5).map((p) => (
          <li key={p.address}>
            <ShipPicture address={p.address} turn={0} mirror={0} pad={0} bare className="r-ship" />
            <a href={toShip(p.address)}>
              <b className="label">{p.symbol}</b>
            </a>
            <span>{day(p.hornAt)}</span>
            <b>{percent(p.crewExit / p.crewEntry - 1)}</b>
          </li>
        ))}
      </ol>
      <a className="link" href={toCaptain(voyage.captain)}>
        {voyage.captain === me ? 'Your profile' : 'Full record'}
      </a>
    </section>
  )
}

// ---------------------------------------------------------------- open sea

/** Large buys of people who locked nothing. Their stripes never stand still. */
function OpenSea() {
  const { world, now } = useHarbour()
  return (
    <section className="open-sea" aria-labelledby="sea-title">
      <div className="band-head">
        <h2 id="sea-title" className="title">
          Open sea
        </h2>
        <p className="lead">They bought a minute ago too. Nobody locked anything, so nobody can tell you where they are going.</p>
      </div>
      <ul>
        {world.whales.slice(0, 3).map((w) => (
          <li key={`${w.wallet}${w.at}`}>
            <OpenSeaStrip address={w.wallet} className="strip" />
            <p>
              <b>
                {short(w.wallet)} bought {usd(w.usd)} of {w.symbol}
              </b>
              <span>
                {ago(now - w.at)}. Not locked, can sell any second. Sold {w.quickSales} of its last 20 buys within five minutes.
              </span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}

// ------------------------------------------------------------------- radar

const KINDS: Record<Kind, string> = { token: 'token', stock: 'US stock' }

/** What could sail next. Every row ends in the same question: will you take it out? */
function Radar() {
  const { world, atSea } = useHarbour()
  const [word, setWord] = useState('')
  const key = word.trim().toLowerCase()
  const markets = useMemo(() => [...world.markets.values()], [world])
  const out = new Map(atSea.map((v) => [v.symbol, v]))
  const found = markets
    .filter(({ listing: l }) => (key ? [l.symbol, l.name, l.mint].some((text) => text.toLowerCase().includes(key)) : !l.refused && !out.has(l.symbol)))
    .sort((a, b) => Math.abs(b.day) - Math.abs(a.day))
  return (
    <section className="radar" aria-labelledby="radar-title">
      <div className="band-head">
        <h2 id="radar-title" className="title">
          Live Radar
        </h2>
        <p className="lead">{key ? 'Anything here that is not at sea yet is waiting for a captain.' : 'People trade these right now, and nobody has locked money in them yet.'}</p>
        <input type="search" className="field" placeholder="Ticker, name or mint address" aria-label="Find a token or a stock" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" spellCheck={false} />
      </div>
      <ul>
        {found.map((m) => {
          const { symbol, name, kind, liquidity, refused } = m.listing
          const ship = out.get(symbol)
          return (
            <li key={symbol} data-refused={refused ? true : undefined}>
              <p className="d-name">
                <b className="label">{symbol}</b>
                <span>
                  {name}, {KINDS[kind]}
                </span>
              </p>
              {refused ? (
                <p className="d-no">{refused}</p>
              ) : (
                <>
                  <p>
                    <b>{price(m.price)}</b>
                    <span>{percent(m.day)} in 24 h</span>
                  </p>
                  <p className="d-deep">
                    <b>{large(liquidity)}</b>
                    <span>liquidity</span>
                  </p>
                  {ship ? (
                    <a className="d-go" href={toShip(ship.address)}>
                      See the ship
                    </a>
                  ) : (
                    <a className="d-go" href={toLaunch(symbol)}>
                      Open ship
                    </a>
                  )}
                </>
              )}
            </li>
          )
        })}
      </ul>
      {found.length === 0 && (
        <p className="ships-none" role="status">
          Nothing here is called “{word.trim()}”. Try a ticker like BONK or GOOGL, or paste the mint address.
        </p>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ limits

function Limits() {
  return (
    <section className="limits" aria-labelledby="limits-title">
      <h2 id="limits-title" className="head">
        What the lock can’t do
      </h2>
      <p>
        It stops one thing: the captain can’t sell what they locked before the crew has had its headstart. It can’t see a second wallet, and it can’t keep a price from falling.{' '}
        <a className="link" href="#system">
          How it works
        </a>
      </p>
      <p>Tokenized stocks are not for US residents and may carry no shareholder rights. Their issuer can freeze them.</p>
      <p>This is a demo. Prices, wallets and trades are made up in your browser, and no real trader is shown.</p>
    </section>
  )
}
