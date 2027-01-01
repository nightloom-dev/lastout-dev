import { useEffect, useId, useState, type ReactNode } from 'react'
import { useHarbour } from '../../data/harbour'
import { BANK, BOOK, CODE_LIFE, COFFEE, DIGITS, PROBLEMS, REVIEW, Sandbox, sandbox, TEST_MONEY, TOPUP, useSandbox, type CardKind, type Problem } from '../../data/sandbox'
import { clock, exact, hour, stretchOf, usd } from '../../data/words'
import { askWallet } from '../../ui/dock'
import { Frame } from '../../ui/Frame'
import { useDesk, useSide } from '../../ui/hooks'
import { Payout, usePayout, type Paying } from '../../ui/Payout'
import { ShipPicture } from '../../ui/Pictures'
import { Confirm, Lines } from '../../ui/Pier'
import { Plastic } from '../../ui/Plastic'
import { Wall } from '../../ui/Wall'
import './card.css'

/** The number shows for so long and then hides itself, seconds. */
const SHOWN = 30
const DECLINED = [['DECLINED'], ['DECL', 'INED'], ['DEC', 'LINED']]

type Panel = 'none' | 'number?' | 'number' | 'fees'

/** The card a captain is paid to. In the sandbox anybody can have one and pay with it. */
export function Card() {
  const harbour = useHarbour()
  const box = useSandbox()
  const pay = usePayout()
  const side = useSide()
  const desk = useDesk()
  const [live, setLive] = useState(false)
  const [kind, setKind] = useState<CardKind>('online')
  const [phone, setPhone] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [panel, setPanel] = useState<Panel>('none')
  const { state, balance } = box
  const { commands, atSea, flagship, me, now } = harbour
  const due = harbour.fees?.due ?? 0

  useEffect(() => sandbox.watch(), [])
  useEffect(() => box.tick(now), [box, now])

  // ------------------------------------------------------------- the number hides itself
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (panel !== 'number') return
    setLeft(SHOWN)
    const timer = window.setInterval(() => setLeft((s) => s - 1), 1000)
    // Nor does it stay when nobody is looking.
    const hide = () => document.hidden && setPanel('none')
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [panel])
  useEffect(() => {
    if (panel === 'number' && left < 0) setPanel('none')
  }, [panel, left])

  // ---------------------------------------------------------- what the card has just done
  const last = box.events[0]
  const [fresh, setFresh] = useState<number | null>(null)
  const [seen, setSeen] = useState(last?.id ?? 0)
  if (last && last.id !== seen) {
    setSeen(last.id)
    setFresh(last.moved !== 0 || last.refused ? last.id : null)
  }
  useEffect(() => {
    if (fresh === null) return
    const timer = window.setTimeout(() => setFresh(null), 2200)
    return () => clearTimeout(timer)
  }, [fresh])
  const deed = fresh === null ? null : (box.events.find((e) => e.id === fresh) ?? null)
  const shut = deed?.refused === true && deed.name === 'card.transaction'

  const paint = box.paint ?? commands[0]?.address ?? flagship.address
  const boats = [...new Set([...commands.slice(0, 1), ...atSea])].slice(0, 5)
  const shows = live ? 'blank' : state
  const told = !live && panel === 'number'

  const issue = () => {
    const wrong = box.issue(kind, phone)
    setProblem(wrong)
  }

  const phoneId = useId()
  const phoneField = kind === 'standard' && (
    <div className="vc-phone">
      <label htmlFor={phoneId}>Phone, with the country code</label>
      <input
        id={phoneId}
        className="field"
        type="tel"
        autoComplete="tel"
        placeholder="+1 555 010 2030"
        value={phone}
        aria-invalid={problem !== null}
        aria-describedby={`${phoneId}-note`}
        onChange={(e) => {
          setPhone(e.target.value)
          setProblem(null)
        }}
      />
      <p id={`${phoneId}-note`} className={problem ? 'refusal' : 'small soft'} role={problem ? 'alert' : undefined}>
        {problem ? PROBLEMS[problem] : 'Any number will do here and none is sent anywhere. One that ends in 0000 is refused, to show what that looks like.'}
      </p>
    </div>
  )
  const kinds = (
    <>
      <div className="choice vc-kinds" role="group" aria-label="Which virtual card">
        {(['online', 'standard'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === kind}
            onClick={() => {
              setKind(k)
              setProblem(null)
            }}
          >
            {k === 'online' ? 'Online' : 'Standard'}
          </button>
        ))}
      </div>
      <Lines
        rows={
          kind === 'online'
            ? [
                ['Ready', 'at once'],
                ['Phone number', 'not needed'],
                ['Top-ups', `from ${usd(TOPUP.online.next)}`],
                ['Apple Pay, Google Pay', 'no'],
              ]
            : [
                ['Ready', 'in a few minutes'],
                ['Phone number', 'needed'],
                ['Top-ups', `${usd(TOPUP.standard.first)} first, then from ${usd(TOPUP.standard.next)}`],
                ['Apple Pay, Google Pay', 'yes'],
              ]
        }
      />
      {phoneField}
    </>
  )

  // --------------------------------------------------------------------- actions
  const able = state === 'live'
  const broke = able && !box.canPay(Sandbox.coffee)
  const main =
    state === 'waiting' ? (
      <button type="button" className="slab go calm-go" onClick={() => box.activate()}>
        Activate it now
      </button>
    ) : state === 'frozen' ? (
      <button type="button" className="slab go calm-go" onClick={() => box.freeze()}>
        Unfreeze
      </button>
    ) : broke ? (
      <button type="button" className="slab go calm-go" onClick={() => box.topUp(TEST_MONEY, 'test')}>
        Add {usd(TEST_MONEY)} of test money
      </button>
    ) : (
      <button type="button" className="slab go calm-go" onClick={() => box.coffee()}>
        Buy a {exact(COFFEE)} coffee
      </button>
    )
  const more = (
    <div className="vc-more">
      <button type="button" className="slab" disabled={!able} onClick={() => box.overreach()}>
        Try a declined payment
      </button>
      <button type="button" className="slab" disabled={!able || !box.canPay(BOOK + Sandbox.bookFees)} onClick={() => box.askForCode()}>
        Pay with 3-D Secure
      </button>
      <button type="button" className="slab" disabled={!able && state !== 'frozen'} onClick={() => setPanel(told ? 'none' : 'number?')}>
        {told ? `Hide the number, ${clock(Math.max(0, left) * 1000)}` : 'Show the number'}
      </button>
      {state !== 'frozen' && (
        <button type="button" className="slab" disabled={!able} onClick={() => box.freeze()}>
          Freeze
        </button>
      )}
    </div>
  )
  const feesLine = me
    ? due >= pay.least && (
        <button type="button" className="link vc-fees" onClick={() => setPanel('fees')}>
          Pay your {exact(due)} of fees out to it
        </button>
      )
    : null

  // ------------------------------------------------------------------------ pier
  const head = (
    <>
      <p className="sum-of">On the virtual card</p>
      <h2 className="sum" tabIndex={-1} data-arrive aria-label={`${exact(balance)} on the virtual card`}>
        {exact(balance)}
      </h2>
    </>
  )
  const secure = box.secure && (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        The shop asks for a code
      </h2>
      <p className="vc-code" aria-label={`Code ${box.secure.code}`}>
        {box.secure.code}
      </p>
      <p className="why">
        A 3-D Secure code for a {usd(BOOK)} book from abroad. It works once, for the next {stretchOf(Math.min(CODE_LIFE, box.secure.until - now))}. We never send it to a chat and never keep it.
      </p>
      <button type="button" className="slab go calm-go" onClick={() => box.useCode()}>
        Pay {usd(BOOK)} with it
      </button>
      <div className="go-more">
        <button type="button" className="slab pale" onClick={() => box.dropCode()}>
          Don’t pay
        </button>
      </div>
    </>
  )

  const pier = () => {
    if (live) return <Live />
    if (state === 'blank')
      return (
        <>
          <h2 className="title verdict" tabIndex={-1} data-arrive>
            Try a virtual card
          </h2>
          <p className="why">Captains are paid to one like this. Yours comes with {usd(TEST_MONEY)} of test money. No wallet is needed.</p>
          {side && kinds}
          <button type="button" className="slab go calm-go" onClick={issue}>
            Issue virtual card
          </button>
        </>
      )
    if (secure) return secure
    if (panel === 'number?')
      return (
        <>
          {head}
          <Confirm yes={`Show it for ${SHOWN} seconds`} onYes={() => setPanel('number')} onNo={() => setPanel('none')}>
            The number and the code will be on the screen for {SHOWN} seconds. Look who is next to you. We don’t keep them, so they can’t leak from here.
          </Confirm>
        </>
      )
    if (panel === 'fees') return <Fees pay={pay} onBack={() => setPanel('none')} />
    return (
      <>
        {head}
        <p className="why">
          {state === 'waiting' ? (
            <>
              The bank is switching it on. It sends no message about that, so we ask every 30 seconds, next in {clock(box.asked(now))}.
            </>
          ) : state === 'frozen' ? (
            'Frozen. No payment goes through until you unfreeze it.'
          ) : broke ? (
            'The test money is spent. Take some more, or start with a fresh card.'
          ) : side ? (
            'Test money. Nothing here is charged and no wallet is needed.'
          ) : (
            'Test money. Nothing is charged.'
          )}
        </p>
        {main}
        {side && more}
        {side && feesLine}
      </>
    )
  }

  const scene = live ? 'live' : `${state}/${box.secure ? 'code' : panel === 'fees' ? `fees/${pay.step}` : panel === 'number?' ? panel : ''}`
  return (
    <Frame
      page="card"
      className="vc"
      pierLabel="Your virtual card"
      plate={live ? 'Live' : 'Sandbox'}
      plateSwitch={<Modes live={live} onChange={setLive} />}
      scene={scene}
      pier={
        <>
          {pier()}
          {desk && !live && state !== 'blank' && <Bank />}
        </>
      }
    >
      <section className="vc-sea">
        <h1 className="visually-hidden">Virtual card</h1>
        {!side && <Modes live={live} onChange={setLive} />}
        <div className="vc-holder">
          <Plastic address={paint} state={shows} back={told} told={told} />
          {shut && <Wall splits={DECLINED} />}
          {deed && !shut && !live && (
            <p key={deed.id} className="vc-slip" aria-hidden>
              <b>{deed.moved > 0 ? `+${exact(deed.moved)}` : `−${exact(-deed.moved)}`}</b>
              <span>{deed.moved > 0 ? 'came in' : deed.text.split(',')[0]}</span>
            </p>
          )}
        </div>
        <div className="vc-paint">
          <h2 id="paint-title">Paint it like</h2>
          <ul aria-labelledby="paint-title">
            {boats.map((v) => (
              <li key={v.address}>
                <button type="button" aria-pressed={v.address === paint} aria-label={`${v.symbol}${v.captain === me ? ', your ship' : ''}`} onClick={() => box.wear(v.address)}>
                  <ShipPicture address={v.address} turn={0} mirror={0} pad={0} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {!side && (
        <div className="band vc-page">
          {!live && state === 'blank' && kinds}
          {!live && state !== 'blank' && !box.secure && (
            <>
              {more}
              {feesLine}
            </>
          )}
          {!live && state !== 'blank' && <Bank all />}
        </div>
      )}
      <About kind={box.kind} issued={state !== 'blank'} />
    </Frame>
  )
}

/** Test money, or real. */
function Modes({ live, onChange }: { live: boolean; onChange: (live: boolean) => void }) {
  return (
    <div className="choice vc-modes" role="group" aria-label="Which money">
      <button type="button" aria-pressed={!live} onClick={() => onChange(false)}>
        Sandbox
      </button>
      <button type="button" aria-pressed={live} onClick={() => onChange(true)}>
        Live
      </button>
    </div>
  )
}

/** A captain's fees, from here as well. */
function Fees({ pay, onBack }: { pay: Paying; onBack: () => void }) {
  return (
    <>
      <p className="sum-of">Your fees</p>
      <h2 className="sum" tabIndex={-1} data-arrive>
        {exact(pay.step === 'paid' ? pay.sum : pay.due)}
      </h2>
      {pay.step === 'paid' ? (
        <>
          <p className="why" role="status">
            They are on virtual card {DIGITS} now.
          </p>
          <button type="button" className="slab go calm-go" onClick={onBack}>
            Back to the card
          </button>
        </>
      ) : (
        <>
          {pay.step === 'idle' && <p className="why">What your crews have earned you so far. All of it goes onto this card.</p>}
          <Payout pay={pay} />
          {pay.step === 'idle' && (
            <button type="button" className="link back" onClick={onBack}>
              Not now
            </button>
          )}
        </>
      )}
    </>
  )
}

/** Real money. It is not there yet, and this says so. */
function Live() {
  const { me, commands } = useHarbour()
  const sails = commands.some((v) => !v.end)
  return (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        For captains at sea
      </h2>
      <p className="why">A live virtual card spends real dollars, so it goes to captains who have a ship out. Their fees are its money.</p>
      <p className="why">
        {sails ? 'You have a ship at sea, so one of the first is yours. ' : ''}Live cards open together with the program on Solana. Until then the sandbox does everything a live one will.
      </p>
      {me === null ? (
        <button type="button" className="slab go calm-go" onClick={() => askWallet('launch')}>
          Connect wallet
        </button>
      ) : (
        <a className="slab go calm-go" href={sails ? '#me' : '#launch'}>
          {sails ? 'Your ships' : 'Launch a ship'}
        </a>
      )}
      <div className="manifest">
        <p>
          <b>Receipts of live cards</b>
        </p>
        <p className="soft">None yet. The first thing a captain buys with one will be listed here: the shop and the sum, nothing else.</p>
      </div>
    </>
  )
}

/** Every event of the card, as the bank sends it. */
function Bank({ all = false }: { all?: boolean }) {
  const { events } = useSandbox()
  const shown = all ? events : events.slice(0, 4)
  return (
    <div className="manifest bank">
      <p>
        <b>What the bank told us</b>
      </p>
      <ol role="log" aria-label="Webhooks">
        {shown.map((e) => (
          <li key={e.id} data-refused={e.refused || undefined}>
            <time dateTime={new Date(e.at).toISOString()}>{hour(e.at)}</time>
            <span>{e.text}</span>
            <small>
              {e.name}
              {e.checked && ', signature checked'}
            </small>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** What it costs and where its limits are. Said before anybody has one. */
function About({ kind, issued }: { kind: CardKind; issued: boolean }) {
  const box = useSandbox()
  const costs: [string, ReactNode][] = [
    [exact(BANK.purchase), 'a purchase up to $50'],
    [exact(BANK.foreign), 'a purchase that is not in dollars'],
    ['1–2%', 'on top when it crosses a border'],
    [exact(BANK.secure), 'a 3-D Secure check'],
    [exact(BANK.declined), 'a declined payment'],
  ]
  return (
    <section className="vc-about" aria-labelledby="costs-title">
      <div>
        <h2 id="costs-title" className="head">
          What the bank takes
        </h2>
        <dl>
          {costs.map(([sum, what]) => (
            <div key={sum + String(what)}>
              <dt>{what}</dt>
              <dd>{sum}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="vc-rules">
        <h2 className="head">What to know</h2>
        <p>
          <b>Money goes one way.</b> It can be spent from a virtual card, but not taken back off it. That is why fees wait until you ask for them.
        </p>
        <p>
          <b>What is on it is its limit.</b> A shop can never take more. A top-up of {usd(REVIEW)} or more is looked at by a person first.
        </p>
        <p>
          <b>Here your browser plays the bank.</b> Events, fees and limits are the ones Vibed documents for its Cards API. No card exists and no money moves.
          {issued && (
            <>
              {' '}
              <button type="button" className="link" onClick={() => box.reset()}>
                Start with a fresh {kind} card
              </button>
            </>
          )}
        </p>
      </div>
    </section>
  )
}
