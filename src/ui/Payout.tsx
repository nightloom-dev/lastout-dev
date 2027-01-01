import { useState } from 'react'
import { useHarbour } from '../data/harbour'
import { volumeFor } from '../data/money'
import { DIGITS, sandbox, TOPUP, useSandbox } from '../data/sandbox'
import { exact, usd } from '../data/words'
import { Confirm, Gauge } from './Pier'

/** How long the demo takes over what a bank would take, ms. Issuing is as long as the card needs to put its paint on. */
const TAKES = { asking: 500, issuing: 1700, paying: 1300 } as const

type Step = 'idle' | 'asking' | 'issuing' | 'paying' | 'paid' | 'failed'

const wait = (ms: number) => new Promise<void>((go) => setTimeout(go, ms))

/** Fees on their way to the virtual card. The page keeps it, so that it can say where its pier is. */
export function usePayout() {
  const harbour = useHarbour()
  const box = useSandbox()
  const [step, setStep] = useState<Step>('idle')
  const [sum, setSum] = useState(0)
  const due = harbour.fees?.due ?? 0
  const pay = async () => {
    setSum(due)
    if (sandbox.state === 'blank') {
      setStep('issuing')
      await wait(TAKES.asking)
      sandbox.issue('online', '', 0)
      await wait(TAKES.issuing)
    }
    if (sandbox.state === 'frozen') sandbox.freeze()
    setStep('paying')
    await wait(TAKES.paying)
    setStep(sandbox.topUp(due, 'fees') && harbour.does({ do: 'pay', usd: due }) ? 'paid' : 'failed')
  }
  return {
    step,
    due,
    /** What the last payout came to. */
    sum,
    least: box.state === 'blank' ? TOPUP.online.first : box.least,
    card: box.state,
    ask: () => setStep('asking'),
    stop: () => setStep('idle'),
    pay,
  }
}

export type Paying = ReturnType<typeof usePayout>

/** The button that pays a captain, and everything it can turn into. */
export function Payout({ pay: p }: { pay: Paying }) {
  const { step, due, least, sum, card } = p
  if (step === 'asking')
    return (
      <Confirm yes={card === 'blank' ? 'Issue it and pay out' : card === 'frozen' ? 'Unfreeze it and pay out' : `Pay out ${exact(due)}`} onYes={() => void p.pay()} onNo={p.stop}>
        {card === 'blank' && 'You have no virtual card yet, so we issue an online one in the sandbox. '}
        {card === 'frozen' && `Your virtual card ${DIGITS} is frozen. `}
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
          {step === 'issuing' ? 'The bank is making an online virtual card.' : `${exact(sum)} is on its way to virtual card ${DIGITS}.`}
        </p>
      </>
    )
  if (step === 'paid')
    return (
      <>
        <a className="slab go calm-go" href="#card">
          Use the virtual card
        </a>
        <p className="small pay-says" role="status">
          <b>Paid.</b> {exact(sum)} is on virtual card {DIGITS}.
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
