import Link from 'next/link'
import { volumeFor } from '../money'
import { exact, usd } from '../words'
import { Confirm, Gauge } from './Pier'

export type PayoutStep = 'idle' | 'asking' | 'issuing' | 'paying' | 'paid' | 'failed'

/** Fees on their way to the virtual card, as the screen that pays them out knows them. Money is in dollars. */
export interface Paying {
  step: PayoutStep
  /** Fees that wait. */
  due: number
  /** What the last payout came to. */
  sum: number
  /** The smallest payout this card takes. */
  least: number
  /** blank: there is no card yet. */
  card: 'blank' | 'live' | 'frozen'
  /** Last digits of the card, as they are to be shown; null while there are none. */
  digits: string | null
  ask: () => void
  stop: () => void
  pay: () => void
}

/** The button that pays a captain, and everything it can turn into. */
export function Payout({ pay: p }: { pay: Paying }) {
  const { step, due, least, sum, card, digits } = p
  const name = digits ? `virtual card ${digits}` : 'your virtual card'
  if (step === 'asking')
    return (
      <Confirm yes={card === 'blank' ? 'Issue it and pay out' : card === 'frozen' ? 'Unfreeze it and pay out' : `Pay out ${exact(due)}`} onYes={p.pay} onNo={p.stop}>
        {card === 'blank' && 'You have no virtual card yet, so we issue an online one. '}
        {card === 'frozen' && `Your virtual card${digits ? ` ${digits}` : ''} is frozen. `}
        {exact(due)} goes onto it. <b>Money goes one way:</b> you can spend it from the virtual card, but you can’t take it back off it.
      </Confirm>
    )
  if (step === 'issuing' || step === 'paying')
    return (
      <>
        <button type="button" className="slab go calm-go" disabled>
          {step === 'issuing' ? 'Issuing' : 'Paying out'}
        </button>
        <p className="small pay-says" role="status">
          {step === 'issuing' ? 'The bank is making an online virtual card.' : `${exact(sum)} is on its way to ${name}.`}
        </p>
      </>
    )
  if (step === 'paid')
    return (
      <>
        <Link className="slab go calm-go" href="/cards">
          Use the virtual card
        </Link>
        <p className="small pay-says" role="status">
          <b>Paid.</b> {exact(sum)} is on {name}.
        </p>
      </>
    )
  return (
    <>
      {step === 'failed' && (
        <p className="refusal pay-says" role="alert">
          The bank did not take the top-up. Your fees are still here. Try again in a minute.
        </p>
      )}
      {due < least ? (
        <div className="gauges">
          <Gauge label="To the next payout" says={`${exact(due)} of ${usd(least)}`} parts={[{ share: 1, name: `Crew trades of ${usd(Math.ceil(volumeFor(least - due) / 10) * 10)} more make up the rest.` }]} at={due / least} />
        </div>
      ) : (
        <button type="button" className="slab go calm-go" onClick={p.ask}>
          Pay out to virtual card
        </button>
      )}
    </>
  )
}
