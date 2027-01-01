import { useCallback, useRef, useSyncExternalStore } from 'react'
import type { Side } from '../engine/pattern'
import { canPaint, paintField, paintScene, paintShip } from '../engine/still'
import { pixelRatio, useFonts, useFrames, usePaint, useSize, useStill } from './hooks'

const never = () => () => {}
/** The server has no canvas to try. It says nothing, and the browser adds the words if they are needed. */
const onServer = () => true

/**
 * Says so when the browser cannot draw ships, and is not there when it can. `sails` is for a page with a moving ship, which
 * also needs a graphics card: false when there is none.
 */
export function NoPaint({ sails = true }: { sails?: boolean }) {
  const paints = useSyncExternalStore(never, canPaint, onServer)
  if (paints && sails) return null
  return (
    <p className="no-paint" role="status">
      {paints
        ? 'The moving ship needs a graphics card, and this browser is not using one. Everything else works.'
        : 'This browser cannot draw the ships (WebGL 2 is off). Everything else works.'}
    </p>
  )
}

interface ShipProps {
  address: string
  side?: Side
  /** Share of windows lit. Leave out for sizes where windows would be dust. */
  fill?: number
  turn?: number
  mirror?: number
  night?: number
  mark?: boolean
  pad?: number
  lock?: number
  phase?: number
  /** Without its paint, as it lies in the harbour. */
  bare?: boolean
  className?: string
  /** Say what it shows, or leave out when the text next to it already does. */
  label?: string
}

/** One ship, painted once it is seen and repainted when something about it changes. */
export function ShipPicture({ className, label, ...shot }: ShipProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useSize(ref)
  const fonts = useFonts()
  const { address, side, fill, turn, mirror, night, mark, pad, lock, phase, bare } = shot
  const paint = useCallback(() => {
    if (!ref.current || !width || !height) return
    // Fonts are listed below because the mark on the bow is lettered with them.
    paintShip(ref.current, { address, side, fill, turn, mirror, night, mark, pad, lock, phase, bare, width, height, dpr: pixelRatio(2.5) })
  }, [address, side, fill, turn, mirror, night, mark, pad, lock, phase, bare, width, height, fonts])
  usePaint(ref, paint)
  return <canvas ref={ref} className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} />
}

interface StripProps {
  address: string
  /** Stripe pairs per second at any one point. Kept far under the flicker limit. */
  speed?: number
  units?: number
  className?: string
}

/** How far the stripes have run, turns of the pattern. Whatever repaints them in between, they never jump. */
function useRun(speed: number): (seconds?: number) => number {
  const run = useRef({ phase: 0.3, at: 0 })
  return useCallback(
    (seconds) => {
      const r = run.current
      if (seconds !== undefined) {
        r.phase = (r.phase + speed * Math.min(0.05, seconds - r.at)) % 1
        r.at = seconds
      }
      return r.phase
    },
    [speed],
  )
}

/** Open sea: a wallet that locked nothing. The stripes run and the ship stays hidden. */
export function OpenSeaStrip({ address, speed = 0.1, units = 760, className }: StripProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useSize(ref)
  const still = useStill()
  const run = useRun(speed)
  const paint = useCallback(
    (seconds?: number) => {
      const phase = run(seconds)
      if (!ref.current || !width || !height) return
      paintField(ref.current, { address, width, height, dpr: pixelRatio(2), units, from: 120, base: 0, free: 1, phase })
    },
    [address, width, height, units, run],
  )
  usePaint(ref, paint)
  useFrames(ref, paint, !still)
  return <canvas ref={ref} className={className} aria-hidden />
}

interface SceneProps {
  address: string
  /** 0 open sea .. 1 locked */
  lock: number
  fill: number
  /** 0 day .. 1 night */
  night?: number
  className?: string
  label: string
}

/** Sea, ship and hour in one picture. The stripes run until the lock begins to close. */
export function ScenePicture({ address, lock, fill, night = 0, className, label }: SceneProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { width, height } = useSize(ref)
  const fonts = useFonts()
  const still = useStill()
  const run = useRun(0.12)
  const paint = useCallback(
    (seconds?: number) => {
      const phase = run(seconds)
      if (!ref.current || !width || !height) return
      paintScene(ref.current, { address, width, height, dpr: pixelRatio(2), lock, fill, night, phase })
    },
    // Fonts are listed because the mark on the bow is lettered with them.
    [address, lock, fill, night, width, height, fonts, run],
  )
  usePaint(ref, paint)
  useFrames(ref, paint, !still && lock === 0)
  return <canvas ref={ref} className={className} role="img" aria-label={label} />
}
