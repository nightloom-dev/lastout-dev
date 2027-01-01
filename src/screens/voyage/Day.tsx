import { useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { useHarbour } from '../../data/harbour'
import { FRAMES } from '../../data/market'
import { entryOf, factsOf, standingOf, type Facts, type Voyage } from '../../data/voyage'
import { brief, count, day, hour, large, minutes, moment, percent, price, short, usd } from '../../data/words'
import { toCaptain, toShip } from '../../routes'
import type { Reading, Stage } from '../../stage/stage'
import { Headline } from '../../ui/Headline'
import { ShipPicture } from '../../ui/Pictures'

/** How a captain is called: by name, or by the address of the wallet. */
export const nameOf = (captain: string) => (captain.startsWith('@') ? captain : short(captain))

interface WordsProps {
  ref: RefObject<HTMLDivElement | null>
  voyage: Voyage
  facts: Facts
  mine: boolean
  onBetray: () => void
  onReplay: () => void
  busy: boolean
  /** There is room for the promises next to the ship. */
  desk: boolean
  frames: ReactNode
  reading: Reading | null
}

/** Everything that is written on the sky. */
export function Words({ ref, voyage, facts, desk, frames, reading, ...claims }: WordsProps) {
  const { symbol } = voyage
  const over = facts.phase === 'ended'
  const off = percent(Math.abs(facts.gain)).replace('+', '')
  const way = facts.gain >= 0 ? 'up' : 'down'
  return (
    <div ref={ref} className="words">
      <Headline as="h1" label={symbol} splits={tickers(symbol)} className="ticker" />
      <p className="quote head">
        <span>{price(!desk && reading ? reading.candle.c : facts.price)}</span>
        {desk ? (
          <>
            <span>
              {way} {off}
            </span>
            <small>{over ? 'when the captain left' : 'since the lock'}</small>
          </>
        ) : reading ? (
          // There is no room for it next to the chart.
          <small>{againstCaptain(reading.gain)}</small>
        ) : (
          <small>
            {way} {off} {over ? 'when the captain left' : 'since the lock'}
          </small>
        )}
      </p>
      {desk && (
        <>
          <Passport voyage={voyage} />
          <Claims voyage={voyage} facts={facts} {...claims} />
          {frames}
        </>
      )}
    </div>
  )
}

/** What it is, and how much of it there is. */
export function Passport({ voyage: { kind, market } }: { voyage: Voyage }) {
  const { listing } = market
  return (
    <p className="passport small">
      <span>{kind === 'stock' ? `${listing.name} stock on Solana` : 'Solana token'}</span>
      <span>
        MCap <b>{large(listing.marketCap)}</b>
      </span>
      <span>
        Liquidity <b>{large(listing.liquidity)}</b>
      </span>
      <span>
        24 h <b>{percent(market.day)}</b>
      </span>
    </p>
  )
}

const splits = new Map<string, string[][]>()
/** The same array for the same word, so that it is not set again every second. */
function tickers(symbol: string): string[][] {
  let out = splits.get(symbol)
  if (!out) splits.set(symbol, (out = [[symbol]]))
  return out
}

export type ClaimsProps = Omit<WordsProps, 'ref' | 'desk' | 'frames' | 'reading'> & {
  /** The two proofs stand next to the ship already, so here they are only words. */
  quiet?: boolean
}

/** What the captain promised, and a way to check each promise on the spot. */
export function Claims({ voyage, facts, mine, onBetray, onReplay, busy, quiet = false }: ClaimsProps) {
  const harbour = useHarbour()
  const { now, world } = harbour
  const loose = voyage.looseCoins * facts.price
  const own = world.past.filter((p) => p.captain === voyage.captain)
  const standing = standingOf(own, voyage.captain)
  const over = facts.phase === 'ended'
  const share = Math.round((100 * facts.stakeUsd) / (facts.stakeUsd + facts.crewUsd))
  return (
    <div className="claims">
      <p className="master">
        Captain{' '}
        <a className="link" href={toCaptain(voyage.captain)}>
          {mine ? 'you' : nameOf(voyage.captain)}
        </a>
        , {standing.fresh ? 'new here' : `${count(standing.voyages, 'voyage')}, crews made ${percent(standing.crewGain)}`}.{voyage.why && <> “{voyage.why}”</>}
      </p>
      {over ? (
        <div>
          <p>
            <b>
              {mine ? 'You' : 'The captain'} locked {usd(facts.stakeUsd)} here and left last,
            </b>{' '}
            on {day(voyage.end!.at)} at {hour(voyage.end!.at)}. The lock is open, so the paint is off.
          </p>
          <button type="button" className={quiet ? 'link' : 'slab pale'} onClick={onReplay} disabled={busy}>
            Horn Replay
          </button>
        </div>
      ) : (
        <>
          <div>
            <p>
              <b>
                {usd(facts.stakeUsd)} of {mine ? 'your' : 'the captain’s'} own money
              </b>{' '}
              is locked here until {moment(voyage.autoHornAt, now)}.
              <small>
                {facts.wallets > 0 && `That is ${share}% of the money aboard. `}The lock can’t stop{' '}
                <a href="#system/limits">
                  {loose >= 20 ? `the ${usd(Math.round(loose))} of ${voyage.symbol} ${mine ? 'you' : 'they'} kept outside,` : loose >= 1 ? `another wallet, ${usd(Math.round(loose))} kept outside,` : 'another wallet'} or a falling price
                </a>
                .
              </small>
            </p>
            <button type="button" className={quiet ? 'link' : 'slab danger'} onClick={onBetray} disabled={busy}>
              Simulate Betrayal
            </button>
          </div>
          <div>
            <p>
              To leave sooner {mine ? 'you' : 'they'} must sound the horn. Then{' '}
              <b>
                {mine ? 'your crew gets' : 'you get'} {minutes(voyage.headstart)} to go first.
              </b>
            </p>
            <button type="button" className={quiet ? 'link' : 'slab pale'} onClick={onReplay} disabled={busy}>
              Horn Replay
            </button>
          </div>
        </>
      )}
    </div>
  )
}

interface FramesProps {
  value: number
  onChange: (ms: number) => void
  reading: Reading | null
}

/** A candle against the price of the captain, a share of it. Null before they came. */
function againstCaptain(gain: number | null): string {
  if (gain === null) return 'before the lock'
  const off = percent(Math.abs(gain)).replace('+', '')
  return Number.parseFloat(off) === 0 ? 'the captain’s price' : `${off} ${gain > 0 ? 'above' : 'below'} the captain`
}

/** How long a candle is, and what the pointer is on. The hour of it stands under the chart. */
export function Frames({ value, onChange, reading }: FramesProps) {
  return (
    <div className="frames">
      <div className="choice" role="group" aria-label="One candle">
        {FRAMES.map((f) => (
          <button key={f.ms} type="button" aria-pressed={f.ms === value} onClick={() => onChange(f.ms)}>
            {f.name}
          </button>
        ))}
      </div>
      <p className="reading" aria-live="polite">
        {reading && (
          <>
            <b>{price(reading.candle.c)}</b> <span>{againstCaptain(reading.gain)}</span>
            <span className="visually-hidden">
              , {value >= 60 * 60_000 ? `${day(reading.candle.t)}, ` : ''}
              {hour(reading.candle.t)}
            </span>
          </>
        )}
      </p>
    </div>
  )
}

/** The chart answers to a pointer, a finger and the arrow keys. */
export function ChartTouch({ stage, voyage, onRead }: { stage: RefObject<Stage | null>; voyage: Voyage; onRead: (reading: Reading | null) => void }) {
  const [x, setX] = useState<number | null>(null)
  const show = (at: number | null) => {
    setX(at)
    onRead(stage.current?.read(at) ?? null)
  }
  const point = (e: PointerEvent<HTMLDivElement>) => show(e.clientX - e.currentTarget.getBoundingClientRect().left)
  const key = (e: KeyboardEvent) => {
    const span = stage.current?.readable
    if (!span || !['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(e.key)) return
    e.preventDefault()
    if (e.key === 'Escape') return show(null)
    const last = span.from + (span.count - 0.5) * span.step
    const next = e.key === 'End' || (x === null && e.key !== 'Home') ? last : e.key === 'Home' ? span.from : x! + (e.key === 'ArrowLeft' ? -span.step : span.step)
    show(Math.min(last, Math.max(span.from, next)))
  }
  const f = factsOf(voyage, Date.now())
  return (
    <div
      className="chart-touch"
      role="img"
      tabIndex={0}
      aria-label={`Price of ${voyage.symbol}. Now ${price(f.price)}. The captain paid ${price(entryOf(voyage))}. Arrow keys read one candle after another.`}
      onPointerMove={point}
      onPointerDown={point}
      onPointerLeave={() => show(null)}
      onBlur={() => show(null)}
      onKeyDown={key}
    />
  )
}

/** The two prices at the edge of the pier. The stage moves them. */
export function Plates({ facts, side }: { facts: Facts; side: boolean }) {
  return (
    <div className="plates" aria-hidden>
      {side && (
        <p className="plate-price now">
          {price(facts.price)} <small>{facts.phase === 'ended' ? 'captain sold' : 'now'}</small>
        </p>
      )}
      <p className="plate-price paid">
        {side ? (
          <>
            {price(facts.entry)} <small>captain paid</small>
          </>
        ) : (
          `captain paid ${price(facts.entry)}`
        )}
      </p>
      {side && <i className="gap" />}
    </div>
  )
}

/** The other ships at sea, one glance each. */
export function Fleet({ current }: { current: string }) {
  const harbour = useHarbour()
  const all = harbour.atSea
  const shown = all.length > 5 ? [...all.filter((v, i) => i < 5 || v.address === current)].slice(-5) : all
  return (
    <nav className="fleet" aria-label="Ships at sea">
      <ul>
        {shown.map((v) => {
          const f = factsOf(v, harbour.now)
          return (
            <li key={v.address}>
              <a href={toShip(v.address)} aria-current={v.address === current ? 'page' : undefined}>
                <span>
                  <b className="label">{v.symbol}</b>{' '}
                  <small>
                    {percent(f.gain)}, {f.phase === 'active' ? brief(f.toHorn) : 'horn'}
                  </small>
                </span>
                <ShipPicture address={v.address} turn={0} mirror={0} pad={0} night={f.phase === 'active' ? 0 : 1} className="mini" />
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
