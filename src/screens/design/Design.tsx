import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { demoAddress } from '../../data/demo'
import { useHarbour } from '../../data/harbour'
import type { CardState } from '../../data/sandbox'
import { PLACES } from '../../data/voyage'
import { contrast, PAINT, type PaintName } from '../../engine/paints'
import { pennant } from '../../engine/pattern'
import { patternOf } from '../../engine/still'
import { easeInOut } from '../../stage/tween'
import { AlarmBand } from '../../ui/Alarm'
import { Dial } from '../../ui/Dial'
import { Header } from '../../ui/Header'
import { useStill } from '../../ui/hooks'
import { NoPaint, ScenePicture } from '../../ui/Pictures'
import { Plastic } from '../../ui/Plastic'
import { Wall } from '../../ui/Wall'
import { Wordmark } from '../../ui/Wordmark'
import './design.css'

/** The design system, explained with its own parts. Not in the menu: it is for whoever builds with it. */
export function Design() {
  const { fleet } = useHarbour()
  return (
    <main className="design">
      <AlarmBand watching={null} />
      <Header page="design" />
      <NoPaint />
      <Yard first={fleet[0].address} />
      <States address={fleet[2].address} />
      <Move address={fleet[1].address} />
      <Paints />
      <Letters />
      <Signs />
      <Parts />
      <Timing />
      <Rules />
    </main>
  )
}

// ---------------------------------------------------------------- the yard

/** Any text in, a ship out, and three dials that hold every state the product has. */
function Yard({ first }: { first: string }) {
  const [address, setAddress] = useState(first)
  const [lock, setLock] = useState(1)
  const [crew, setCrew] = useState(0.43)
  const [night, setNight] = useState(0)
  const still = useStill()
  const touched = useRef(false)

  // The first dial turns itself once, so that the whole idea is seen before it is read.
  useEffect(() => {
    if (still) return
    let raf = 0
    let start = 0
    setLock(0)
    const step = (now: number) => {
      start ||= now
      const k = Math.min(1, Math.max(0, (now - start - 700) / 1900))
      if (touched.current) return
      setLock(easeInOut(k))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [still])

  const name = address.trim() || 'nobody'
  const scheme = patternOf(name)
  const lit = Math.round(crew * PLACES)
  const turn = (value: number) => {
    touched.current = true
    setLock(value)
  }

  return (
    <section className="yard" aria-labelledby="dazzle">
      <ScenePicture
        address={name}
        lock={lock}
        fill={crew}
        night={night}
        label={lock < 0.35 ? 'Black and white stripes. No ship can be made out yet.' : `Ship painted from the text ${name}`}
      />
      <div className="desk">
        <div className="desk-text">
          <h1 id="dazzle" className="huge">
            Dazzle
          </h1>
          <p className="lead">Every ship is drawn from its address. Type anything: the same text always gives the same ship.</p>
        </div>
        <div className="desk-name">
          <label className="label" htmlFor="address">
            Address
          </label>
          <div className="desk-line">
            <input id="address" className="field" value={address} spellCheck={false} autoComplete="off" maxLength={64} onChange={(e) => setAddress(e.target.value)} />
            <button type="button" className="slab" onClick={() => setAddress(demoAddress(String(Math.random())))}>
              Another
            </button>
          </div>
          <p className="small" aria-live="polite">
            {scheme.school[0].toUpperCase() + scheme.school.slice(1)} scheme, {scheme.zones.length} zones, {scheme.bands.length === 1 ? 'one stroke' : 'two strokes'} across. {pennant(name)} on the bow.
          </p>
        </div>
        <div className="desk-dials">
          <Dial label="Lock" value={lock} onChange={turn} says={lock <= 0.02 ? 'open sea' : lock >= 0.98 ? 'locked' : 'locking'} />
          <Dial label="Crew" value={crew} onChange={setCrew} says={`${lit} of ${PLACES} windows`} />
          <Dial label="Horn" value={night} onChange={setNight} says={night <= 0.02 ? 'day' : night >= 0.98 ? 'night' : 'falling'} />
        </div>
      </div>
    </section>
  )
}

// -------------------------------------------------------------- three states

const STATES: { name: string; ground: string; card: CardState; lock: number; night: number; fill: number; text: string; label: string }[] = [
  {
    name: 'Open sea',
    ground: 'white',
    card: 'blank',
    lock: 0,
    night: 0,
    fill: 0,
    text: 'Nothing is locked. The stripes are black and white, they run, and no shape can be made out.',
    label: 'Running black and white stripes',
  },
  {
    name: 'Locked',
    ground: 'fog',
    card: 'live',
    lock: 1,
    night: 0,
    fill: 0.6,
    text: 'The stripes stop, colour runs in from the stern, and the ship reads at once.',
    label: 'The same stripes at rest: a painted ship',
  },
  {
    name: 'After the horn',
    ground: 'night',
    card: 'frozen',
    lock: 1,
    night: 1,
    fill: 0.3,
    text: 'Night. The paint is gone and only windows are left. They go out one by one, the captain’s last.',
    label: 'The same ship at night, a few windows lit',
  },
]

function States({ address }: { address: string }) {
  return (
    <section className="states" aria-label="Three states">
      {STATES.map((s) => (
        <div key={s.name} className="state" data-ground={s.ground}>
          <ScenePicture address={address} lock={s.lock} night={s.night} fill={s.fill} label={s.label} />
          <div className="state-text">
            <h2 className="title">{s.name}</h2>
            <p>{s.text}</p>
          </div>
          <Plastic address={address} state={s.card} back={false} />
          <Wordmark look={s.card === 'live' ? 'dress' : 'plain'} night={s.night > 0} gone={s.night > 0 ? 6 : 0} />
        </div>
      ))}
    </section>
  )
}

// ------------------------------------------------------------------ one move

function Move({ address }: { address: string }) {
  const [duty, setDuty] = useState(0.55)
  const at = { '--duty': duty } as CSSProperties
  return (
    <section className="move" aria-labelledby="move">
      <div className="move-head">
        <h2 id="move" className="title">
          Nothing fades
        </h2>
        <p className="lead">Things come and go by the thickness of a stripe. One number drives a button, a refusal and the night.</p>
        <Dial label="Stripe" value={duty} onChange={setDuty} says={`${Math.round(duty * 100)}% of the pitch`} />
      </div>
      <div className="samples">
        <figure>
          <div className="sample sample-slab" style={at}>
            Board
          </div>
          <figcaption>A button under the pointer</figcaption>
        </figure>
        <figure>
          <div className="sample sample-wall" style={at}>
            <Wall closing={false} />
          </div>
          <figcaption>The refusal leaving the screen</figcaption>
        </figure>
        <figure>
          <div className="sample">
            <ScenePicture address={address} lock={1} fill={0.5} night={duty} label="Night closing over a ship in slanted bands" />
          </div>
          <figcaption>Dusk</figcaption>
        </figure>
      </div>
    </section>
  )
}

// -------------------------------------------------------------------- paints

interface PaintRow {
  name: PaintName
  title: string
  on: PaintName
  /** How much of the screen it may take. The row is that tall. */
  share: number
  use: string
}

const DAY: PaintRow[] = [
  { name: 'fog', title: 'Fog', on: 'ink', share: 4.4, use: 'The main ground. Sea and sky are the same colour.' },
  { name: 'white', title: 'White', on: 'ink', share: 3, use: 'Every other stripe, and the flat plate under any number.' },
  { name: 'ink', title: 'Ink', on: 'white', share: 3, use: 'Text, waterlines, the rest of the stripes.' },
  { name: 'blue', title: 'Blue', on: 'white', share: 2.2, use: 'Rising candles, and hulls.' },
  { name: 'pink', title: 'Pink', on: 'ink', share: 2.2, use: 'Mountbatten pink, mixed by the navy to lose ships at dusk. Hulls only.' },
  { name: 'blush', title: 'Blush', on: 'ink', share: 1.6, use: 'The light half of the pink. Hulls, and a pale button under the pointer.' },
  { name: 'red', title: 'Red', on: 'white', share: 1.4, use: 'Something was refused. Never decoration.' },
]

const NIGHT: PaintRow[] = [
  { name: 'night', title: 'Night', on: 'white', share: 3, use: 'The page after the horn.' },
  { name: 'hullNight', title: 'Night hull', on: 'white', share: 1.6, use: 'A ship with its paint gone.' },
  { name: 'lamp', title: 'Lamp', on: 'ink', share: 1.4, use: 'A lit window: somebody is aboard. Nothing else is this colour.' },
  { name: 'yours', title: 'Yours', on: 'ink', share: 1.4, use: 'Your own windows, and the button that gets you off.' },
]

function Paints() {
  return (
    <section className="paint-list" aria-labelledby="paint">
      <h2 id="paint" className="visually-hidden">
        Paint
      </h2>
      <ul>
        {[...DAY, ...NIGHT].map((p) => (
          <li key={p.name} style={{ background: PAINT[p.name], color: PAINT[p.on], '--share': p.share } as CSSProperties}>
            <h3 className="title">{p.title}</h3>
            <p>{p.use}</p>
            <p className="hex">
              <b>{PAINT[p.name]}</b>
              <span className="small">
                {p.on === 'ink' ? 'ink' : 'white'} on it {contrast(PAINT[p.name], PAINT[p.on]).toFixed(1)} : 1
              </span>
            </p>
          </li>
        ))}
      </ul>
      <p className="paint-note">The taller the band, the more of it you should see on a screen.</p>
    </section>
  )
}

// ------------------------------------------------------------------- letters

const SCALE: { cls: string; sample: string; spec: string }[] = [
  { cls: 'huge', sample: '@genesis', spec: 'Anybody 900, width 150. One per screen.' },
  { cls: 'title', sample: 'Past voyages', spec: 'Anybody 900, width 150. 34 to 64 px.' },
  { cls: 'head', sample: 'The crew goes first', spec: 'Anybody 800, width 122. 19 to 24 px.' },
  { cls: 'label', sample: 'Board with $5', spec: 'Anybody 800, width 122. 16 px.' },
  { cls: 'lead', sample: 'If everyone left at once, it would cost them 1.6%.', spec: 'Golos Text 450. 17 to 20 px.' },
  { cls: '', sample: 'Капитан уходит последним. Anybody has no Cyrillic, Golos Text does.', spec: 'Golos Text 450. 16 px.' },
  { cls: 'small', sample: 'Demo data. Nothing here is traded.', spec: 'Golos Text 450. 14 px, and nothing smaller than 13.' },
]

function Letters() {
  const [left, setLeft] = useState(0.8)
  const seconds = Math.round(left * 120)
  return (
    <section className="letters" aria-labelledby="letters">
      <div className="time">
        <p className="clock" style={{ '--left': left } as CSSProperties} aria-hidden>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
        </p>
        <div className="time-text">
          <h2 id="letters" className="title">
            Width is time
          </h2>
          <p className="lead">The digits close up as the headstart runs out. Everywhere else, less room means narrower letters before it means smaller ones.</p>
          <Dial label="Time left" value={left} onChange={setLeft} says={`${seconds} s, width ${Math.round(50 + 100 * left)}`} />
        </div>
      </div>
      <dl className="scale">
        {SCALE.map((s) => (
          <div key={s.spec}>
            <dt className={s.cls}>{s.sample}</dt>
            <dd className="small">{s.spec}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

// --------------------------------------------------------------------- signs

const SIGNS: { sign: ReactNode; name: string; text: string }[] = [
  { sign: <i className="pane" />, name: 'Taken', text: 'One place in the lifeboats, and somebody has it.' },
  { sign: <i className="pane off" />, name: 'Free', text: 'Still room. There is no separate gauge.' },
  { sign: <i className="pane you" />, name: 'Yours', text: 'You can always find yourself.' },
  { sign: <i className="pane captain" />, name: 'Captain', text: 'On the bridge. It goes out last.' },
  { sign: <i className="candle" />, name: 'Up', text: 'A rising candle is solid.' },
  { sign: <i className="candle down" />, name: 'Down', text: 'A falling one is striped, so it reads without colour.' },
]

function Signs() {
  return (
    <section className="signs" aria-labelledby="signs">
      <h2 id="signs" className="title">
        Two signs, no icons
      </h2>
      <ul>
        {SIGNS.map((s) => (
          <li key={s.name}>
            {s.sign}
            <h3 className="head">{s.name}</h3>
            <p>{s.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

// --------------------------------------------------------------------- parts

function Parts() {
  const [amount, setAmount] = useState(5)
  return (
    <section className="band parts" aria-labelledby="parts">
      <h2 id="parts" className="title">
        Parts
      </h2>
      <div className="parts-row">
        <button type="button" className="slab">
          Board with $5
        </button>
        <button type="button" className="slab pale">
          Horn Replay
        </button>
        <button type="button" className="slab danger">
          Simulate Betrayal
        </button>
        <button type="button" className="slab yours">
          Leave ship
        </button>
        <button type="button" className="slab" disabled>
          Boarding closed
        </button>
      </div>
      <p>A button is one flat paint. Under the pointer the second paint widens until it has taken over. Stripes left standing mean it cannot be pressed.</p>
      <div className="parts-row">
        <div className="choice" role="group" aria-label="Amount, sample">
          {[1, 5, 25, 100].map((n) => (
            <button key={n} type="button" aria-pressed={n === amount} onClick={() => setAmount(n)}>
              ${n}
            </button>
          ))}
        </div>
        <label className="parts-field">
          <span className="visually-hidden">Other amount, sample</span>
          <input className="field" inputMode="decimal" placeholder="Other" />
        </label>
        <span className="price-tag">$0.00002341</span>
        <a className="link" href="#c/genesis">
          @genesis
        </a>
      </div>
      <p>In a choice the picked one is a slab and the rest are plain words. Text links are underlined, never coloured.</p>
    </section>
  )
}

// -------------------------------------------------------------------- timing

function Timing() {
  return (
    <section className="timing" aria-labelledby="timing">
      <h2 id="timing" className="title">
        Time
      </h2>
      <dl>
        <div>
          <dt>3.5 s</dt>
          <dd>First sight. The stripes run for one second, stand, and it was a ship all along.</dd>
        </div>
        <div>
          <dt>0.13 s</dt>
          <dd>The hull shuts on a captain who tries to leave first, after one second of pulling.</dd>
        </div>
        <div>
          <dt>1.7 s</dt>
          <dd>The horn makes no sound. It is seen: night runs out of the funnel in rings until they meet.</dd>
        </div>
        <div>
          <dt>120 s</dt>
          <dd>The usual headstart. In fog a ship must be heard at least once every two minutes.</dd>
        </div>
        <div>
          <dt>0.32 s</dt>
          <dd>Any button.</dd>
        </div>
        <div>
          <dt>Under 3</dt>
          <dd>Changes per second at any one point, even in a betrayal. With reduced motion nothing runs at all and states change at once.</dd>
        </div>
      </dl>
    </section>
  )
}

// --------------------------------------------------------------------- rules

const RULES = [
  'Words and numbers never sit on a ship’s paint. They get a flat plate.',
  'Stripes run only where nothing is locked.',
  'Red means refused. Amber means somebody is aboard. Neither is used for looks.',
  'Colour never speaks alone.',
  'Nothing fades, glows, blurs or casts a shadow.',
  'Corners are square. Only portholes are round.',
  'No anchors, no wheels, no gold rope. The ship is enough.',
]

function Rules() {
  return (
    <section className="rules" aria-label="Rules">
      <ul>
        {RULES.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </section>
  )
}
