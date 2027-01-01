import { useMemo, useState } from 'react'
import { useHarbour } from '../../data/harbour'
import { whereOf } from '../../data/verdict'
import { factsOf, type PastVoyage } from '../../data/voyage'
import { count, day, minutes, percent, stretchOf, usd } from '../../data/words'
import { captainFrom, toCaptain, toShip } from '../../routes'
import { Frame } from '../../ui/Frame'
import { Headline } from '../../ui/Headline'
import { useDesk, useSide } from '../../ui/hooks'
import { ShipPicture } from '../../ui/Pictures'
import { CopyLink, Lines } from '../../ui/Pier'
import { ShareImage } from '../../ui/ShareImage'
import { nameOf } from '../voyage/Day'
import { Seas } from '../voyage/Ships'
import { bestOf, captainOf, ENOUGH, isGenesis, type Captain } from './crew'
import './captains.css'

/** One captain: both sides of their ship, what came of their crews, and the way aboard. */
export function Profile({ who }: { who: string }) {
  const harbour = useHarbour()
  const { me, now } = harbour
  const captain = captainOf(harbour, captainFrom(who))
  const name = captain ? nameOf(captain.who) : ''
  const splits = useMemo(() => [[name]], [name])
  if (!captain) return <Nobody />
  const { standing: s, past, sea } = captain
  const mine = captain.who === me
  const show = bestOf(captain, now) ?? sea[0] ?? null
  const paint = show?.address ?? past[0].address
  const fill = show ? factsOf(show, now).fill : undefined
  return (
    <Frame page="captain" className="profile" pierLabel={mine ? 'Your profile' : `Sail with ${name}`} pier={mine ? <Own captain={captain} /> : <Follow captain={captain} />}>
      <div className="fleets">
        <section className="plan" aria-labelledby="handle">
          <h1 id="handle" aria-label={name}>
            <Headline as="p" splits={splits} className="plan-name" />
          </h1>
          <p className="lead">{isGenesis(captain.who) ? 'Genesis Captain: our own account, sailing with our own money.' : mine ? 'This is you, as everybody else sees you.' : 'A captain who signed up with a wallet.'}</p>
          <div className="sides">
            <ShipPicture address={paint} side="port" turn={0} mirror={0} pad={0} fill={fill} bare={!show} label="Port side of the ship, bow to the left" />
            <ShipPicture address={paint} side="starboard" turn={0} mirror={0} pad={0} fill={fill} bare={!show} label="Starboard side of the ship, bow to the right" />
          </div>
          <p className="side-names small">
            <span>{show?.symbol ?? past[0].symbol}, port side</span>
            <span>The two sides never match. On the real ships they did not either.</span>
            <span>{show?.symbol ?? past[0].symbol}, starboard side</span>
          </p>
        </section>

        <section className="facts" aria-label="Record">
          {s.fresh ? (
            <p>
              <span>
                <b>New captain.</b> {s.voyages ? `${count(s.voyages, 'voyage')} finished.` : 'The first voyage is still on.'}
              </span>
              <small>It takes {ENOUGH} finished voyages before the numbers say anything</small>
            </p>
          ) : (
            <>
              <p>
                <span>
                  Crews made <b>{percent(s.crewGain)}</b> on average.
                </span>
                <small>Crew Realized ROI, {count(s.voyages, 'voyage')}</small>
              </p>
              <p>
                <span>
                  They got the better price in{' '}
                  <b>
                    {Math.round(s.clean * s.voyages)} of {s.voyages}
                  </b>
                  .
                </span>
                <small>Clean Exit Rate</small>
              </p>
            </>
          )}
          {captain.locked > 0 && (
            <p>
              <span>
                <b>{((captain.locked / (captain.locked + captain.crew)) * 100).toFixed(0)}%</b> of the money aboard is the captain’s.
              </span>
              <small>Skin-in-the-Game Ratio, {count(sea.length, 'ship')} at sea</small>
            </p>
          )}
        </section>

        {sea.length > 0 && (
          <section aria-labelledby="sea-now">
            <h2 id="sea-now" className="title cap-section">
              At sea now
            </h2>
            <Seas voyages={sea} />
          </section>
        )}
        {past.length > 0 && <Past voyages={past} mine={mine} />}
        {sea.length > 0 && <Poster captain={captain} />}
      </div>
    </Frame>
  )
}

/** Against the captain's own price, where each side got out. Windows again: amber is the crew, white is the captain. */
function Past({ voyages, mine }: { voyages: PastVoyage[]; mine: boolean }) {
  const crewAt = (v: PastVoyage) => v.crewExit / v.entry - 1
  const captainAt = (v: PastVoyage) => v.captainExit / v.entry - 1
  const all = voyages.flatMap((v) => [crewAt(v), captainAt(v)])
  const lo = Math.min(0, ...all) - 0.012
  const hi = Math.max(0, ...all) + 0.012
  const at = (value: number) => `${(((value - lo) / (hi - lo)) * 100).toFixed(2)}%`
  return (
    <section className="past" aria-labelledby="past-title">
      <div className="past-head">
        <h2 id="past-title" className="title">
          Came home
        </h2>
        <p className="key small">
          <span>
            <i className="pane" /> crew sold
          </span>
          <span>
            <i className="pane captain" /> {mine ? 'you' : 'captain'} sold
          </span>
          <span>
            <i className="key-line" /> price on boarding
          </span>
        </p>
      </div>
      <ol>
        {voyages.map((v) => {
          const [crew, captain] = [crewAt(v), captainAt(v)]
          const better = v.crewExit / v.captainExit - 1
          return (
            <li key={v.address}>
              <ShipPicture address={v.address} turn={0} mirror={0} pad={0} bare className="past-ship" />
              <p className="past-name">
                <a href={toShip(v.address)}>{v.symbol}</a>
                <span>
                  {day(v.hornAt)}, {count(v.wallets, 'wallet')}
                </span>
              </p>
              <div className="past-plot" aria-hidden>
                <span className="zero" style={{ left: at(0) }} />
                <span className="reach" style={{ left: at(Math.min(crew, captain)), right: `calc(100% - ${at(Math.max(crew, captain))})` }} />
                <i className="pane captain" style={{ left: at(captain) }} />
                <i className="pane" style={{ left: at(crew) }} />
              </div>
              <p className="past-made">
                <b>{percent(v.crewExit / v.crewEntry - 1)}</b>
                <span>crew made</span>
              </p>
              <p className="past-gap">
                <b>{v.kept ? 'unverified' : percent(better)}</b>
                <span>{v.kept ? 'coins taken back, not sold here' : `price ${better >= 0 ? 'better' : 'worse'} than the captain’s`}</span>
              </p>
            </li>
          )
        })}
      </ol>
      <p className="cap-foot small">Demo data: these voyages were made up in your browser, so there is nothing to look up on Solscan yet.</p>
    </section>
  )
}

/** A picture to post. Every voyage has its own paint, so nobody can pass off somebody else's. */
function Poster({ captain }: { captain: Captain }) {
  const [shared, setShared] = useState(captain.sea[0].address)
  const voyage = captain.sea.find((v) => v.address === shared) ?? captain.sea[0]
  return (
    <section className="poster" aria-labelledby="poster-title">
      <div>
        <h2 id="poster-title" className="title">
          Picture for X
        </h2>
        <p>Every voyage has its own paint, so every post looks different and nobody can pass off someone else’s ship.</p>
        {captain.sea.length > 1 && (
          <ul aria-label="Choose a ship">
            {captain.sea.map((v) => (
              <li key={v.address}>
                <button type="button" aria-pressed={v === voyage} onClick={() => setShared(v.address)}>
                  <ShipPicture address={v.address} turn={0} mirror={0} pad={0} />
                  <span className="label">{v.symbol}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <ShareImage voyage={voyage} />
    </section>
  )
}

// -------------------------------------------------------------------- piers

function Follow({ captain }: { captain: Captain }) {
  const { now } = useHarbour()
  const side = useSide()
  const desk = useDesk()
  const name = nameOf(captain.who)
  const best = bestOf(captain, now)
  const f = best && factsOf(best, now)
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        {best ? `Sail with ${name}` : 'No ship to board now'}
      </h2>
      {best && f ? (
        <>
          <p className="why">
            <b>{best.symbol}</b> takes a crew now, {whereOf(f.gain, 'their price')}. Horn in {stretchOf(f.toHorn)} at the latest{side ? `, and then you have ${minutes(f.headstart)} to sell first` : ''}.
          </p>
          {desk && <ShipPicture address={best.address} turn={0} mirror={0} pad={0} fill={f.fill} className="cap-best" />}
          <a className="slab go calm-go" href={toShip(best.address)}>
            See the {best.symbol} ship
          </a>
        </>
      ) : (
        <>
          <p className="why">{captain.sea.length ? 'Their ships are full, or their horn is close.' : 'All their ships are home.'} Others take a crew right now.</p>
          <a className="slab go calm-go" href="#ships">
            See other ships
          </a>
        </>
      )}
      {side && (
        <Lines
          rows={[
            ['Locked now', usd(captain.locked)],
            ['Aboard with them', usd(captain.crew)],
            ['Finished voyages', String(captain.standing.voyages)],
          ]}
        />
      )}
      {side && (
        <a className="link back" href="#captains">
          All captains
        </a>
      )}
    </>
  )
}

function Own({ captain }: { captain: Captain }) {
  const side = useSide()
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        Your profile
      </h2>
      <p className="why">Show it to the people you want aboard. It tells them how your crews did, and you can’t touch those numbers.</p>
      <div className="ride">
        <CopyLink to={toCaptain(captain.who)} text="Copy profile link" className="slab go" />
        {side && (
          <a className="slab pale" href="#launch">
            Launch another ship
          </a>
        )}
      </div>
      {side && (
        <Lines
          rows={[
            ['Locked now', usd(captain.locked)],
            ['Aboard with you', usd(captain.crew)],
            ['Finished voyages', String(captain.standing.voyages)],
          ]}
        />
      )}
      {side && <p className="aside-note">Demo: so far this link opens only in your browser.</p>}
    </>
  )
}

/** A link to somebody who never sailed here. */
function Nobody() {
  return (
    <Frame
      page="captain"
      className="profile"
      pier={
        <>
          <h2 className="title verdict">Look at the others</h2>
          <p className="why">Everybody who has locked their own money is on one page.</p>
          <a className="slab go calm-go" href="#captains">
            All captains
          </a>
        </>
      }
    >
      <div className="fleets">
        <h1 className="page-title">Never sailed</h1>
        <p className="lead cap-lost">No captain with this name has locked anything here. Captains of the demo are known only to the browser they sailed in.</p>
      </div>
    </Frame>
  )
}
