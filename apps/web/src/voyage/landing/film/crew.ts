/**
 * Who is aboard: every window of the solid ship, and the boat its people leave in.
 *
 * Where a light is depends only on how much of the headstart has gone by. Scroll
 * back and the boats row home, climb up the side and light the windows again.
 */
import { rngFrom, type Rng } from '../../../shared/dazzle/engine/random'
import { LAMP, PANE_STRIDE } from '../../../shared/dazzle/engine/solid-renderer'
import { leavingOrder, solidPanes, type Pane, type Vec3 } from '../../../shared/dazzle/engine/solid'
import { EYES, WAYS } from './views'

/** Share of the headstart one trip takes: down to the water, then away from the ship. */
const TRIP = 0.2
const FALL = 0.24
/** Share of the windows that have someone behind them. */
const ABOARD = 0.72

interface Place {
  pane: Pane
  tone: number
  aboard: boolean
  /** When it leaves, as a share of the headstart. */
  leaves: number
  sea: [x: number, z: number]
  bob: number
}

export interface CrewState {
  /** Share of the headstart that has gone by, 0 to 1. */
  gone: number
  /** The captain is still aboard. */
  captain: boolean
  /** The visitor has a window here. */
  you: boolean
  /** Their vote has lit it again: from 0 to 1 as it flares up. They are the first one back. */
  vote: number
  time: number
  /** Which way the camera looks. Lamps on the water always face it. */
  heading: number
}

const smooth = (t: number) => 1 - Math.pow(1 - t, 3)
/** Flares past its size and settles. */
const flare = (t: number) => 1 - Math.pow(1 - t, 3) + 1.5 * t * Math.pow(1 - t, 2)

export class Crew {
  readonly data: Float32Array
  count = 0
  /** The first so many are windows. Whatever follows is on the water. */
  windows: number
  private places: Place[]

  constructor(seed: string) {
    const panes = solidPanes()
    const rng = rngFrom(`${seed}/crew`)
    const order = leavingOrder(seed, panes.length - 1)
    const turn = new Array<number>(panes.length).fill(0)
    order.forEach((pane, i) => (turn[pane] = i))
    const last = order.length * ABOARD
    const yours = panes.findIndex((p) => p.hand < 0 && p.round && p.at[0] === YOUR_WINDOW[0] && p.at[1] === YOUR_WINDOW[1])
    this.places = panes.map((pane, i) => ({
      pane,
      tone: pane.captain ? LAMP.captain : i === yours ? LAMP.you : LAMP.crew,
      aboard: pane.captain || i === yours || turn[i]! < last,
      // The visitor goes first. Most of the others are quick too, a few take their time.
      leaves: i === yours ? 0.02 : 0.05 + (0.94 - TRIP) * Math.pow(Math.min(turn[i]! / last, 1), 1.15),
      sea: i === yours ? [905, -330] : berth(rng, pane.hand),
      bob: rng.range(0, Math.PI * 2),
    }))
    this.windows = panes.length
    this.data = new Float32Array(panes.length * 4 * PANE_STRIDE)
  }

  /** The visitor's window, ship units. */
  get yours(): Vec3 {
    return this.places.find((p) => p.tone === LAMP.you)!.pane.at
  }

  /** Windows with someone behind them, the captain's included. */
  get aboard(): number {
    return this.places.filter((p) => p.aboard).length
  }

  update({ gone, captain, you, vote, time, heading }: CrewState) {
    const across: [number, number] = [-Math.sin(heading), -Math.cos(heading)]
    const put = (n: number, at: Vec3, along: [number, number], w: number, h: number, round: boolean, tone: number, lit: boolean, size = 1) => {
      this.data.set([at[0], at[1], at[2], along[0], along[1], w, h, round ? 1 : 0, tone, lit ? 1 : 0, size], n * PANE_STRIDE)
    }
    let n = this.windows
    this.places.forEach(({ pane, tone, aboard, leaves, sea, bob }, i) => {
      const guest = tone === LAMP.you
      const t = (gone - leaves) / TRIP
      const home = pane.captain ? captain : t <= 0 || (guest && vote > 0)
      const lit = home && aboard && (!guest || you)
      const size = guest && lit ? 1.5 * (vote > 0 ? flare(vote) : 1) : 1
      put(i, pane.at, pane.along, pane.w, pane.h, pane.round, guest && !you ? LAMP.crew : tone, lit, size)
      if (home || !aboard || pane.captain || (guest && !you)) return

      const [x, y, z] = pane.at
      const fall = Math.min(1, t / FALL)
      const row = smooth(Math.min(1, Math.max(0, (t - FALL) / (1 - FALL))))
      const out = z + pane.hand * 12 * fall
      const at: Vec3 = [
        x + (sea[0] - x) * row,
        4.6 + (y - 4.6) * (1 - fall * fall) + (row > 0 ? 0.35 * Math.sin(time * 1.3 + bob) : 0),
        out + (sea[1] - out) * row,
      ]
      const r = guest ? 3.4 : 1.9
      put(n++, at, across, r, r, true, tone, true)
      if (fall < 1) return
      // A lantern, and two broken strokes of it on the water.
      const shine = guest ? tone : LAMP.water
      const roll = Math.sin(time * 1.6 + bob)
      put(n++, [at[0], -1.2, at[2]], across, r * 2.1, 0.5, false, shine, true)
      put(n++, [at[0] + roll * 0.8, -3.6, at[2]], across, r * (1.1 + 0.4 * roll), 0.45, false, shine, true)
    })
    this.count = n
  }
}

/** The visitor's window: a porthole near the bow, where nobody can miss it. */
const YOUR_WINDOW = [856, 92] as const

/** How near a place on the water is to a way of the camera, ship units. */
export function nearest([ax, , az]: Vec3, [bx, , bz]: Vec3, x: number, z: number): number {
  const [dx, dz] = [bx - ax, bz - az]
  const k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
  return Math.hypot(x - ax - dx * k, z - az - dz * k)
}

/** A place on the water: beside the ship, and never right under the camera of any scene. */
function berth(rng: Rng, hand: 1 | -1): [number, number] {
  for (;;) {
    const x = rng.range(120, 1210)
    const z = hand * (170 + 620 * Math.pow(rng(), 0.8))
    const clear = EYES.every(([ex, , ez]) => Math.hypot(x - ex, z - ez) > 330) && WAYS.every(([from, to]) => nearest(from, to, x, z) > 180)
    if (clear) return [x, z]
  }
}
