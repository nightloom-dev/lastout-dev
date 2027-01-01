/**
 * Who is aboard: every window of the solid ship, and the boat its people leave in.
 *
 * Where a light is depends only on how much of the headstart has gone by. Scroll
 * back and the boats row home, climb up the side and light the windows again.
 */
import { rngFrom, type Rng } from '../../../shared/dazzle/engine/random'
import { LAMP, PANE_STRIDE } from '../../../shared/dazzle/engine/solid-renderer'
import { leavingOrder, solidPanes, type Pane, type Vec3 } from '../../../shared/dazzle/engine/solid'
import { flare, putBoat, putLight } from '../../../shared/dazzle/stage/boat'
import { EYES, WAYS } from './views'

/** Share of the headstart one trip takes: down to the water, then away from the ship. */
const TRIP = 0.2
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
    let n = this.windows
    this.places.forEach(({ pane, tone, aboard, leaves, sea, bob }, i) => {
      const guest = tone === LAMP.you
      const t = (gone - leaves) / TRIP
      const home = pane.captain ? captain : t <= 0 || (guest && vote > 0)
      const lit = home && aboard && (!guest || you)
      const size = guest && lit ? 1.5 * (vote > 0 ? flare(vote) : 1) : 1
      putLight(this.data, i, pane.at, pane.along, pane.w, pane.h, pane.round, guest && !you ? LAMP.crew : tone, lit, size)
      if (home || !aboard || pane.captain || (guest && !you)) return

      n = putBoat(this.data, n, { from: pane.at, to: sea, hand: pane.hand, t, time, bob, across, r: guest ? 3.4 : 1.9, tone, own: guest })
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
