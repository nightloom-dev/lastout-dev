/**
 * The way from a lit window to a place on the water: straight down the side,
 * then rowing away. The same for every screen that sends people off a ship.
 */
import { LAMP, PANE_STRIDE } from '../engine/solid-renderer'
import type { Vec3 } from '../engine/solid'

/** Share of a trip that is the way down. */
export const FALL = 0.24

export const smooth = (t: number) => 1 - Math.pow(1 - t, 3)
/** Flares past its size and settles. */
export const flare = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(1 - t, 3) + 1.5 * t * Math.pow(1 - t, 2))

/** Write one light into the buffer of the renderer, as its n-th. */
export function putLight(data: Float32Array, n: number, at: Vec3, along: [number, number], w: number, h: number, round: boolean, tone: number, lit: boolean, size = 1) {
  data.set([at[0], at[1], at[2], along[0], along[1], w, h, round ? 1 : 0, tone, lit ? 1 : 0, size], n * PANE_STRIDE)
}

export interface Boat {
  /** The window it leaves from. */
  from: Vec3
  to: [x: number, z: number]
  /** The side of the ship it goes down. */
  hand: 1 | -1
  /** Share of the way behind it, 0 to 1. */
  t: number
  time: number
  bob: number
  /** Lamps on the water face the camera. */
  across: [number, number]
  r: number
  tone: number
  /** Its strokes on the water have its own colour. */
  own: boolean
}

/** Write a boat from the n-th light on. Returns the number of the next free one. */
export function putBoat(data: Float32Array, n: number, { from: [x, y, z], to, hand, t, time, bob, across, r, tone, own }: Boat): number {
  const fall = Math.min(1, t / FALL)
  const row = smooth(Math.min(1, Math.max(0, (t - FALL) / (1 - FALL))))
  const out = z + hand * 12 * fall
  const at: Vec3 = [x + (to[0] - x) * row, 4.6 + (y - 4.6) * (1 - fall * fall) + (row > 0 ? 0.35 * Math.sin(time * 1.3 + bob) : 0), out + (to[1] - out) * row]
  putLight(data, n++, at, across, r, r, true, tone, true)
  if (fall < 1) return n
  // A lantern, and two broken strokes of it on the water.
  const shine = own ? tone : LAMP.water
  const roll = Math.sin(time * 1.6 + bob)
  putLight(data, n++, [at[0], -1.2, at[2]], across, r * 2.1, 0.5, false, shine, true)
  putLight(data, n++, [at[0] + roll * 0.8, -3.6, at[2]], across, r * (1.1 + 0.4 * roll), 0.45, false, shine, true)
  return n
}
