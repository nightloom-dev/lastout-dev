import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { paintScene } from '../../engine/still'
import { PULL, RUN } from '../../stage/pace'
import { easeIn, easeInOut, easeOut, linear, slam, Tweener } from '../../stage/tween'
import { Headline } from '../../ui/Headline'
import { pixelRatio, useFonts, useStill } from '../../ui/hooks'
import { Wall } from '../../ui/Wall'
import { describe, dialAt, LENGTH, LOOSE, PARTS, toldAt, TUGS, type Told } from './story'

/** Where the dial rests when it does not turn itself: a crew is aboard and nothing has happened yet. */
const AT_SEA = 0.5
/** ms: the lock shuts, night falls, windows follow a jump of the dial. */
const TAKES = { lock: 1900, unlock: 900, night: 1300, windows: 600 } as const

/** It tells itself once. Whoever comes back finds the ship at sea. */
let told = false

export type Refusal = 'none' | 'pulling' | 'shut' | 'closing' | 'told'
/** Night comes over the words as well, so they have to know how far it is. */
type Shade = 'day' | 'turning' | 'night'

interface Values {
  lock: number
  night: number
  fill: number
  /** How far the captain has pulled the ship out of its lock. */
  pull: number
}

/** What the picture is doing. Lives outside React's render cycle. */
class Picture {
  readonly values: Values = { lock: 0, night: 0, fill: 0, pull: 0 }
  readonly tween = new Tweener(this.values)
  private told: Told | null = null
  private phase = 0.3
  private last = 0
  private dirty = true

  /** What is true now. Small steps are followed at once, and a jump takes its time. */
  show(next: Told, still: boolean) {
    const { tween, told: was } = this
    this.told = next
    this.dirty = true
    if (!was || still) return tween.set({ lock: next.locked ? 1 : 0, night: next.dark ? 1 : 0, fill: next.fill, pull: 0 })
    this.wake()
    if (next.locked !== was.locked) void tween.to({ lock: next.locked ? 1 : 0 }, next.locked ? TAKES.lock : TAKES.unlock, easeInOut)
    if (next.dark !== was.dark) void tween.to({ night: next.dark ? 1 : 0 }, TAKES.night, linear)
    if (Math.abs(next.fill - was.fill) > 0.03) void tween.to({ fill: next.fill }, TAKES.windows, easeInOut)
    else if (next.fill !== was.fill) tween.set({ fill: next.fill })
  }

  /** The captain pulls, slips back, pulls harder, and the hull shuts on them. */
  async pullOut() {
    const { tween } = this
    this.wake()
    const ways = [easeOut, easeInOut, easeIn]
    for (const [i, [pull, share]] of TUGS.entries()) await tween.to({ pull }, PULL * share, ways[i])
    void tween.to({ pull: 0 }, 130, slam)
  }

  spoil() {
    this.dirty = true
  }

  /** The loop rests while the picture is out of sight. Nothing that starts now has started back then. */
  private wake() {
    this.tween.tick(performance.now())
  }

  /** True when something was painted. */
  paint(canvas: HTMLCanvasElement, address: string, top: number, seconds: number, still: boolean): boolean {
    const { values: v, tween, told: t } = this
    if (!t) return false
    const dt = this.last ? Math.min(0.05, seconds - this.last) : 0
    this.last = seconds
    const busy = tween.busy
    tween.tick(seconds * 1000)
    const runs = v.lock === 0 && !still
    if (runs) this.phase = (this.phase + RUN.open * dt) % 1
    if (!busy && !runs && !this.dirty) return false
    this.dirty = false
    const pull = Math.max(0, v.pull)
    paintScene(canvas, {
      address,
      width: canvas.clientWidth,
      height: canvas.clientHeight,
      dpr: pixelRatio(2),
      top,
      lock: v.lock * (1 - LOOSE * pull),
      phase: pull > 0 ? pull : this.phase,
      fill: v.fill,
      night: v.night,
      tear: 9 * pull,
      you: t.you,
      forsaken: t.forsaken,
    })
    return true
  }

  get shade(): Shade {
    const { night } = this.values
    return night <= 0 ? 'day' : night < 1 ? 'turning' : 'night'
  }
}

export interface Story {
  dial: number
  now: Told
  shade: Shade
  playing: boolean
  refusal: Refusal
  picture: Picture
  still: boolean
  /** Somebody took the handle, or picked a part. */
  turnTo: (dial: number) => void
  play: () => void
  stop: () => void
  /** So much time has passed while the picture was on screen. */
  pass: (seconds: number) => void
  cast: (shade: Shade) => void
  betray: () => void
  forget: () => void
}

/** The one dial of the page, and whoever turns it. */
export function useStory(stakeUsd: number): Story {
  const still = useStill()
  const [dial, setDial] = useState(() => (still || told ? AT_SEA : 0))
  const [playing, setPlaying] = useState(() => !still && !told)
  const [shade, cast] = useState<Shade>('day')
  const [refusal, setRefusal] = useState<Refusal>('none')
  const [picture] = useState(() => new Picture())
  const clock = useRef(0)
  /** React hears of a stop one frame later than the loop, and the loop must not turn the dial back by then. */
  const turning = useRef(playing)
  const now = useMemo(() => toldAt(dial, stakeUsd), [dial, stakeUsd])

  useLayoutEffect(() => picture.show(now, still), [picture, now, still])
  useEffect(() => {
    told = true
  }, [])

  const stop = useCallback(() => {
    turning.current = false
    setPlaying(false)
  }, [])
  const turnTo = useCallback((to: number) => {
    stop()
    setRefusal('none')
    setDial(to)
  }, [stop])
  const play = useCallback(() => {
    clock.current = 0
    turning.current = true
    setRefusal('none')
    setDial(0)
    setPlaying(true)
  }, [])
  const pass = useCallback((seconds: number) => {
    if (!turning.current) return
    clock.current += seconds
    setDial(Math.round(dialAt(clock.current) * 500) / 500)
    if (clock.current >= LENGTH) stop()
  }, [stop])

  const betray = useCallback(() => {
    stop()
    setDial(AT_SEA)
    // Wherever the dial was: the crew is aboard, it is day, and the captain wants out.
    picture.show(toldAt(AT_SEA, stakeUsd), true)
    if (still) return setRefusal('shut')
    setRefusal('pulling')
    void picture.pullOut().then(() => setRefusal((r) => (r === 'pulling' ? 'shut' : r)))
  }, [picture, stakeUsd, still, stop])

  useEffect(() => {
    if (refusal !== 'shut' && refusal !== 'closing') return
    const timer = window.setTimeout(() => setRefusal(refusal === 'shut' ? 'closing' : 'told'), refusal === 'shut' ? 1700 : 520)
    return () => clearTimeout(timer)
  }, [refusal])

  return { dial, now, shade, playing, refusal, picture, still, turnTo, play, stop, pass, cast, betray, forget: () => setRefusal('none') }
}

interface Props {
  story: Story
  /** Whose paint the ship wears. */
  address: string
}

/** One voyage from nobody being bound to the last window going out, and the dial that turns it. */
export function Tale({ story, address }: Props) {
  const { dial, now, shade, playing, refusal, picture, still, turnTo, play, stop, pass, cast } = story
  const view = useRef<HTMLDivElement>(null)
  const words = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const fonts = useFonts()
  const top = useRef(0)
  const id = useId()

  // One loop for everything: the story goes on, the picture follows, and the words learn that it is night.
  const latest = useRef({ playing, pass, cast, shade })
  latest.current = { playing, pass, cast, shade }
  useEffect(() => {
    const el = canvas.current
    const box = view.current
    if (!el || !box) return
    const read = () => {
      top.current = words.current ? words.current.offsetTop + words.current.offsetHeight : 0
      picture.spoil()
    }
    read()
    const sizes = new ResizeObserver(read)
    sizes.observe(box)
    if (words.current) sizes.observe(words.current)

    let raf = 0
    let last = 0
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop)
      const l = latest.current
      if (last && l.playing) l.pass(Math.min(0.05, (ms - last) / 1000))
      last = ms
      picture.paint(el, address, top.current, ms / 1000, still)
      // The words have to change in the very frame in which the picture does.
      if (picture.shade !== l.shade) flushSync(() => l.cast(picture.shade))
    }
    const eye = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf)
      last = 0
      if (entry.isIntersecting) raf = requestAnimationFrame(loop)
    })
    eye.observe(box)
    return () => {
      sizes.disconnect()
      eye.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [picture, address, still])
  useEffect(() => picture.spoil(), [picture, fonts, address])

  const { part } = now
  return (
    <div className="how-tale">
      <div ref={view} className="how-view" data-shade={shade}>
        <canvas ref={canvas} role="img" aria-label={describe(now)} />
        <div ref={words} className="how-words">
          <Headline key={part.moment} as="p" label={part.title} splits={part.splits} left={part.moment === 'crew' ? now.left : 1} className="how-title" />
          <p className="lead how-line">{part.text}</p>
        </div>
        {(refusal === 'shut' || refusal === 'closing') && <Wall closing={refusal === 'closing'} />}
      </div>
      <div className="how-dial">
        <div className="dial" style={{ '--at': dial } as CSSProperties}>
          <p className="how-name">
            <label htmlFor={id} className="label">
              One voyage
            </label>
            <button type="button" className="link" onClick={playing ? stop : play}>
              {playing ? 'Stop' : dial === 0 ? 'Play' : 'Play again'}
            </button>
          </p>
          <output htmlFor={id} className="small">
            {now.says}
          </output>
          <input id={id} type="range" min={0} max={1} step={0.005} value={dial} aria-valuetext={`${part.title}, ${now.says}`} onChange={(e) => turnTo(Number(e.target.value))} />
        </div>
        <ol className="how-stops">
          {PARTS.map((p) => (
            <li key={p.moment} style={{ '--at': p.at } as CSSProperties}>
              <button type="button" className="how-stop" aria-current={p === part ? 'step' : undefined} onClick={() => turnTo(p.at)}>
                {p.name}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
