import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { DEMO_WALLET } from '../../data/demo'
import { useHarbour } from '../../data/harbour'
import { CAPTAIN_SHARE, TRADE_FEE } from '../../data/money'
import { coinsFor } from '../../data/voyage'
import { coins, hour, minutes, moment, percent, usd } from '../../data/words'
import { LOCKED, STAKE } from '../../data/world'
import { toShip } from '../../routes'
import { Slipway, type Slip } from '../../stage/slipway'
import { askWallet } from '../../ui/dock'
import { Frame } from '../../ui/Frame'
import { useDesk, useFonts, useSide, useSize, useStill } from '../../ui/hooks'
import { Amounts, CopyLink, Lines } from '../../ui/Pier'
import { TokenField } from './TokenField'
import './launch.css'

const STAKES = [10, 50, 100, 500] as const
const HEADSTARTS = [
  { s: 60, name: '1 min' },
  { s: 120, name: '2 min' },
  { s: 300, name: '5 min' },
] as const
const LENGTHS = [
  { s: 3600, name: '1 h' },
  { s: 21_600, name: '6 h' },
  { s: 86_400, name: '1 day' },
  { s: 604_800, name: '7 days' },
] as const
/** Characters a captain has to say why. */
const WHY_MOST = 90
/** How long the demo takes over what a network would take, ms. */
const TAKES = { buying: 900, locking: 1500 } as const

const within = (t: number) => Math.min(1, Math.max(0, t))

/** How far the paint has run: not at all without a token, and the further, the more of their own money is in it. */
const paintFor = (ready: boolean, stake: number) => (ready ? 690 + 410 * Math.sqrt(within(Math.log(Math.max(stake, 1) / STAKE.min) / Math.log(STAKE.max / STAKE.min))) : -400)

/** How high the sun stands over the water, in radii: a long voyage starts early in the day. */
const sunFor = (length: number) => 0.62 + 0.74 * within(Math.log(length / 3600) / Math.log(168))

/** From the water up to the top of the mast, and down to the end of what the water shows, ship units. */
const [TALL, WET] = [411, 54]

/**
 * Where the ship stands. On a phone that stands, the picture is filled: the mast begins under the
 * name, and the words of the line below begin where the water has nothing more to show.
 */
function slipOf(width: number, height: number, side: boolean, desk: boolean, out: boolean): Slip {
  const words = height - (out ? 101 : 77)
  const water = Math.round(side ? height * 0.68 : (TALL * words + WET * 188) / (TALL + WET))
  const k = side ? Math.min(width / 825, (water - (desk ? 86 : 56)) / TALL) : Math.min(width / 620, (water - 188) / TALL)
  return { width, height, water, k, cx: width - (side ? 25 : 10) - 148 * k }
}

/** The captain's side of the same picture. Every choice in the form is a change on the ship or on the line below it. */
export function Launch({ symbol }: { symbol: string | null }) {
  const harbour = useHarbour()
  const { world, me, now, purse } = harbour
  const side = useSide()
  const desk = useDesk()
  const still = useStill()
  const fonts = useFonts()

  const [token, setToken] = useState(symbol)
  const [stake, setStake] = useState<number | null>(50)
  const [headstart, setHeadstart] = useState(120)
  const [length, setLength] = useState(21_600)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState<'buying' | 'locking' | null>(null)
  /** Address of the ship that has just been launched. */
  const [out, setOut] = useState<string | null>(null)
  useEffect(() => {
    if (symbol) setToken(symbol)
  }, [symbol])

  const hero = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Slipway | null>(null)
  const { width, height } = useSize(hero)
  const slip = slipOf(width, height, side, desk, out !== null)

  const bought = purse?.bought ?? null
  const ship = out ? world.ship(out) : undefined
  const ticker = ship?.symbol ?? bought?.symbol ?? token
  const market = ticker ? world.markets.get(ticker) : undefined
  const refused = ticker && !market ? `We don’t know ${ticker}. Look for another one.` : market?.listing.refused
  const ready = !!market && !refused
  const berth = out ?? world.berth(me ?? DEMO_WALLET)
  const paint = paintFor(ready, bought?.usd ?? stake ?? 0)

  // ------------------------------------------------------------------ picture
  useLayoutEffect(() => {
    if (!canvas.current) return
    const s = new Slipway(canvas.current, still)
    stage.current = s
    s.start()
    return () => {
      s.dispose()
      stage.current = null
    }
  }, [still])
  useLayoutEffect(() => {
    if (width && height) stage.current?.layout(slip)
  })
  useLayoutEffect(() => {
    if (width && height) stage.current?.show(berth, paint)
  }, [berth, paint, still, width > 0 && height > 0])
  useEffect(() => stage.current?.letter(), [fonts, still])

  const point = (e: PointerEvent) => {
    const box = hero.current?.getBoundingClientRect()
    if (!box || e.pointerType === 'touch') return
    stage.current?.setPointer(((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1)
  }

  // ------------------------------------------------------------------ the deed
  const turn = useRef(0)
  useEffect(
    () => () => {
      turn.current++
    },
    [],
  )
  const wrong = !ticker
    ? 'Choose a token'
    : !ready
      ? 'Choose another'
      : bought
        ? null
        : stake === null
          ? 'Type an amount'
          : stake < STAKE.min
            ? `From ${usd(STAKE.min)}`
            : stake > STAKE.max
              ? `Up to ${usd(STAKE.max)}`
              : purse && stake > purse.usdc
                ? `You have ${usd(purse.usdc)}`
                : null

  const lock = async () => {
    if (!me) return askWallet('launch')
    const mine = ++turn.current
    const passed = (ms: number) => new Promise<boolean>((go) => setTimeout(() => go(mine === turn.current), ms))
    stage.current?.hurry(true)
    if (!bought) {
      setBusy('buying')
      if (!(await passed(TAKES.buying))) return
      if (!harbour.does({ do: 'buy', symbol: ticker!, usd: stake! })) return rest()
    }
    setBusy('locking')
    if (!(await passed(TAKES.locking))) return
    const address = world.berth(me)
    // The ship and the page have to change together, or the next ship would be seen for a moment.
    flushSync(() => {
      if (harbour.does({ do: 'lock', headstart, length, why: why.trim() || undefined })) setOut(address)
      setBusy(null)
    })
    if (world.ship(address)) void stage.current?.launch()
    else rest()
  }
  const rest = () => {
    turn.current++
    setBusy(null)
    stage.current?.hurry(false)
  }
  const again = () => {
    setOut(null)
    setWhy('')
  }

  // ------------------------------------------------------------------- in words
  const from = ship ? ship.openedAt : now
  const hornAt = ship ? ship.autoHornAt : now + (length - headstart) * 1000
  const head = ship ? ship.headstart : headstart
  const freeAt = hornAt + head * 1000
  const money = bought?.usd ?? stake ?? 0
  const got = bought ? bought.coins : market && !refused ? coinsFor(stake ?? 0, market.price) : 0
  const stock = market?.listing.kind === 'stock'

  const note = refused ? (
    <p className="refusal" role="alert">
      {refused}
    </p>
  ) : stock ? (
    <p className="small">Can sail, but its issuer can freeze it, even under the lock. Not for US residents.</p>
  ) : ready ? (
    <p className="small">Can sail: no one can print more or freeze it.</p>
  ) : (
    <p className="small">Most tokens and tokenized US stocks can sail.</p>
  )
  const noteId = useId()
  const whyId = useId()

  const form = (
    <fieldset className="l-form" disabled={busy !== null}>
      {(!bought || busy) && (
        <>
          <div>
            <TokenField label="What you lock" markets={[...world.markets.values()]} value={token} onChange={setToken} describedBy={noteId} />
            <div id={noteId} className="l-note">
              {note}
            </div>
          </div>
          <Field name="Your own money">
            <Amounts label="Your own money" presets={STAKES} value={stake} onChange={setStake} />
          </Field>
        </>
      )}
      <Field name="Headstart for the crew">
        <Options label="Headstart for the crew" options={HEADSTARTS} value={headstart} onChange={setHeadstart} />
      </Field>
      <Field name="Longest voyage">
        <Options label="Longest voyage" options={LENGTHS} value={length} onChange={setLength} />
      </Field>
      <div>
        <label className="l-label" htmlFor={whyId}>
          Why this one <small>{why.length > 60 ? `${WHY_MOST - why.length} left` : 'if you want to say'}</small>
        </label>
        <input id={whyId} className="field" maxLength={WHY_MOST} placeholder={`Up to ${WHY_MOST} characters`} value={why} onChange={(e) => setWhy(e.target.value)} autoComplete="off" />
      </div>
    </fieldset>
  )
  const sums = (
    <Lines
      rows={[
        ...(purse && !bought ? [['In your wallet', usd(purse.usdc)] as [string, string]] : []),
        ['Goes under lock', got ? `${coins(got * LOCKED)} ${ticker}` : 'nothing yet'],
        ...(got ? [['Left over, not locked', `about ${coins(Number((got * (1 - LOCKED)).toPrecision(2)))} ${ticker}`] as [string, string]] : []),
        ...(bought && !busy ? [] : [[`Fee, ${percent(TRADE_FEE).replace('+', '')}`, usd(Math.round(money * TRADE_FEE * 100) / 100)] as [string, string]]),
        ['You sign', 'once'],
      ]}
    />
  )

  const button = (
    <button type="button" className="slab go" disabled={wrong !== null || busy !== null} onClick={() => void lock()}>
      {busy === 'buying' ? 'Buying' : busy === 'locking' ? 'Locking' : (wrong ?? (bought ? 'Lock what you bought' : `Buy and lock ${usd(stake!)}`))}
    </button>
  )
  const after = busy ? (
    <p className="small l-after" role="status">
      {busy === 'buying' ? `Buying ${ticker} for ${usd(money)}.` : 'Bought. Putting it under the lock.'}{' '}
      <button type="button" className="link" onClick={rest}>
        Stop here
      </button>
    </p>
  ) : bought ? (
    <p className="small l-after">
      Or{' '}
      <button type="button" className="link" onClick={() => harbour.does({ do: 'sell' })}>
        sell it back
      </button>
      . Until it is locked you can sell like anyone else.
    </p>
  ) : (
    <p className="small l-after">Nobody can undo it before the horn, and neither can you.{me ? ' Demo: nothing is signed.' : ''}</p>
  )

  const halfway = bought && !busy && (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        Bought, but not locked
      </h2>
      <p className="why">
        {coins(bought.coins)} {bought.symbol} for {usd(bought.usd)} is in your wallet. Nobody sails with you until it is under the lock.
      </p>
    </>
  )

  const details = ship && (
    <>
      <Lines
        rows={[
          ['Under lock', `${coins(ship.stakes[0].coins)} ${ship.symbol}`],
          ['Horn at the latest', moment(ship.autoHornAt, now)],
          ['Headstart for the crew', minutes(ship.headstart)],
        ]}
      />
      <p className="aside-note">Demo: this ship lives in your browser, so for now its link opens only here.</p>
      <button type="button" className="link l-again" onClick={again}>
        Launch another
      </button>
    </>
  )
  const success = ship && (
    <>
      <h2 className="title verdict" tabIndex={-1} data-arrive>
        Your ship is out
      </h2>
      <p className="why l-crew">
        {usd(money || ship.stakes[0].usd)} of your own money is locked. Now it needs a crew: on every trade they make, {CAPTAIN_SHARE * 100}% of our fee is yours.
      </p>
      <a className="slab go calm-go" href={toShip(ship.address)}>
        See your ship
      </a>
      <div className="go-more">
        <CopyLink to={toShip(ship.address)} text="Copy ship link" />
      </div>
      {side && details}
    </>
  )

  const aside = (
    <p className="l-links">
      <a className="link" href="#me">
        Your ships
      </a>
      <a className="link" href="#captains">
        All captains
      </a>
    </p>
  )
  const lead = (
    <p className="lead l-lead">
      {ship
        ? `Locked until ${moment(hornAt, now)}, or until you sound the horn. Your crew goes first, and you go last.`
        : `Lock your own ${usd(money || 50)} first. People sail with you because you can’t sell before them, and you earn ${CAPTAIN_SHARE * 100}% of our fee on every trade they make.`}
    </p>
  )

  const scene = ship ? 'out' : bought && !busy ? 'halfway' : 'form'
  return (
    <Frame
      page="launch"
      className="launch"
      pierLabel="Launch a ship"
      scene={scene}
      pier={
        success ??
        (side ? (
          <>
            {halfway}
            {form}
            {sums}
            <div className="l-done">
              {button}
              {after}
            </div>
          </>
        ) : (
          <>
            {halfway || (
              <p className="l-line">
                {ready ? (
                  <>
                    <b>
                      {usd(money)} of {ticker}
                    </b>
                    , horn at {moment(hornAt, now)} at the latest
                  </>
                ) : (
                  (refused ?? 'Your own money goes in first')
                )}
              </p>
            )}
            {button}
            {(busy || bought) && after}
          </>
        ))
      }
    >
      <section ref={hero} className="slip" data-out={ship ? true : undefined} onPointerMove={point} onPointerLeave={() => stage.current?.setPointer(null)} style={{ '--water': `${slip.water}px`, '--k': slip.k, '--cx': `${slip.cx}px`, '--high': sunFor(ship ? (freeAt - from) / 1000 : length) } as CSSProperties}>
        <div className="l-sky" aria-hidden>
          <i />
        </div>
        <h1 className="l-title" aria-label={ship ? `${ship.symbol} is launched` : 'Launch a ship'} data-long={(ship && ship.symbol.length > 5) || undefined}>
          {ship ? ship.symbol : 'Launch'}
        </h1>
        {side && (
          <div className="l-words">
            {lead}
            {!desk && aside}
          </div>
        )}
        <canvas ref={canvas} className="l-boat" aria-hidden />
        <div className="l-axis" role="img" aria-label={`You lock at ${hour(from)}. The horn sounds by itself at ${moment(hornAt, now)}. The crew has ${minutes(head)} to leave. You may sell at ${moment(freeAt, now)}.`} style={{ '--head': head } as CSSProperties}>
          <p>
            <span>{ship ? 'Locked' : 'Lock now'}, </span>
            {hour(from)}
          </p>
          <p>Auto-horn {moment(hornAt, now)}</p>
          <p>crew leaves, {head % 60 ? `${head} s` : `${head / 60} min`}</p>
          <p>you may sell {moment(freeAt, now)}</p>
        </div>
      </section>
      {!side && (
        <div className="band l-page">
          {lead}
          {details}
          {!ship && form}
          {!ship && sums}
          {!ship && !busy && !bought && after}
        </div>
      )}
    </Frame>
  )
}

function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div>
      <p className="l-label" aria-hidden>
        {name}
      </p>
      {children}
    </div>
  )
}

function Options({ label, options, value, onChange }: { label: string; options: readonly { s: number; name: string }[]; value: number; onChange: (s: number) => void }) {
  return (
    <div className="choice amounts" role="group" aria-label={label}>
      {options.map(({ s, name }) => (
        <button key={s} type="button" aria-pressed={s === value} onClick={() => onChange(s)}>
          {name}
        </button>
      ))}
    </div>
  )
}
