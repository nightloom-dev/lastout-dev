import { useState, type ReactNode } from 'react'
import { askToRing, stopRinging, useRing } from '../../data/alarm'
import { useHarbour } from '../../data/harbour'
import { ACCOUNT_RENT, TRADE_FEE } from '../../data/money'
import { LENT_USD, REEL, type Recording } from '../../data/recording'
import { EXIT_PARTS, exitAt, GAIN_PARTS, gainAt, mayBoard, verdictOf } from '../../data/verdict'
import { coinsFor, crewAtHorn, hornEnds, notesOf, stakeCoins, type Facts, type Landed, type Position, type Voyage } from '../../data/voyage'
import { clock, coins, count, day, gain, hour, minutes, moment, percent, price, short, usd } from '../../data/words'
import { SEAT, STAKE } from '../../data/world'
import { toShip } from '../../routes'
import { askWallet } from '../../ui/dock'
import { useOpened } from '../../ui/hooks'
import { Amounts, Another, Confirm, CopyLink, Gauge, Lines } from '../../ui/Pier'

/** What the pier says and does, for everybody who can stand on it. */

const SEATS = [1, 5, 25, 100] as const

interface Base {
  voyage: Voyage
  facts: Facts
}

/** Last of all: who came and went. There is room for it only at the side. */
export function Manifest({ voyage, facts, me }: Base & { me: string | null }) {
  const notes = notesOf(voyage).filter((n) => n.kind === 'board' || n.kind === 'leave')
  const over = facts.phase === 'ended'
  return (
    <div className="manifest">
      <p>
        <b>{over ? `${count(crewAtHorn(voyage), 'wallet was', 'wallets were')} aboard` : `${count(facts.wallets, 'wallet')} aboard`}</b>
        {!over && <span>{usd(facts.crewUsd)}</span>}
      </p>
      {notes.length === 0 && <p className="soft">Nobody yet. Boarding is open.</p>}
      <ol>
        {notes.slice(0, 4).map((n) => (
          <li key={`${n.who}${n.at}${n.kind}`}>
            <time>{hour(n.at)}</time>
            <i className={`pane ${n.kind === 'leave' ? 'off' : n.who === me ? 'you' : ''}`} />
            <span>
              {n.who === me ? 'you' : short(n.who)}
              {n.kind === 'leave' ? ' left' : ''}
            </span>
            <b>{usd(n.usd)}</b>
          </li>
        ))}
      </ol>
    </div>
  )
}

interface BoardingProps extends Base {
  amount: number | null
  onAmount: (usd: number | null) => void
  /** There is room for more than the one sentence. */
  roomy: boolean
  note: ReactNode
}

const feeOf = (money: number) => usd(Math.round(money * TRADE_FEE * 100) / 100)

/** What boarding with this much comes to. At a desk it stands below the button, on a phone below the chart. */
export function Terms({ voyage, facts, amount }: Base & { amount: number }) {
  const { me } = useHarbour()
  const { symbol, kind } = voyage
  const first = !voyage.seats.some((s) => s.wallet === me && !s.out)
  return (
    <>
      <Lines
        rows={[
          ['You get', `${coins(coinsFor(amount, facts.price))} ${symbol}`],
          [`Fee, ${(TRADE_FEE * 100).toFixed(1)}%`, feeOf(amount)],
          ...(first ? [[`${symbol} account, once`, `${ACCOUNT_RENT} SOL`] as [string, string]] : []),
          ['Stays in', 'your wallet, sell any time'],
        ]}
      />
      {kind === 'stock' && <p className="aside-note">Tokenized stock: not for US residents, and it may carry no shareholder rights.</p>}
    </>
  )
}

/** What a passenger has, and what both sides paid for it. */
export function Holding({ voyage, facts, position }: Base & { position: Position }) {
  return (
    <Lines
      rows={[
        ['You hold', `${coins(position.coins)} ${voyage.symbol}`],
        ['You paid', price(position.price)],
        ['The captain paid', price(facts.entry)],
      ]}
    />
  )
}

/** Somebody who is not aboard. One sentence about the moment, and the way in. */
export function Boarding({ voyage, facts, amount, onAmount, roomy, note }: BoardingProps) {
  const harbour = useHarbour()
  const { me, purse } = harbour
  const { symbol, kind } = voyage
  const verdict = verdictOf(facts)
  const open = mayBoard(facts.gate)
  const room = Math.floor(facts.room)
  const wrong =
    amount === null
      ? 'Type an amount'
      : amount < SEAT.min
        ? `From ${usd(SEAT.min)}`
        : amount > SEAT.max
          ? `Up to ${usd(SEAT.max)}`
          : amount > room
            ? `Only ${usd(room)} still fits`
            : purse && amount > purse.usdc
              ? `You have ${usd(purse.usdc)}`
              : null
  const board = () => {
    if (!me) askWallet('board')
    else harbour.does({ do: 'board', ship: voyage.address, usd: amount! })
  }
  return (
    <>
      {note}
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        {verdict.title}
      </h2>
      <p className="why">{roomy || !open ? verdict.why : shortWhy(facts)}</p>
      {roomy && (
        <div className="gauges">
          <Gauge label="Your price against theirs" says={percent(facts.gain)} parts={GAIN_PARTS} at={gainAt(facts.gain, kind)} />
          <Gauge label="If everyone left now" says={`${facts.slippage.toFixed(1)}% lost`} parts={EXIT_PARTS} at={exitAt(facts.slippage)} />
        </div>
      )}
      {open ? (
        <>
          <Amounts label="How much" presets={SEATS} value={amount} onChange={onAmount} />
          <button type="button" className="slab go" disabled={wrong !== null} onClick={board}>
            {wrong ?? `Board ${facts.stand === 'far' ? 'late ' : ''}with ${usd(amount!)}`}
          </button>
          {roomy ? (
            <Terms voyage={voyage} facts={facts} amount={amount ?? 0} />
          ) : (
            wrong === null && (
              <p className="aside-note">
                You get {coins(coinsFor(amount!, facts.price))} {symbol}. The fee is {feeOf(amount!)}.{kind === 'stock' && ' Not for US residents.'}
              </p>
            )
          )}
          {roomy && me && <p className="aside-note">Demo: nothing is signed and no money moves.</p>}
        </>
      ) : (
        <Another than={voyage.address} />
      )}
    </>
  )
}

/** The same verdict where there is room for one line. */
function shortWhy({ stand, slippage }: Facts): string {
  const when = { below: 'A good moment, and open.', near: 'Near their price, and open.', late: 'Late, but open.', far: 'Very late, but open.' }[stand]
  return `${when} If everyone left now: ${slippage.toFixed(1)}% lost.`
}

interface RidingProps extends Base {
  position: Position
  amount: number | null
  onAmount: (usd: number | null) => void
  onHorn: () => void
  roomy: boolean
}

/** A passenger. The way out is the largest thing here, at any time. */
export function Riding({ voyage, facts, position, amount, onAmount, onHorn, roomy }: RidingProps) {
  const harbour = useHarbour()
  // False once it was closed again: then the focus is back on the button that opens it.
  const [adding, setAdding] = useState<boolean | null>(null)
  const up = position.gain >= 0
  const fee = !up && facts.price >= position.price * 0.997
  return (
    <>
      <h2 className="sum" tabIndex={-1} data-arrive aria-label={`You are ${up ? 'up' : 'down'} ${usd(Math.abs(position.gain))}`}>
        {gain(position.gain)}
      </h2>
      <p className="why">
        Your {usd(position.usd)} is worth {usd(position.worth)}, {up ? 'up' : 'down'} {percent(Math.abs(position.up)).replace('+', '')}.{' '}
        {fee ? 'That is the fee for boarding and leaving.' : 'The horn has not sounded.'}
      </p>
      <div className="ride">
        <button type="button" className="slab yours go" onClick={() => harbour.does({ do: 'leave', ship: voyage.address })}>
          Leave ship
        </button>
        {roomy && <p className="small soft">Sells all your {voyage.symbol} for USDC. You can do it at any moment, horn or no horn.</p>}
      </div>
      {!adding && (
        <div className="ride-more">
          {mayBoard(facts.gate) && (
            <button type="button" className="link" autoFocus={adding === false} onClick={() => setAdding(true)}>
              Add to your seat
            </button>
          )}
          <Ring />
        </div>
      )}
      {adding && <AddSeat voyage={voyage} facts={facts} amount={amount} onAmount={onAmount} onDone={() => setAdding(false)} />}
      {roomy && <Holding voyage={voyage} facts={facts} position={position} />}
      <div className="rehearse">
        <p className="small">
          <b>Demo.</b> The horn sounds by itself at {moment(voyage.autoHornAt, harbour.now)}.{roomy && ' You don’t have to wait for it:'}
        </p>
        <button type="button" className="slab pale" onClick={onHorn}>
          Sound it now
        </button>
      </div>
    </>
  )
}

/** A little more on the same ship. */
function AddSeat({ voyage, facts, amount, onAmount, onDone }: Base & Pick<RidingProps, 'amount' | 'onAmount'> & { onDone: () => void }) {
  const harbour = useHarbour()
  const { purse } = harbour
  const wrong = amount === null || amount < SEAT.min ? 'Type an amount' : amount > Math.floor(facts.room) ? `Only ${usd(Math.floor(facts.room))} still fits` : purse && amount > purse.usdc ? `You have ${usd(purse.usdc)}` : null
  return (
    <div className="adding" role="group" aria-label="Add to your seat" {...useOpened(onDone)}>
      <Amounts label="How much" presets={SEATS} value={amount} onChange={onAmount} />
      <button
        type="button"
        className="slab"
        disabled={wrong !== null}
        onClick={() => {
          if (harbour.does({ do: 'board', ship: voyage.address, usd: amount! })) onDone()
        }}
      >
        {wrong ?? `Add ${usd(amount!)}`}
      </button>
      <button type="button" className="link" onClick={onDone}>
        Not now
      </button>
    </div>
  )
}

/** How a horn can reach somebody who is not looking. */
function Ring() {
  const ring = useRing()
  return (
    <p className="tell small">
      {ring === 'on' ? (
        <>
          <b>Horn alert is on.</b>{' '}
          <button type="button" className="link" onClick={stopRinging}>
            Turn off
          </button>
        </>
      ) : ring === 'off' ? (
        <button type="button" className="link" onClick={() => void askToRing()}>
          Turn on horn alerts
        </button>
      ) : (
        'At the horn this tab’s title counts down.'
      )}
    </p>
  )
}

/** The horn, for somebody who is aboard: nothing is left to choose, so the whole pier is one button. */
export function HornExit({ symbol, paid, worth, label, onLeave }: { symbol: string; paid: number; worth: number; label?: string; onLeave: () => void }) {
  return (
    <button type="button" className="exit" onClick={onLeave}>
      <span className="exit-worth">
        {label && <small>{label}</small>}
        Your {usd(paid)} is worth <b>{usd(worth)}</b>
      </span>
      <b className="exit-word">
        Leave <br />
        ship
      </b>
      <span className="exit-what">Sells all your {symbol} for USDC, straight to your wallet.</span>
    </button>
  )
}

/** The horn, for somebody who is not. */
export function Watching({ voyage, facts }: Base) {
  const verdict = verdictOf(facts)
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        {verdict.title}
      </h2>
      <p className="why">{verdict.why}</p>
      <Another than={voyage.address} />
    </>
  )
}

/** Off in time. The clock goes on, but not for them. */
export function Ashore({ voyage, facts, landed, onDaylight }: Base & { landed: Landed; onDaylight?: () => void }) {
  const before = hornEnds(voyage) - landed.at
  const timely = voyage.hornAt !== null && before > 0
  return (
    <>
      <h2 className="sum" tabIndex={-1} data-arrive aria-label={`You made ${gain(landed.gain)}`}>
        {gain(landed.gain)}
      </h2>
      <p className="why">
        You got {usd(landed.usd)} for your {usd(landed.paid)}. It is in your wallet{timely ? `, ${clock(before)} before the captain could sell` : ''}.
      </p>
      {onDaylight && (
        <button type="button" className="slab go calm-go" onClick={onDaylight}>
          Back to daylight
        </button>
      )}
      <Another than={voyage.address} title={facts.phase === 'ended' ? 'Next ship' : 'Still open'} />
    </>
  )
}

/** The clock has run out and they are still aboard. */
export function Stayed({ voyage, facts, position, onDaylight }: Base & { position: Position; onDaylight?: () => void }) {
  const harbour = useHarbour()
  const gone = facts.phase === 'ended'
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        {gone ? 'The captain has left' : 'The captain can sell now'}
      </h2>
      <p className="why">
        You are still aboard. Your {usd(position.usd)} is worth {usd(position.worth)}. Your {voyage.symbol} is in your own wallet, so you can sell it whenever you like, but nobody waits for you any more.
      </p>
      <div className="ride">
        <button type="button" className="slab yours go" onClick={() => harbour.does({ do: 'leave', ship: voyage.address })}>
          Leave ship
        </button>
        {onDaylight && (
          <button type="button" className="slab pale" onClick={onDaylight}>
            Back to daylight
          </button>
        )}
      </div>
    </>
  )
}

/** A finished voyage, for everybody else. */
export function Over({ voyage, onDaylight }: Base & { onDaylight?: () => void }) {
  const end = voyage.end!
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        This voyage is over
      </h2>
      <p className="why">
        {end.crewExit !== null
          ? end.crewExit >= end.captainExit
            ? 'The crew went first and got the better price.'
            : 'The crew went first. The price rose after them, so the captain got a little more.'
          : 'Nobody was aboard when the horn sounded.'}
      </p>
      <Lines
        rows={[
          ['Horn', `${day(voyage.hornAt!)}, ${hour(voyage.hornAt!)}`],
          ...(end.crewExit !== null ? [['Crew, on average', price(end.crewExit)] as [string, string]] : []),
          [end.kept ? 'Captain, coins taken back at' : 'Captain, last', price(end.captainExit)],
        ]}
      />
      {onDaylight && (
        <button type="button" className="slab go calm-go" onClick={onDaylight}>
          Back to daylight
        </button>
      )}
      <Another than={voyage.address} title="Still open" />
    </>
  )
}

/** The horn can't be taken back, so the captain is asked once more. */
export function SoundHorn({ voyage, onDone }: { voyage: Voyage; onDone: () => void }) {
  const harbour = useHarbour()
  return (
    <Confirm
      danger
      yes="Sound the horn"
      onYes={() => {
        onDone()
        harbour.does({ do: 'horn', ship: voyage.address })
      }}
      onNo={onDone}
    >
      Boarding closes at once and your crew gets {minutes(voyage.headstart)} to sell. Only then can you. <b>You can’t take it back.</b>
    </Confirm>
  )
}

/** More of the captain's own money under the same lock. */
export function LockMore({ voyage, facts, onDone }: Base & { onDone: () => void }) {
  const harbour = useHarbour()
  const { purse } = harbour
  const [more, setMore] = useState<number | null>(50)
  const wrong = more === null || more < STAKE.min ? `From ${usd(STAKE.min)}` : purse && more > purse.usdc ? `You have ${usd(purse.usdc)}` : facts.stakeUsd + more > STAKE.max ? `Up to ${usd(STAKE.max)} in all` : null
  return (
    <div className="adding" role="group" aria-label="Lock more" {...useOpened(onDone)}>
      <Amounts label="How much" presets={[10, 50, 100]} value={more} onChange={setMore} />
      <button
        type="button"
        className="slab"
        disabled={wrong !== null}
        onClick={() => {
          if (harbour.does({ do: 'add', ship: voyage.address, usd: more! })) onDone()
        }}
      >
        {wrong ?? `Buy and lock ${usd(more!)} more`}
      </button>
      <button type="button" className="link" onClick={onDone}>
        Not now
      </button>
    </div>
  )
}

/** The captain of this ship. They hold the horn, and they are the one who can't sell. */
export function Command({ voyage, facts, roomy, onDaylight }: Base & { roomy: boolean; onDaylight?: () => void }) {
  const harbour = useHarbour()
  // False once it was closed again: then the focus is back on the button that opens it.
  const [asking, setAsking] = useState<boolean | null>(null)
  const [adding, setAdding] = useState<boolean | null>(null)
  const { now } = harbour
  const { symbol, address } = voyage
  const worth = stakeCoins(voyage) * facts.price
  const left = facts.wallets === 0 ? 'Nobody is aboard yet.' : `${count(facts.wallets, 'wallet')} aboard with ${usd(facts.crewUsd)}.`

  if (facts.phase === 'ended')
    return (
      <>
        <h2 className="title verdict" tabIndex={-1} data-arrive>
          You left last
        </h2>
        <p className="why">
          Your {coins(stakeCoins(voyage))} {symbol} is back in your wallet, worth {usd(worth)}. Your crew’s fees are on <a href="#me">your page</a>.
        </p>
        <a className="slab go calm-go" href="#launch">
          Launch another ship
        </a>
        {onDaylight && (
          <div className="go-more">
            <button type="button" className="slab pale" onClick={onDaylight}>
              Back to daylight
            </button>
          </div>
        )}
      </>
    )
  if (facts.phase === 'released')
    return (
      <>
        <h2 className="title verdict" tabIndex={-1} data-arrive>
          The lock is open
        </h2>
        <p className="why">
          The headstart is over. {facts.wallets ? `${count(facts.wallets, 'wallet')} chose to stay aboard.` : 'Everybody is off.'} You can take your {symbol} back now.
        </p>
        <button type="button" className="slab go calm-go" onClick={() => harbour.does({ do: 'withdraw', ship: address })}>
          Withdraw {usd(worth)}
        </button>
      </>
    )
  if (facts.phase === 'evacuation')
    return (
      <>
        <h2 className="title verdict" tabIndex={-1} data-arrive>
          You go last
        </h2>
        <p className="why">
          {left} Until the clock runs out the program will not let you sell. After that you can withdraw your {usd(worth)}.
        </p>
        <button type="button" className="slab go calm-go" disabled>
          Withdraw in {clock(facts.left)}
        </button>
      </>
    )
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        You can’t sell yet
      </h2>
      <p className="why">
        Your {usd(facts.stakeUsd)} is worth {usd(worth)} and stays locked until {moment(voyage.autoHornAt, now)}, or until you sound the horn. {left}
      </p>
      {asking ? (
        <SoundHorn voyage={voyage} onDone={() => setAsking(false)} />
      ) : (
        <div className="ride">
          <button type="button" className="slab go" autoFocus={asking === false} onClick={() => setAsking(true)}>
            Sound the horn
          </button>
        </div>
      )}
      {!asking && (
        <div className="go-more">
          <CopyLink to={toShip(voyage.address)} text="Copy ship link" />
          {adding ? (
            <LockMore voyage={voyage} facts={facts} onDone={() => setAdding(false)} />
          ) : (
            <button type="button" className="slab pale" autoFocus={adding === false} onClick={() => setAdding(true)}>
              Lock more
            </button>
          )}
        </div>
      )}
      {roomy && <p className="aside-note">You earn 80% of our fee on every trade your crew makes. Your own trades don’t count.</p>}
    </>
  )
}

/** Horn Replay: the same horn, with a seat we lend. */
export function Replay({ reel, landed, onLeave, onDaylight }: { reel: Recording; landed: Landed | null; onLeave: () => void; onDaylight: () => void }) {
  const { past, voyage } = reel
  const over = voyage.end !== null
  const label = `Recorded on ${day(past.hornAt)}. The seat is lent.`
  if (!over && !landed) return <HornExit symbol={past.symbol} paid={LENT_USD} worth={reel.worth} label={label} onLeave={onLeave} />
  const before = landed ? hornEnds(voyage) - landed.at : 0
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        {landed ? 'You went first' : 'You stayed aboard'}
      </h2>
      <p className="why">
        {landed
          ? `You got ${usd(landed.usd)} for the ${usd(LENT_USD)} we lent you, ${clock(before)} before the captain could sell.`
          : `The captain sold at ${price(past.captainExit)}, and your lent ${usd(LENT_USD)} is still on a ship nobody is steering.`}
      </p>
      {over ? (
        <Lines
          rows={[
            [`Crew, ${count(past.wallets, 'wallet')}`, `${price(past.crewExit)} on average`],
            ['Captain, last', price(past.captainExit)],
            ['Captain’s fees', `${usd(reel.fee)} to the virtual card`],
          ]}
        />
      ) : (
        <p className="why soft">The captain still can’t. Watch the last window.</p>
      )}
      <button type="button" className="slab go calm-go" onClick={onDaylight}>
        Back to daylight
      </button>
      <p className="aside-note">
        {label} Played faster: {minutes(past.headstart)} in {REEL.clock} seconds.
      </p>
    </>
  )
}
