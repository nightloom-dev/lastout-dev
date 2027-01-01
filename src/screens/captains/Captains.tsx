import { useRef, useState, type CSSProperties } from 'react'
import { demoAddress } from '../../data/demo'
import { useHarbour } from '../../data/harbour'
import { CAPTAIN_SHARE } from '../../data/money'
import { factsOf, stakeOf, type Voyage } from '../../data/voyage'
import { whereOf } from '../../data/verdict'
import { count, percent, stretchOf, usd } from '../../data/words'
import { STAKE } from '../../data/world'
import { toCaptain, toShip } from '../../routes'
import { Frame } from '../../ui/Frame'
import { useDesk, useSide, useSize } from '../../ui/hooks'
import { ShipPicture } from '../../ui/Pictures'
import { nameOf } from '../voyage/Day'
import { bestOf, captainsOf, ENOUGH, isGenesis, ORDERS, type Captain, type Order } from './crew'
import './captains.css'

/** A ship of this stake is this long, px, when there is room. Size goes by area, so four times the money is twice the length. */
const LENGTH = 15.2
const sizeOf = (v: Voyage) => Math.sqrt(stakeOf(v))

/** Everybody who has locked their own money, with their fleets to scale. */
export function Captains() {
  const harbour = useHarbour()
  const { me } = harbour
  const [order, setOrder] = useState<Order>('made')
  const sea = useRef<HTMLDivElement>(null)
  const { width } = useSize(sea)
  const captains = captainsOf(harbour, order)
  // One scale for all of them, or the sizes would say nothing.
  const longest = Math.max(1, ...captains.map((c) => c.sea.reduce((sum, v) => sum + sizeOf(v), 0)))
  const scale = Math.min(LENGTH, width / longest)

  return (
    <Frame page="captains" className="captains" pierLabel="Whom to sail with" pier={<Choose captains={captains} />}>
      <div className="fleets" ref={sea}>
        <h1 className="page-title">Captains</h1>
        <div className="cap-head">
          <p className="lead">The larger the ship, the more of their own money is locked in it.</p>
          <div className="choice" role="group" aria-label="Sort by">
            {ORDERS.map(({ id, name }) => (
              <button key={id} type="button" aria-pressed={order === id} onClick={() => setOrder(id)}>
                {name}
              </button>
            ))}
          </div>
        </div>
        <ol>
          {captains.map((c) => (
            <Band key={c.who} captain={c} me={me} scale={scale} order={order} />
          ))}
          <li className="cap-none">
            <ShipPicture address={demoAddress('none/next')} turn={0} mirror={0} pad={0} lock={0} phase={0.3} className="cap-none-ship" />
            <p>
              <b>Room for one more</b>
              <span>
                Lock from {usd(STAKE.min)} of your own money and you are on this page. {CAPTAIN_SHARE * 100}% of our fee on every trade your crew makes is yours.
              </span>
            </p>
            <a className="slab pale" href="#launch">
              Launch a ship
            </a>
          </li>
        </ol>
        <p className="cap-foot small">Demo data: the voyages on this page were made up in your browser. No real trader is shown until one really signs up.</p>
      </div>
    </Frame>
  )
}

function Band({ captain: c, me, scale, order }: { captain: Captain; me: string | null; scale: number; order: Order }) {
  const { now } = useHarbour()
  const { standing: s } = c
  const mine = c.who === me
  const better = Math.round(s.clean * s.voyages)
  return (
    <li className="cap-band" data-by={order}>
      <div className="cap-who">
        <h2>
          <a href={toCaptain(c.who)}>{nameOf(c.who)}</a>
        </h2>
        <p>{mine ? 'This is you' : isGenesis(c.who) ? 'Genesis Captain. Our own account, our own money' : 'Signed up with a wallet'}</p>
      </div>
      {s.fresh ? (
        <p className="cap-new">
          <b>New captain</b>
          <span>{s.voyages ? `${count(s.voyages, 'finished voyage')}, and it takes ${ENOUGH} to say anything` : 'The first voyage is not over yet'}</span>
        </p>
      ) : (
        <>
          <p data-of="made">
            <b>{percent(s.crewGain)}</b>
            <span>crews made on average</span>
          </p>
          <p data-of="clean">
            <b>
              {better} of {s.voyages}
            </b>
            <span>clean exits</span>
          </p>
        </>
      )}
      <p data-of="locked">
        <b>{usd(c.locked)}</b>
        <span>locked now</span>
      </p>
      <div className="cap-sea">
        {c.sea.map((v) => {
          const f = factsOf(v, now)
          const horn = f.phase !== 'active'
          return (
            <a key={v.address} href={toShip(v.address)} style={{ '--long': `${(sizeOf(v) * scale).toFixed(1)}px` } as CSSProperties} data-horn={horn || undefined} aria-label={`${v.symbol}, ${usd(f.stakeUsd)} locked`}>
              <span>
                <b>{v.symbol}</b> {usd(f.stakeUsd)}
              </span>
              <ShipPicture address={v.address} turn={0} mirror={0} pad={0} fill={f.fill} night={horn ? 1 : 0} />
            </a>
          )
        })}
        {c.sea.length === 0 && <span className="cap-ashore">All ships are home</span>}
      </div>
    </li>
  )
}

/** What the two measures mean, and the ship to begin with. */
function Choose({ captains }: { captains: Captain[] }) {
  const { now, me } = useHarbour()
  const side = useSide()
  const desk = useDesk()
  const top = captains.filter((c) => c.who !== me && !c.standing.fresh)
  const best = top.map((c) => bestOf(c, now)).find((v) => v !== null) ?? null
  const f = best && factsOf(best, now)
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        Judge them by their crews
      </h2>
      {side && (
        <p className="why">
          <b>Crews made</b> is what the people aboard earned on average. <b>Clean exits</b> counts the voyages on which they got a better price than the captain.
        </p>
      )}
      {best && f ? (
        <>
          {desk && <ShipPicture address={best.address} turn={0} mirror={0} pad={0} fill={f.fill} className="cap-best" />}
          <p className="why">
            <b>{best.symbol}</b> of {nameOf(best.captain)} takes a crew now, {whereOf(f.gain)}. Horn in {stretchOf(f.toHorn)} at the latest.
          </p>
          <a className="slab go calm-go" href={toShip(best.address)}>
            See the {best.symbol} ship
          </a>
        </>
      ) : (
        <>
          <p className="why">None of their ships takes a crew right now.</p>
          <a className="slab go calm-go" href="#launch">
            Launch a ship
          </a>
        </>
      )}
      {side && <p className="aside-note">A new captain has no numbers here: with fewer than {ENOUGH} finished voyages they would be luck.</p>}
    </>
  )
}
