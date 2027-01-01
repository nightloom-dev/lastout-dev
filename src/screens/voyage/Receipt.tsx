import { useEffect, useRef } from 'react'
import type { Facts, Voyage } from '../../data/voyage'
import { count, usd } from '../../data/words'
import { nameOf } from './Day'

interface Props {
  voyage: Voyage
  facts: Facts
  mine: boolean
  onClose: () => void
  onAgain: () => void
}

/** What the program answered. Red, because it is a refusal. */
export function Receipt({ voyage, facts, mine, onClose, onAgain }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return (
    <div ref={ref} className="receipt" role="alert" tabIndex={-1}>
      <p className="head">withdraw() failed: PassengersAboard (6000)</p>
      <p>
        {mine ? 'You' : nameOf(voyage.captain)} tried to take {usd(facts.stakeUsd)} out{facts.wallets > 0 && ` while ${count(facts.wallets, 'wallet is', 'wallets are')} aboard`}, and the horn has not sounded. The program said no.
      </p>
      <details>
        <summary>What the network would answer</summary>
        <ol className="small">
          <li>Instruction: Withdraw</li>
          <li>AnchorError occurred. Error Code: PassengersAboard. Error Number: 6000.</li>
          <li>failed: custom program error: 0x1770</li>
        </ol>
      </details>
      <p className="small">Demo: this ran in your browser. The program is not on mainnet yet.</p>
      <div className="receipt-row">
        <button type="button" className="slab pale" onClick={onClose}>
          Close
        </button>
        <button type="button" className="link" onClick={onAgain}>
          Try again
        </button>
      </div>
    </div>
  )
}
