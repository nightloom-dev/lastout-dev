import type { ReactNode } from 'react'
import { hornEnds, notesOf, type Facts, type Landed, type Position, type Voyage } from '../../data/voyage'
import { clock, percent, price, short } from '../../data/words'
import { Clock } from '../../ui/Clock'

interface Props {
  voyage: Voyage
  facts: Facts
  position: Position | null
  landed: Landed | null
  mine: boolean
  /** The hour on the ship: a replay has its own. */
  now: () => number
  /** Wallets aboard when the horn sounded. */
  crew: number
  /** Whose wallet is the visitor's, so that the list can call it "you". */
  me: string | null
  children?: ReactNode
}

/** After the horn. One thing matters, so it is as large as the picture. */
export function Night({ voyage, facts, position, landed, mine, now, crew, me, children }: Props) {
  const { symbol, end } = voyage
  const running = facts.left > 0 && !end
  const exits = notesOf(voyage).filter((n) => n.kind === 'leave' && n.at >= voyage.hornAt!)
  const title = end ? 'The captain left last' : facts.phase === 'released' ? 'The lock is open' : mine ? 'Your crew goes first' : position ? 'You go first' : landed ? 'You went first' : 'The crew goes first'
  return (
    <div className="night-words">
      <Clock until={hornEnds(voyage)} total={voyage.headstart * 1000} now={now} className="horn-clock" />
      <div className="horn-words">
        <h1 className="title">{title}</h1>
        {end ? (
          <p className="lead">
            {end.crewExit !== null ? (
              <>
                The crew sold at {price(end.crewExit)} on average, the captain at {price(end.captainExit)}. Going first was worth{' '}
                <b>{percent(Math.abs(end.crewExit / end.captainExit - 1))}</b>.
              </>
            ) : (
              <>Nobody was aboard when the clock ran out. The captain took their coins at {price(end.captainExit)}.</>
            )}
          </p>
        ) : (
          <p className="lead">
            The {symbol} horn has sounded. {running ? `Until the clock runs out ${mine ? 'you' : 'the captain'} can’t sell.` : `${mine ? 'You' : 'The captain'} can sell from now on.`}
          </p>
        )}
        {!end && (
          <p className="horn-left">
            <b>
              {facts.wallets} of {crew}
            </b>{' '}
            still aboard
          </p>
        )}
        <ol className="exits">
          {exits.slice(0, 4).map((n) => (
            <li key={`${n.who}${n.at}`}>
              {/* By the clock above: the sooner they went, the more was left on it. */}
              <time>{clock(hornEnds(voyage) - n.at)}</time>
              <i className={`pane ${n.who === me ? 'you' : 'off'}`} />
              <span>
                {n.who === me ? 'you' : short(n.who)} left at {price(n.price)}
              </span>
            </li>
          ))}
        </ol>
        {children}
      </div>
    </div>
  )
}
