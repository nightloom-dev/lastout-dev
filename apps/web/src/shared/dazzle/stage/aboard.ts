/**
 * Who is aboard the ship on the page: every window on the side you see, and the
 * lights that come and go over the water.
 *
 * One window is one place in the lifeboats, so what you count on the hull is what
 * the numbers say. The windows nearest to the bow are kept for the visitor.
 */
import { aim, type Lens } from '../engine/lens'
import { rngFrom, type Rng } from '../engine/random'
import { solidPanes, type Pane, type Vec3 } from '../engine/solid'
import { LAMP, PANE_STRIDE } from '../engine/solid-renderer'
import type { SceneSeat } from './scene'

/** Seconds from a window to a place on the water, and the share of it that is the way down. */
const TRIP = 3.4
const FALL = 0.24
/** Windows nobody else is given. */
export const KEPT = 12
/** The visitor's window: a porthole near the bow, where nobody can miss it. */
const YOURS = [856, 92] as const
const CAPTAIN: Pane = { at: [776, 299, 68.6], along: [1, 0], w: 7, h: 7.5, round: false, hand: 1, captain: true }

/** Windows on the starboard side and the ones on the bridge that look forward. */
export function seenPanes(): Pane[] {
  return solidPanes().filter((p) => !p.captain && (p.hand > 0 || p.along[0] === 0))
}

const smooth = (t: number) => 1 - Math.pow(1 - t, 3)
/** Flares past its size and settles. */
const flare = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(1 - t, 3) + 1.5 * t * Math.pow(1 - t, 2))

interface Light {
  yours: boolean
  /** When it was lit, s. Before that somebody is still on the way. */
  at: number
}

interface Boat {
  from: Vec3
  to: [x: number, z: number]
  start: number
  tone: number
  /** It comes instead of going. */
  home: boolean
  /** It stays on the water when it has arrived. */
  stays: boolean
  bob: number
}

/** Where the lights go: the water in front of the ship, and the pier. */
export interface Water {
  lens: Lens
  width: number
  /** The edge of the pier, css px. */
  pier: [x: number, y: number]
}

/** A screen builds its seats anew on every update, so a seat is known by what it says. */
const keyOf = (seat: SceneSeat) => `${seat.wallet} ${seat.at}`

export class Aboard {
  data = new Float32Array(900 * PANE_STRIDE)
  count = 0
  readonly windows: number
  private readonly panes: Pane[]
  private order: number[] = []
  private readonly kept: number[]
  private lights: (Light | null)[]
  private bySeat = new Map<string, number[]>()
  private boats: Boat[] = []
  private rng: Rng = rngFrom('aboard')
  /** The captain's window is lit. */
  captain = true

  constructor() {
    const seen = seenPanes()
    this.panes = [...seen, CAPTAIN]
    this.windows = this.panes.length
    this.lights = new Array(seen.length).fill(null)
    const far = (i: number) => Math.hypot(seen[i]!.at[0] - YOURS[0], (seen[i]!.at[1] - YOURS[1]) * 1.6)
    this.kept = seen
      .map((_, i) => i)
      .filter((i) => seen[i]!.round)
      .sort((a, b) => far(a) - far(b))
      .slice(0, KEPT)
  }

  /** Another ship. Its people are simply there. */
  moveTo(address: string) {
    this.rng = rngFrom(`aboard/${address}`)
    const kept = new Set(this.kept)
    this.order = this.rng.shuffle(this.lights.map((_, i) => i).filter((i) => !kept.has(i)))
    this.lights.fill(null)
    this.bySeat.clear()
    this.boats = []
  }

  /** Day comes out of a window: the visitor's, or the captain's when they have none. */
  dawnFrom(yours: boolean): Vec3 {
    const own = yours ? this.lights.findIndex((l) => l?.yours) : -1
    return own >= 0 ? this.panes[own]!.at : CAPTAIN.at
  }

  /** Lit windows, the captain's left out. */
  get lit(): number {
    return this.lights.filter(Boolean).length
  }

  get busy(): boolean {
    return this.boats.length > 0
  }

  /** Bring the windows in line with who is aboard. Unless it is a cut, people are seen to come and go. */
  follow(seats: readonly SceneSeat[], me: string | null, now: number, sea: { water: Water; stays: boolean } | null) {
    for (const seat of seats) {
      const held = this.bySeat.get(keyOf(seat))
      if (seat.out) {
        if (held) this.leave(seat, held, now, sea)
      } else if (!held) this.come(seat, seat.wallet === me, now, sea)
      else for (const i of held) this.lights[i]!.yours = seat.wallet === me
    }
  }

  private come(seat: SceneSeat, yours: boolean, now: number, sea: { water: Water } | null) {
    const free = (yours ? [...this.kept, ...this.order] : this.order).filter((i) => !this.lights[i])
    const windows = free.slice(0, seat.places)
    const rows = yours && sea
    windows.forEach((i, n) => (this.lights[i] = { yours, at: sea ? now + (rows ? TRIP * 0.72 : 0) + n * 0.06 : -9 }))
    this.bySeat.set(keyOf(seat), windows)
    // The visitor is seen to come aboard: from the pier, over the water, up to the window.
    if (rows && windows.length) this.boats.push({ from: this.panes[windows[0]!]!.at, to: onWater(sea.water, ...sea.water.pier), start: now, tone: LAMP.you, home: true, stays: false, bob: 0 })
  }

  private leave(seat: SceneSeat, windows: number[], now: number, sea: { water: Water; stays: boolean } | null) {
    this.bySeat.delete(keyOf(seat))
    windows.forEach((i, n) => {
      const light = this.lights[i]!
      this.lights[i] = null
      if (!sea) return
      // Everybody rows out, and the visitor goes back to the pier.
      const to = light.yours ? onWater(sea.water, ...sea.water.pier) : this.berth(sea.water)
      this.boats.push({ from: this.panes[i]!.at, to, start: now + n * 0.09, tone: light.yours ? LAMP.you : LAMP.crew, home: false, stays: sea.stays && !light.yours, bob: this.rng.range(0, 6.28) })
    })
  }

  /** The captain rows out, the very last one. */
  captainLeaves(now: number, sea: { water: Water } | null) {
    if (!this.captain) return
    this.captain = false
    if (sea) this.boats.push({ from: CAPTAIN.at, to: this.berth(sea.water, 0.6), start: now, tone: LAMP.captain, home: false, stays: true, bob: 1 })
  }

  /** A place on the water in front of the ship. Nobody rows through the hull. */
  private berth(water: Water, from = 0.02): [number, number] {
    for (let n = 0; n < 60; n++) {
      const [x, z] = onWater(water, water.width * this.rng.range(from, 0.97), 9 + 74 * Math.pow(this.rng(), 1.5))
      if (z > 150 || (x > 1010 && z > 30)) return [x, z]
    }
    return [1040, 190]
  }

  /** Write everything that burns into the buffer of the renderer. */
  update(now: number, time: number, heading: number) {
    const across: [number, number] = [-Math.sin(heading), -Math.cos(heading)]
    const room = (this.windows + this.boats.length * 3) * PANE_STRIDE
    if (this.data.length < room) this.data = new Float32Array(room * 2)
    const put = (n: number, at: Vec3, along: [number, number], w: number, h: number, round: boolean, tone: number, lit: boolean, size = 1) => {
      this.data.set([at[0], at[1], at[2], along[0], along[1], w, h, round ? 1 : 0, tone, lit ? 1 : 0, size], n * PANE_STRIDE)
    }
    this.panes.forEach((pane, i) => {
      const light = pane.captain ? null : this.lights[i]
      const on = pane.captain ? this.captain : !!light && now >= light.at
      const big = light?.yours ? 1.6 : 1
      put(i, pane.at, pane.along, pane.w, pane.h, pane.round, pane.captain ? LAMP.captain : light?.yours ? LAMP.you : LAMP.crew, on, on && light ? big * flare((now - light.at) / 0.5) : 1)
    })
    let n = this.windows
    this.boats = this.boats.filter((b) => b.stays || now - b.start < TRIP)
    for (const b of this.boats) {
      const gone = (now - b.start) / TRIP
      if (gone < 0) continue
      const t = b.home ? 1 - Math.min(1, gone) : Math.min(1, gone)
      const you = b.tone !== LAMP.crew
      const [x, y, z] = b.from
      const fall = Math.min(1, t / FALL)
      const row = smooth(Math.min(1, Math.max(0, (t - FALL) / (1 - FALL))))
      const out = z + 12 * fall
      const at: Vec3 = [x + (b.to[0] - x) * row, 4.6 + (y - 4.6) * (1 - fall * fall) + (row > 0 ? 0.35 * Math.sin(time * 1.3 + b.bob) : 0), out + (b.to[1] - out) * row]
      // By day a light on the water has no reason to stay: it gets smaller and is gone.
      const size = b.stays || b.home ? 1 : Math.min(1, (1 - gone) / 0.18)
      const r = (you ? 3.4 : 1.9) * Math.max(0.01, size)
      put(n++, at, across, r, r, true, b.tone, true)
      if (fall < 1) continue
      // A lantern, and two broken strokes of it on the water.
      const shine = you ? b.tone : LAMP.water
      const roll = Math.sin(time * 1.6 + b.bob)
      put(n++, [at[0], -1.2, at[2]], across, r * 2.1, 0.5, false, shine, true)
      put(n++, [at[0] + roll * 0.8, -3.6, at[2]], across, r * (1.1 + 0.4 * roll), 0.45, false, shine, true)
    }
    this.count = n
  }
}

/** The place on the water behind a point on the screen: css px from the left, and below the horizon. */
export function onWater({ lens }: Water, x: number, below: number): [x: number, z: number] {
  const [fx, fz] = aim(lens.heading)
  const depth = (lens.eye[1] * lens.focal) / below
  const right = ((x - lens.cx) * depth) / lens.focal
  return [lens.eye[0] + fx * depth - fz * right, lens.eye[2] + fz * depth + fx * right]
}
