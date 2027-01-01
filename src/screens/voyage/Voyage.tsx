import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { useHarbour } from '../../data/harbour'
import { MINUTE } from '../../data/market'
import { LENT, Recording, REEL } from '../../data/recording'
import { crewAtHorn, factsOf, landedOf, positionOf, type PastVoyage, type Voyage } from '../../data/voyage'
import { mayBoard, STAND_WORDS, verdictOf } from '../../data/verdict'
import { count, gain, minutes, moment, percent, usd } from '../../data/words'
import { Stage, type Look, type Reading, type Room } from '../../stage/stage'
import { footOf, HOURS } from '../../stage/wake'
import { Frame } from '../../ui/Frame'
import { useBeat, useDesk, useFonts, useSide, useStill } from '../../ui/hooks'
import { Wall } from '../../ui/Wall'
import { WideChart } from './Chart'
import { ChartTouch, Claims, Fleet, Frames, Passport, Plates, Words } from './Day'
import { Night } from './Night'
import { Ashore, Boarding, Command, Holding, HornExit, Manifest, Over, Replay, Riding, Stayed, Terms, Watching } from './Piers'
import { Receipt } from './Receipt'
import { Ships } from './Ships'
import './voyage.css'

/** The entry is for the first look. Coming back from another page, the ship is simply there. */
let entered = false

interface Scene {
  /** Whose scene this is. Another ship starts with a fresh one. */
  address: string
  /** The page is dark. */
  night: boolean
  /** Night or day is on its way across the picture. */
  turning: boolean
  /** The recording that is being shown in place of the ship. */
  reel: Recording | null
  /** The captain is pulling, and the word they run into. */
  refusal: 'none' | 'pulling' | 'shut' | 'closing' | 'told'
  /** One candle, ms. */
  frame: number
}

/** The chart on a desk, px: air below the words, the least it can do with, what lies under the candles, and the fleet. */
const CHART = { gap: 14, least: 100, below: footOf(true) + HOURS + 4, fleet: 130 }

const underWay = (v: Voyage) => v.hornAt !== null && !v.end
const sceneOf = (v: Voyage): Scene => ({ address: v.address, night: underWay(v), turning: false, reel: null, refusal: 'none', frame: v.frame })

interface Props {
  /** The ship in the link. Null shows the one to look at first. */
  address: string | null
  /** The link leads to the list below. */
  ships?: boolean
}

export function VoyagePage({ address, ships = false }: Props) {
  const harbour = useHarbour()
  const { world } = harbour
  // Without a link it is the ship to look at first, and it stays that one while you are here.
  const first = useMemo(() => harbour.flagship.address, [address, world, harbour])
  const live = world.ship(address ?? first)
  const past = live || !address ? undefined : world.past.find((p) => p.address === address)
  const home = useMemo(() => past && Recording.home(past), [past])
  const voyage = live ?? home
  return <Scenery voyage={voyage ?? world.ship(first)!} lost={!voyage} ships={ships} />
}

function Scenery({ voyage, lost, ships }: { voyage: Voyage; lost: boolean; ships: boolean }) {
  const harbour = useHarbour()
  const { me, now } = harbour
  const side = useSide()
  const desk = useDesk()
  const still = useStill()
  const fonts = useFonts()

  const hero = useRef<HTMLElement>(null)
  const shipCanvas = useRef<HTMLCanvasElement>(null)
  const wakeCanvas = useRef<HTMLCanvasElement>(null)
  const words = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const reelFrom = useRef(0)

  const [amount, setAmount] = useState<number | null>(5)
  const [room, setRoom] = useState<Room | null>(null)
  const [fleet, setFleet] = useState(false)
  const [reading, setReading] = useState<Reading | null>(null)
  const [scene, setScene] = useState(() => sceneOf(voyage))
  const [, setBeat] = useState(0)
  // Another ship: everything that was going on belongs to the one before.
  if (scene.address !== voyage.address) setScene(sceneOf(voyage))

  const { night, turning, reel, refusal, frame } = scene
  const change = useCallback((part: Partial<Scene>) => setScene((s) => ({ ...s, ...part })), [])
  const latest = useRef({ voyage, me, frame, reel })
  latest.current = { voyage, me, frame, reel }

  /** What the picture is of when nothing is being replayed. */
  const liveLook = useCallback((): Look => {
    const l = latest.current
    return { voyage: l.voyage, me: l.me, frame: l.frame, now: Date.now }
  }, [])
  const reelSeconds = useCallback(() => (performance.now() - reelFrom.current) / 1000, [])

  // ------------------------------------------------------------------ stage
  // It has to be there before it is told how large it is and what to show.
  useLayoutEffect(() => {
    if (!hero.current || !shipCanvas.current || !wakeCanvas.current) return
    const s = new Stage(
      shipCanvas.current,
      wakeCanvas.current,
      hero.current,
      {
        slam: () => change({ refusal: 'shut' }),
        dark: (on) => {
          const { reel } = latest.current
          reelFrom.current = performance.now() - REEL.night * 1000
          // The page has to change in the very frame in which the picture does.
          const turn = () => change(on ? { night: true, turning: false } : { night: false, turning: true, reel: null })
          if (still || !s.canDraw) turn()
          else flushSync(turn)
          if (!on || !reel) return
          reel.play(REEL.night)
          s.recast({ voyage: reel.voyage, me: LENT, frame: MINUTE, now: () => reel.at(reelSeconds()) })
        },
      },
      still,
    )
    stage.current = s
    if (import.meta.env.DEV) (window as unknown as { stage: Stage }).stage = s
    s.start()
    return () => {
      s.dispose()
      stage.current = null
    }
  }, [still, change, reelSeconds])

  useEffect(() => stage.current?.letter(), [fonts, still])

  // ------------------------------------------------------------------ layout
  const arrange = useCallback(() => {
    const el = hero.current
    if (!el) return
    const said = words.current ? words.current.offsetTop + words.current.offsetHeight : 0
    // By day the picture is never so low that the chart would have to begin among the words.
    if (desk && said) el.style.setProperty('--need', `${said + CHART.gap + CHART.least + CHART.below}px`)
    const { clientWidth: width, clientHeight: height } = el
    if (!width || !height) return
    const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
    let box: Room['box']
    let fleet = false
    if (desk) {
      // The fleet sails along the lower edge when there is room for it. The list below shows it anyway.
      const room = height - said - CHART.gap - CHART.below
      fleet = room - CHART.fleet >= CHART.least + 16
      const bottom = height - CHART.below - (fleet ? CHART.fleet : 0)
      box = { x0: 0, x1: Math.round(width * 0.53), top: Math.max(bottom - clamp(height * 0.24, CHART.least, 230), said + CHART.gap), bottom, step: 7 }
    } else if (side) {
      const bottom = height - 50
      box = { x0: 0, x1: Math.round(width * 0.42), top: bottom - clamp(height * 0.19, 54, 90), bottom, step: 3.5 }
    } else {
      const bottom = height - 78
      box = { x0: 0, x1: Math.round(width * 0.313), top: bottom - clamp(height * 0.152, 64, 120), bottom, step: 2.5 }
    }
    const next: Room = { width, height, box, phone: !side, crew: desk, over: side ? 26 : 0, sky: side ? 22 : said || 196 }
    el.style.setProperty('--w', `${width}px`)
    el.style.setProperty('--h', `${height}px`)
    stage.current?.layout(next)
    setRoom((r) => (r && JSON.stringify(r) === JSON.stringify(next) ? r : next))
    setFleet(fleet)
  }, [desk, side])

  useLayoutEffect(() => {
    arrange()
    const watch = new ResizeObserver(arrange)
    if (hero.current) watch.observe(hero.current)
    if (words.current) watch.observe(words.current)
    return () => watch.disconnect()
  }, [arrange, night, still])

  // ------------------------------------------------------------- what is shown
  useLayoutEffect(() => {
    const s = stage.current
    if (!s) return
    s.show(liveLook(), underWay(latest.current.voyage), !entered)
    entered = true
    setReading(null)
  }, [voyage.address, still, liveLook])
  // The same ship with another candle or another visitor.
  useLayoutEffect(() => {
    const s = stage.current
    if (s && !latest.current.reel) s.show(liveLook(), latest.current.voyage.hornAt !== null)
  }, [frame, me, liveLook])

  const toTop = useCallback(() => window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }), [still])

  const horned = underWay(voyage)
  useEffect(() => {
    const s = stage.current
    if (!horned || !s) return
    // It is night already when the page was opened after the horn, or while a recording runs.
    if (scene.night && !scene.reel) return
    if (scene.night) {
      change({ reel: null })
      s.recast(liveLook())
      return
    }
    change({ turning: true, refusal: 'none', reel: null })
    void s.nightfall()
    // Only the horn itself starts the night.
  }, [horned, voyage.address])

  useBeat(
    useCallback(() => {
      latest.current.reel?.play(reelSeconds())
      setBeat((n) => n + 1)
    }, [reelSeconds]),
    100,
    night && reel !== null,
  )

  // ------------------------------------------------------------------ actions
  const betray = () => {
    toTop()
    change({ refusal: 'pulling' })
    void stage.current?.refuse()
  }

  const replay = () => {
    // The story of this ship's captain if they have one, else the one we know best.
    const tale = pickTale(harbour.world.past, voyage)
    if (!tale) return
    toTop()
    change({ turning: true, refusal: 'none', reel: new Recording(tale) })
    void stage.current?.nightfall()
  }

  const daylight = useCallback(async () => {
    if (!stage.current) return
    await stage.current.dawn(liveLook())
    change({ turning: false })
  }, [change, liveLook])

  useEffect(() => {
    if (refusal !== 'shut' && refusal !== 'closing') return
    const timer = window.setTimeout(() => change({ refusal: refusal === 'shut' ? 'closing' : 'told' }), refusal === 'shut' ? 1700 : 520)
    return () => clearTimeout(timer)
  }, [refusal, change])

  const facts = factsOf(voyage, now)
  const position = positionOf(voyage, me)
  const landed = landedOf(voyage, me)
  const mine = me !== null && voyage.captain === me
  const replaying = night && reel !== null
  const canDaylight = night && (reel !== null || voyage.end !== null)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (refusal === 'told') change({ refusal: 'none' })
      else if (canDaylight) void daylight()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  const toShips = useCallback(() => document.getElementById('ships')?.scrollIntoView({ behavior: still ? 'auto' : 'smooth' }), [still])
  // The link leads to the list. The picture above it is still finding its height, so look twice.
  useEffect(() => {
    if (!ships) return
    const go = () => document.getElementById('ships')?.scrollIntoView()
    go()
    const again = window.setTimeout(go, 120)
    return () => clearTimeout(again)
  }, [ships, fonts])

  const point = (e: PointerEvent) => {
    const box = hero.current?.getBoundingClientRect()
    if (!box || e.pointerType === 'touch') return
    stage.current?.setPointer(((e.clientX - box.left) / box.width) * 2 - 1, ((e.clientY - box.top) / box.height) * 2 - 1)
  }

  // --------------------------------------------------------------------- pier
  const exit = position && facts.phase === 'evacuation'
  const sinking = replaying ? !reel.voyage.end && !landedOf(reel.voyage, LENT) : !!exit && !mine
  const tone = sinking ? 'yours' : night || horned ? 'night' : 'day'
  const busy = refusal !== 'none' && refusal !== 'told' ? true : turning
  const fromHere = { voyage, facts }

  const pier = () => {
    if (replaying)
      return (
        <Replay
          reel={reel}
          landed={landedOf(reel.voyage, LENT)}
          onLeave={() => {
            reel.leave(reelSeconds())
            setBeat((n) => n + 1)
          }}
          onDaylight={daylight}
        />
      )
    if (mine) return <Command {...fromHere} roomy={desk} onDaylight={canDaylight ? daylight : undefined} />
    if (position) {
      if (facts.phase === 'active') return <Riding {...fromHere} position={position} amount={amount} onAmount={setAmount} roomy={desk} onHorn={() => harbour.does({ do: 'horn', ship: voyage.address })} />
      if (facts.phase === 'evacuation') return <HornExit symbol={voyage.symbol} paid={position.usd} worth={position.worth} onLeave={() => harbour.does({ do: 'leave', ship: voyage.address })} />
      return <Stayed {...fromHere} position={position} onDaylight={canDaylight ? daylight : undefined} />
    }
    if (landed && voyage.hornAt !== null && landed.at >= voyage.hornAt) return <Ashore {...fromHere} landed={landed} onDaylight={canDaylight ? daylight : undefined} />
    if (facts.phase === 'ended') return <Over {...fromHere} onDaylight={canDaylight ? daylight : undefined} />
    if (facts.phase !== 'active') return <Watching {...fromHere} />
    const fresh = landed && now - landed.at < 90_000
    return (
      <Boarding
        {...fromHere}
        amount={amount}
        onAmount={setAmount}
        roomy={desk}
        note={
          fresh && (
            <p className="landed-note" role="status">
              <b>You are off.</b> {usd(landed.usd)} is in your wallet, {gain(landed.gain)}.
            </p>
          )
        }
      />
    )
  }

  // What the pier is about. When this changes under somebody's hands, the focus follows it.
  const act = replaying ? `reel${sinking}` : `${facts.phase}${mine}${position !== null}${landed !== null}${facts.phase === 'active' && mayBoard(facts.gate)}`

  const claims = { voyage, facts, mine, onBetray: betray, onReplay: replay, busy }
  const shown = replaying ? reel.voyage : voyage

  return (
    <Frame
      page="voyage"
      className="voyage"
      night={night}
      spreading={turning}
      watching={replaying ? null : voyage.address}
      tone={tone}
      bare={sinking}
      plate={replaying ? 'Recorded' : 'Demo data'}
      away={hero}
      scene={act}
      corner={
        // The answer of the program lies where this would be.
        refusal !== 'closing' &&
        refusal !== 'told' && (
          <button type="button" onClick={toShips}>
            {count(harbour.atSea.length, 'ship')} at sea
          </button>
        )
      }
      pier={
        <>
          {!replaying && (
            <button type="button" className="pier-ship" onClick={toTop}>
              <b>{voyage.symbol}</b>
              <span>{position ? `${gain(position.gain)} on your ${usd(position.usd)}` : mine ? `with ${usd(facts.stakeUsd)} of yours` : !mayBoard(facts.gate) ? verdictOf(facts).title : desk ? `Horn at ${moment(voyage.autoHornAt, now)} at the latest` : `${percent(facts.gain)}, ${STAND_WORDS[facts.stand]}`}</span>
            </button>
          )}
          {lost && !sinking && (
            <p className="landed-note lost" role="status">
              <b>We can’t find that ship.</b> A ship launched in the demo is known only to the browser that launched it. This one is at sea.
            </p>
          )}
          {pier()}
          {desk && !sinking && tone === 'day' && <Manifest {...fromHere} me={me} />}
        </>
      }
    >
      <section ref={hero} className="hero" data-night={night || undefined} data-turning={turning || undefined} data-refusal={refusal === 'none' ? undefined : refusal} onPointerMove={point} onPointerLeave={() => stage.current?.setPointer(null)}>
        <canvas ref={wakeCanvas} className="wake" aria-hidden />
        <canvas ref={shipCanvas} className="boat" aria-hidden />
        {night ? (
          <Night
            voyage={shown}
            facts={replaying ? factsOf(shown, reel.at(reelSeconds())) : facts}
            position={positionOf(shown, replaying ? LENT : me)}
            landed={landedOf(shown, replaying ? LENT : me)}
            mine={!replaying && mine}
            me={replaying ? LENT : me}
            now={replaying ? () => reel.at(reelSeconds()) : Date.now}
            crew={crewAtHorn(shown)}
          />
        ) : (
          <>
            <Words ref={words} {...claims} desk={desk} frames={<Frames value={frame} onChange={(ms) => change({ frame: ms })} reading={reading} />} reading={reading} />
            {!desk && !facts.phase.startsWith('e') && <Proofs {...claims} />}
            {room && (
              <div className="chart-place" style={{ top: room.box.top - 10, width: room.box.x1, height: room.box.bottom - room.box.top + 10 + footOf(room.crew) }}>
                <ChartTouch stage={stage} voyage={voyage} onRead={setReading} />
              </div>
            )}
            <Plates facts={facts} side={side} />
            {desk && fleet && <Fleet current={voyage.address} />}
          </>
        )}
        {(refusal === 'shut' || refusal === 'closing') && <Wall closing={refusal === 'closing'} />}
        {(refusal === 'closing' || refusal === 'told') && !night && <Receipt voyage={voyage} facts={facts} mine={mine} onClose={() => change({ refusal: 'none' })} onAgain={betray} />}
        <p className="visually-hidden" role="status">
          {horned && hornCalls(voyage, facts.left)}
        </p>
      </section>
      <div className="below">
        {!desk && (
          <section className="band promises" aria-label={`${voyage.symbol}: price and promises`}>
            {!side && <WideChart voyage={voyage} frame={frame} onFrame={(ms) => change({ frame: ms })} />}
            <div>
              <Passport voyage={voyage} />
              <p className="aboard">
                <b>{facts.wallets ? count(facts.wallets, 'wallet') : 'Nobody'} aboard</b>
                {facts.wallets > 0 && ` with ${usd(facts.crewUsd)}`}
              </p>
            </div>
            {position ? (
              <div>
                <h2 className="label">Your seat</h2>
                <Holding {...fromHere} position={position} />
              </div>
            ) : (
              !mine &&
              mayBoard(facts.gate) && (
                <div>
                  <h2 className="label">If you board with {usd(amount ?? 5)}</h2>
                  <Terms {...fromHere} amount={amount ?? 5} />
                </div>
              )
            )}
            <Claims {...claims} quiet />
          </section>
        )}
        <Ships current={voyage} />
      </div>
    </Frame>
  )
}

/** The countdown for somebody who can't see it: called out at the horn, a few times on the way, and at the end. */
function hornCalls({ symbol, headstart }: Voyage, left: number): string {
  if (left <= 0) return `Time is up. The ${symbol} captain can sell now.`
  const mark = [10, 30, 60].find((s) => left <= s * 1000 && s * 2 <= headstart)
  return mark ? `${minutes(mark)} left to leave the ${symbol} ship.` : `The ${symbol} horn has sounded. The crew has ${minutes(headstart)} to leave.`
}

/** On a phone the two proofs stand next to the ship, and the promises they prove are right below. */
function Proofs({ onBetray, onReplay, busy }: { onBetray: () => void; onReplay: () => void; busy: boolean }) {
  return (
    <div className="proofs">
      <button type="button" className="slab danger" onClick={onBetray} disabled={busy}>
        Simulate Betrayal
      </button>
      <button type="button" className="slab pale" onClick={onReplay} disabled={busy}>
        Horn Replay
      </button>
    </div>
  )
}

/** Which finished voyage to replay next to this ship: this one, its captain's last, or the latest of all. */
function pickTale(past: readonly PastVoyage[], voyage: Voyage): PastVoyage | undefined {
  const full = past.filter((p) => p.wallets > 2)
  return full.find((p) => p.address === voyage.address) ?? full.find((p) => p.captain === voyage.captain && p.symbol === voyage.symbol) ?? full.find((p) => p.captain === voyage.captain) ?? full[0]
}
