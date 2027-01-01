import { useEffect, useState, type ReactNode } from 'react'
import { askToRing, stopRinging, useRing } from '../../data/alarm'
import { demoAddress } from '../../data/demo'
import { useHarbour, type Harbour } from '../../data/harbour'
import { CAPTAIN_SHARE } from '../../data/money'
import { useSandbox } from '../../data/sandbox'
import { mayBoard } from '../../data/verdict'
import { crewAtHorn, factsOf, hornEnds, landedOf, stakeCoins, type Landed, type PastVoyage, type Position, type Voyage } from '../../data/voyage'
import { useWallet } from '../../data/wallet'
import { coins, count, exact, gain, hour, moment, percent, short, stretchOf, usd, widthOf } from '../../data/words'
import { toCaptain, toShip } from '../../routes'
import { Clock } from '../../ui/Clock'
import { Frame } from '../../ui/Frame'
import { useDesk, useSide } from '../../ui/hooks'
import { nameStyle } from '../../ui/letters'
import { Payout, usePayout } from '../../ui/Payout'
import { ShipPicture } from '../../ui/Pictures'
import { Lines } from '../../ui/Pier'
import { Plastic } from '../../ui/Plastic'
import { Wallets } from '../../ui/Wallets'
import { LockMore, SoundHorn } from '../voyage/Piers'
import './me.css'

/** Everything that is yours in one place: where you sail, what you command, what you have earned. */
export function Me() {
  const harbour = useHarbour()
  const { me, aboard, commands, purse, now } = harbour
  const box = useSandbox()
  const pay = usePayout()
  const desk = useDesk()
  const side = useSide()
  const [off, setOff] = useState<{ voyage: Voyage; landed: Landed } | null>(null)
  useEffect(() => {
    if (!off) return
    const timer = window.setTimeout(() => setOff(null), 9000)
    return () => clearTimeout(timer)
  }, [off])

  const own = commands.filter((v) => !v.end)
  const home = homeOf(harbour)
  const fees = harbour.fees
  const earns = own.length > 0 || (fees !== null && fees.earned > 0)
  const paint = box.paint ?? commands[0]?.address ?? harbour.flagship.address

  const leave = (voyage: Voyage) => {
    if (!harbour.does({ do: 'leave', ship: voyage.address })) return
    const landed = landedOf(voyage, me)
    if (landed) setOff({ voyage, landed })
  }

  const worth = aboard.reduce((sum, a) => sum + a.position.worth, 0)
  const paid = aboard.reduce((sum, a) => sum + a.position.usd, 0)
  const locked = own.reduce((sum, v) => sum + stakeCoins(v) * v.market.price, 0)
  const money = purse && (
    <Lines
      rows={[
        ['In your wallet', `${exact(purse.usdc)} of demo money`],
        ...(aboard.length ? [['Aboard ships', exact(worth)] as [string, string]] : []),
        ...(own.length ? [['Locked by you', exact(locked)] as [string, string]] : []),
      ]}
    />
  )

  const pier = () => {
    if (!me) return <Wallets what="me" stay />
    if (earns)
      return (
        <>
          <p className="sum-of">Your fees</p>
          <h2 className="sum" tabIndex={-1} data-arrive>
            {exact(fees!.due)}
          </h2>
          {side && <p className="why">{CAPTAIN_SHARE * 100}% of our fee on every trade your crews make. A payout starts at {usd(pay.least)}.</p>}
          {desk && <Plastic className="my-card" address={paint} state={box.state} back={false} />}
          <Payout pay={pay} />
          {side && money}
          {desk && <Earned />}
        </>
      )
    return (
      <>
        <p className="sum-of">{aboard.length ? 'Aboard now' : 'In your wallet'}</p>
        <h2 className="sum" tabIndex={-1} data-arrive>
          {exact(aboard.length ? worth : (purse?.usdc ?? 0))}
        </h2>
        <p className="why">{aboard.length ? `You put in ${usd(paid)} and are ${worth >= paid ? 'up' : 'down'} ${exact(Math.abs(worth - paid))}. It is all in your own wallet.` : 'Demo money, to see what it feels like. A seat starts at $1.'}</p>
        <a className="slab go calm-go" href="#ships">
          {aboard.length ? 'See other ships' : 'Find a ship'}
        </a>
        {side && aboard.length > 0 && money}
      </>
    )
  }

  return (
    <Frame page="me" className="me" pierLabel={earns ? 'Your fees' : 'Your money'} scene={me ? pay.step : 'guest'} pier={pier()}>
      <div className="mine">
        <h1 className="page-title">Your ships</h1>

        {off && (
          <p className="landed-note mine-off" role="status">
            <b>You are off {off.voyage.symbol}.</b> {exact(off.landed.usd)} is in your wallet, {gain(off.landed.gain)}.
          </p>
        )}

        <h2 className="mine-head">You are aboard</h2>
        <ol className="mine-list">
          {aboard.map(({ voyage, position }) => (
            <Seat key={voyage.address} voyage={voyage} position={position} onLeave={() => leave(voyage)} />
          ))}
          {aboard.length === 0 && (
            <Nothing seed="seat" title={me ? 'No ship yet' : 'Your seats'} text={me ? 'A seat starts at $1, and you can leave at any moment.' : 'What you have aboard, what it is worth now, and the way out.'} href="#ships" action="Find a ship" />
          )}
        </ol>

        <h2 className="mine-head">You are the captain</h2>
        <ol className="mine-list">
          {own.map((v) => (
            <Helm key={v.address} voyage={v} />
          ))}
          {purse?.bought && (
            <Nothing seed={purse.bought.symbol} title={purse.bought.symbol} text={`${coins(purse.bought.coins)} bought, but not locked. Nobody can sail with you yet.`} href="#launch" action="Lock it" />
          )}
          {own.length === 0 && !purse?.bought && (
            <Nothing seed={me ?? 'captain'} title={me ? 'No ship of yours' : 'Your command'} text={`Lock from $10 of your own money, take a crew, and ${CAPTAIN_SHARE * 100}% of our fee on every trade they make is yours.`} href="#launch" action="Launch a ship" />
          )}
        </ol>
        {own.length > 0 && (
          <p className="mine-more">
            <a className="link" href="#launch">
              Launch another ship
            </a>
            <a className="link" href={toCaptain(me!)}>
              Your profile
            </a>
          </p>
        )}

        {home.length > 0 && (
          <>
            <h2 className="mine-head">Came home</h2>
            <ol className="mine-list mine-home">
              {home.map((h) => (
                <li key={h.key}>
                  <ShipPicture address={h.address} turn={0} mirror={0} pad={0} bare={h.over} className="home-ship" />
                  <a href={toShip(h.address)}>
                    <b className="label">{h.symbol}</b>
                  </a>
                  <span>{h.words}</span>
                  <time>{moment(h.at, now)}</time>
                </li>
              ))}
            </ol>
          </>
        )}

        {!side && me && (
          <div className="band mine-pier">
            {money}
            {earns && <Earned />}
          </div>
        )}
        <Reach />
        {me && <Foot />}
      </div>
    </Frame>
  )
}

// -------------------------------------------------------------------- rows

/** A ship you have coins on. */
function Seat({ voyage: v, position, onLeave }: { voyage: Voyage; position: Position; onLeave: () => void }) {
  const { now } = useHarbour()
  const f = factsOf(v, now)
  const horn = f.phase !== 'active'
  return (
    <li data-horn={horn || undefined}>
      <Ship voyage={v} horn={horn} fill={f.fill} left={horn ? f.left : f.toHorn} />
      <p className="m-money">
        <b>{gain(position.gain)}</b>
        <span>
          {usd(position.usd)} in, {exact(position.worth)} now
        </span>
      </p>
      <div className="m-time">
        {f.left > 0 ? <Clock until={hornEnds(v)} total={v.headstart * 1000} /> : <b>{horn ? '0:00' : stretchOf(f.toHorn)}</b>}
        <span>{f.left > 0 ? 'until the captain can sell' : horn ? 'the captain can sell' : 'to the auto-horn'}</span>
      </div>
      <div className="m-do">
        <button type="button" className="slab yours" onClick={onLeave} aria-label={`Leave ${v.symbol}, sell everything`}>
          Leave ship
        </button>
      </div>
    </li>
  )
}

/** A ship that can't go home before you let it. */
function Helm({ voyage: v }: { voyage: Voyage }) {
  const harbour = useHarbour()
  const { now } = harbour
  const [doing, setDoing] = useState<'horn' | 'add' | null>(null)
  const f = factsOf(v, now)
  const active = f.phase === 'active'
  const done = () => setDoing(null)
  return (
    <li data-horn={!active || undefined} data-open={(active && doing) || undefined}>
      <Ship voyage={v} horn={!active} fill={f.fill} left={active ? f.toHorn : f.left} />
      <p className="m-money">
        <b>{usd(f.stakeUsd)}</b>
        <span>locked by you</span>
      </p>
      <div className="m-time">
        {f.left > 0 ? <Clock until={hornEnds(v)} total={v.headstart * 1000} /> : <b>{active ? stretchOf(f.toHorn) : 'Unlocked'}</b>}
        <span>{active ? `${count(f.wallets, 'wallet')} aboard` : `${f.wallets} of ${crewAtHorn(v)} still aboard`}</span>
      </div>
      <div className="m-do">
        {active ? (
          <>
            <button type="button" className="slab" aria-expanded={doing === 'horn'} onClick={() => setDoing(doing === 'horn' ? null : 'horn')}>
              Sound the horn
            </button>
            <button type="button" className="slab pale" aria-expanded={doing === 'add'} onClick={() => setDoing(doing === 'add' ? null : 'add')} aria-label={`Lock more ${v.symbol}`}>
              Add
            </button>
          </>
        ) : (
          <button type="button" className="slab" disabled={f.left > 0} onClick={() => harbour.does({ do: 'withdraw', ship: v.address })}>
            {f.left > 0 ? 'Crew goes first' : `Withdraw ${usd(stakeCoins(v) * f.price)}`}
          </button>
        )}
      </div>
      {active && doing && <div className="m-more">{doing === 'horn' ? <SoundHorn voyage={v} onDone={done} /> : <LockMore voyage={v} facts={f} onDone={done} />}</div>}
    </li>
  )
}

function Ship({ voyage: v, horn, fill, left }: { voyage: Voyage; horn: boolean; fill: number; left: number }) {
  return (
    <>
      <ShipPicture address={v.address} turn={0} mirror={0} pad={0} fill={fill} night={horn ? 1 : 0} className="m-ship" />
      <p className="m-name">
        <a href={toShip(v.address)} style={nameStyle(v.symbol, widthOf(left))}>
          {v.symbol}
        </a>
      </p>
    </>
  )
}

/** An empty place, and what would stand there. The ship has no paint yet. */
function Nothing({ seed, title, text, href, action }: { seed: string; title: string; text: string; href: string; action: string }) {
  return (
    <li className="m-none">
      <ShipPicture address={demoAddress(`none/${seed}`)} turn={0} mirror={0} pad={0} lock={0} phase={0.3} className="m-ship" />
      <p>
        <b>{title}</b>
        <span>{text}</span>
      </p>
      <div className="m-do">
        <a className="slab pale" href={href}>
          {action}
        </a>
      </div>
    </li>
  )
}

// ------------------------------------------------------------------- fees

/** What came in, trade by trade. */
function Earned() {
  const { fees, now } = useHarbour()
  if (!fees || fees.lines.length === 0) return null
  const today = fees.lines.filter((l) => new Date(l.at).toDateString() === new Date(now).toDateString())
  const shown = today.length ? today : fees.lines
  return (
    <div className="manifest earned">
      <p>
        <b>{today.length ? 'Earned today' : 'Earned so far'}</b>
        <span>{exact(shown.reduce((sum, l) => sum + l.usd, 0))}</span>
      </p>
      <ol>
        {shown.slice(0, 4).map((l, i) => (
          <li key={`${l.at}${i}`}>
            <time>{hour(l.at)}</time>
            <i className={`pane ${l.kind === 'leave' ? 'off' : ''}`} />
            <span>{l.kind === 'voyage' ? `${l.symbol}, a whole voyage` : `someone ${l.kind === 'board' ? 'boarded' : 'left'} ${l.symbol}`}</span>
            <b>{exact(l.usd)}</b>
          </li>
        ))}
      </ol>
    </div>
  )
}

// ------------------------------------------------------------------- below

interface Back {
  key: string
  at: number
  address: string
  symbol: string
  words: ReactNode
  /** The whole ship is back, and not only you. */
  over: boolean
}

/** What has come to an end for this wallet, as crew and as captain. */
function homeOf({ fleet, world, me }: Harbour): Back[] {
  if (!me) return []
  const crew = fleet.flatMap((v): Back[] => {
    const landed = landedOf(v, me)
    if (!landed || v.seats.some((s) => s.wallet === me && !s.out)) return []
    const words = (
      <>
        you left with <b>{exact(landed.usd)}</b>, {gain(landed.gain)}
      </>
    )
    return [{ key: `crew/${v.address}`, at: landed.at, address: v.address, symbol: v.symbol, words, over: v.end !== null }]
  })
  const captain = world.past.filter((p) => p.captain === me).map((p: PastVoyage): Back => {
    const words = p.wallets ? (
      <>
        your crew made <b>{percent(p.crewExit / p.crewEntry - 1)}</b>, you {percent(p.captainExit / p.entry - 1)}
      </>
    ) : (
      'nobody was aboard'
    )
    return { key: `captain/${p.address}`, at: p.hornAt, address: p.address, symbol: p.symbol, words, over: true }
  })
  return [...crew, ...captain].sort((a, b) => b.at - a.at).slice(0, 8)
}

/** How a horn finds you when you are not looking at the ship. */
function Reach() {
  const ring = useRing()
  return (
    <section className="horn-ways" aria-labelledby="ways-title">
      <h2 id="ways-title" className="head">
        When a horn sounds
      </h2>
      <ul>
        <li>
          <b>On this site</b>
          <span>A band with the clock and the way out lies over every page, and the tab’s title counts down.</span>
        </li>
        <li>
          <b>In your browser</b>
          {ring === 'on' ? (
            <span>
              Alerts are on, also when this tab is in the background.{' '}
              <button type="button" className="link" onClick={stopRinging}>
                Turn them off
              </button>
            </span>
          ) : ring === 'off' ? (
            <span>
              <button type="button" className="link" onClick={() => void askToRing()}>
                Turn on horn alerts
              </button>
              , and your computer tells you even when this tab is in the background.
            </span>
          ) : (
            <span>This browser does not let the page send alerts. Keep the tab open.</span>
          )}
        </li>
        <li>
          <b>In Telegram</b>
          <span>Not yet. The bot comes together with real voyages.</span>
        </li>
      </ul>
    </section>
  )
}

/** The way out of the demo, and back to its beginning. */
function Foot() {
  const harbour = useHarbour()
  const wallets = useWallet()
  const { connection } = wallets
  const open = harbour.atSea.some((v) => mayBoard(factsOf(v, harbour.now).gate))
  return (
    <p className="mine-foot">
      <span>
        {connection.state === 'on' && connection.demo ? 'This is the demo wallet. ' : ''}What you do here is a demo and is kept only in this browser.{open ? '' : ' No ship takes a crew right now.'}
      </span>
      <button type="button" className="link" onClick={() => harbour.startOver()}>
        Start the demo over
      </button>
      <button type="button" className="link" onClick={() => wallets.leave()}>
        Disconnect {short(harbour.me ?? '')}
      </button>
    </p>
  )
}
