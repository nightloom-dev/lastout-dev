/**
 * One painted ship and the time it lives in: the renderer, a clock, tweens and a
 * camera that leans with the hand. The stage of a voyage and the slipway on the
 * launch page are both built on it.
 *
 * It runs outside React and draws on a transparent canvas, so the page can put
 * words, a chart or a clock behind the ship.
 */
import { see, type Lens } from '../engine/lens'
import { patternFrom, pennant } from '../engine/pattern'
import type { Vec3 } from '../engine/solid'
import { FilmRenderer, type Livery, type Shot } from '../engine/solid-renderer'
import { Aboard } from './aboard'
import { PAINTED } from './pace'
import { Tweener } from './tween'

export interface HullValues {
  free: number
  phase: number
  sweep: number
  /** The captain pulls: 0 at rest, 1 as far as it goes. */
  shove: number
  heave: number
  /** The ship is this far to the right of its place, css px. */
  shift: number
  night: number
  /** The camera: 0 where it stands by day, 1 where it stands at night. */
  glide: number
}

/** The top of the bow. Wherever the camera leans, it stays where the layout put it. */
const STEM: Vec3 = [1000, 250, 0]

/** Everyone looks at the ship from here: low, off its starboard bow. */
export const EYE: Vec3 = [1300, 20, 420]
export const HEADING = -0.72

export abstract class Hull {
  protected renderer: FilmRenderer | null = null
  protected livery: Livery | null = null
  protected address = ''
  protected readonly aboard = new Aboard()
  protected v: HullValues = { free: 0, phase: 0, sweep: PAINTED, shove: 0, heave: 0, shift: 0, night: 0, glide: 0 }
  protected tween = new Tweener(this.v)
  protected speed = 0
  /** Every move starts a new take. Whatever belongs to an older one stops. */
  protected take = 0
  protected time = 0
  protected quiet = 0
  private waits: { at: number; go: () => void }[] = []
  private raf = 0
  private last = 0
  private pace = 16
  private quality = 1
  private pointer: { x: number; y: number; at: number } | null = null
  private lean: [number, number] = [0, 0]
  private seen = true
  private eye: IntersectionObserver | null = null
  /** Keep drawing but let no time pass. For screenshots. */
  paused = false
  private blind = false

  constructor(
    protected readonly canvas: HTMLCanvasElement,
    /** Reduced motion: cuts instead of moves. */
    protected readonly still: boolean,
  ) {
    try {
      this.renderer = new FilmRenderer(canvas)
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault())
      canvas.addEventListener('webglcontextrestored', () => {
        this.renderer?.setup()
        this.quiet = 0
      })
    } catch {
      this.renderer = null
    }
  }

  get canDraw(): boolean {
    return this.renderer !== null
  }

  /** Things move only when there is something to see and nobody asked for less. */
  protected get moves(): boolean {
    return !this.still && this.renderer !== null
  }

  /** What happens in this much time. Return true when something on the picture changed. */
  protected abstract update(dt: number): boolean
  protected abstract draw(): void

  start() {
    this.last = performance.now()
    this.eye = new IntersectionObserver(([entry]) => {
      this.seen = entry!.isIntersecting
      this.quiet = 0
    })
    this.eye.observe(this.canvas)
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame)
      const gap = now - this.last
      this.last = now
      if (this.paused) return
      this.keepPace(gap)
      this.step(Math.min(0.25, gap / 1000))
    }
    this.raf = requestAnimationFrame(frame)
  }

  private step(dt: number) {
    this.time += dt
    const ms = this.time * 1000
    if (this.waits.length) {
      const due = this.waits.filter((w) => w.at <= ms)
      this.waits = this.waits.filter((w) => w.at > ms)
      for (const w of due) w.go()
    }
    const busy = this.tween.busy || this.speed > 0 || this.aboard.busy || (this.pointer && this.time - this.pointer.at < 1.5)
    this.tween.tick(ms)
    this.v.phase += this.speed * dt
    const pull = 1 - Math.exp(-dt * 3.2)
    const [px, py] = this.hand()
    this.lean[0] += (px - this.lean[0]) * pull
    this.lean[1] += (py - this.lean[1]) * pull
    const changed = this.update(dt)
    this.quiet = busy || changed ? 0 : this.quiet + 1
    if (this.blind || !this.seen) return
    // Nothing but swell on the water: every other frame will do. Without motion, none.
    if (this.quiet > 40 && (this.still || this.quiet % 2)) return
    this.draw()
  }

  /** Move time by hand, in even steps. For exact screenshots: set paused first. */
  async advance(seconds: number) {
    this.blind = true
    for (let left = seconds; left > 1e-6; left -= 1 / 60) {
      this.step(1 / 60)
      // Let stage directions that were waiting for this moment run.
      await Promise.resolve()
    }
    this.blind = false
    this.quiet = 0
    this.draw()
  }

  dispose() {
    this.take++
    cancelAnimationFrame(this.raf)
    this.eye?.disconnect()
    this.renderer?.dispose()
  }

  /** Letter the bow again, once the web font is there. */
  letter() {
    if (this.address) this.renderer?.setName(pennant(this.address))
    this.quiet = 0
  }

  setPointer(x: number | null, y = 0) {
    this.pointer = x === null ? null : { x, y, at: this.time }
  }

  protected wait(ms: number): Promise<void> {
    if (!this.moves) return Promise.resolve()
    return new Promise((go) => this.waits.push({ at: this.time * 1000 + ms, go }))
  }

  /** Another address is another ship: its paint, its name on the bow, its people. */
  protected become(address: string) {
    if (address === this.address) return
    this.address = address
    this.livery = { starboard: patternFrom(address, 'starboard'), port: patternFrom(address, 'port') }
    this.aboard.moveTo(address)
    this.letter()
  }

  /** A slow machine gets fewer pixels, not fewer frames. */
  private keepPace(gap: number) {
    if (gap > 1000 || !this.renderer) return
    this.pace += (Math.min(gap, 120) - this.pace) * 0.06
    if (this.pace < 27 || this.quality < 0.5) return
    this.quality *= 0.75
    this.pace = 16
  }

  protected dprFor(width: number, height: number): number {
    return Math.max(0.75, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5.6e6 / Math.max(1, width * height))) * this.quality)
  }

  /** Where the eye leans, -1 to 1 both ways. With nobody at the mouse it breathes. */
  private hand(): [number, number] {
    if (this.still) return [0, 0]
    if (!this.pointer) return [0.5 * Math.sin(this.time * 0.31), 0.3 * Math.sin(this.time * 0.23 + 1)]
    return [Math.min(1, Math.max(-1, this.pointer.x)), Math.min(1, Math.max(-1, this.pointer.y))]
  }

  /** Lean with the hand, but keep the bow in its place. */
  protected leaned(lens: Lens, amount = 1): Lens {
    const [x, y] = this.lean
    const out: Lens = {
      ...lens,
      eye: [lens.eye[0] + y * 9 * amount, lens.eye[1] - y * 2.4 * amount, lens.eye[2] + x * 15 * amount],
      heading: lens.heading + x * 0.03 * amount,
    }
    out.cx += see(lens, STEM).x - see(out, STEM).x
    return out
  }

  /** A frame with the values as they are now. */
  protected shot(width: number, height: number, mirror: number): Shot {
    const { v } = this
    return {
      width,
      height,
      dpr: this.dprFor(width, height),
      time: this.still ? 0 : this.time,
      lift: this.still ? 0 : Math.sin(this.time * 0.9) * 1.1 + v.heave,
      free: v.free,
      phase: v.phase,
      sweep: v.sweep,
      night: v.night,
      wave: [0, 0, 1],
      run: 0,
      edge: 0,
      ground: false,
      spot: [0, 0, 0],
      lampAt: [0, 0],
      sun: [0, 0, 0],
      mirror,
    }
  }

  protected render(shot: Shot, lens: Lens) {
    if (!this.renderer || !this.livery) return
    const { aboard } = this
    aboard.update(this.time, this.still ? 0 : this.time, lens.heading)
    this.renderer.setPanes(aboard.data, aboard.count, aboard.windows)
    this.renderer.draw(shot, lens, this.livery, null)
  }
}
