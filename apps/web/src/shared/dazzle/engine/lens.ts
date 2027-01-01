/**
 * The camera of the landing.
 *
 * It never tilts. Uprights stay upright, as they do on a steamship poster, and
 * the horizon is put where the picture needs it by shifting the lens. That is
 * what lets a hull lean over the headline without falling on it.
 */
import type { Vec3 } from './solid'

export interface Lens {
  /** Where we stand, ship units. y is the height of the eye above the water. */
  eye: Vec3
  /** Where we look, radians. 0 looks at the ship from dead ahead, positive turns to its port side. */
  heading: number
  /** Css px per ship unit at a distance of one unit. */
  focal: number
  /** Css px: where the middle of the view and the horizon meet. */
  cx: number
  horizon: number
}

/** Forward in the x-z plane. */
export function aim(heading: number): [number, number] {
  return [-Math.cos(heading), Math.sin(heading)]
}

export interface Seen {
  x: number
  y: number
  /** Css px per ship unit at that point. */
  scale: number
  /** Distance along the view. Below zero it is behind us. */
  depth: number
}

/** The same arithmetic as lookAt() in solid-shaders.ts. */
export function see(lens: Lens, p: Vec3): Seen {
  const [fx, fz] = aim(lens.heading)
  const dx = p[0] - lens.eye[0]
  const dz = p[2] - lens.eye[2]
  const depth = dx * fx + dz * fz
  const right = -fz * dx + fx * dz
  const scale = lens.focal / depth
  return { x: lens.cx + right * scale, y: lens.horizon - (p[1] - lens.eye[1]) * scale, scale, depth }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Between two views. The focal length moves in proportion, so a zoom has an even pace. */
export function between(a: Lens, b: Lens, t: number): Lens {
  if (t <= 0) return a
  if (t >= 1) return b
  return {
    eye: [mix(a.eye[0], b.eye[0], t), mix(a.eye[1], b.eye[1], t), mix(a.eye[2], b.eye[2], t)],
    heading: mix(a.heading, b.heading, t),
    focal: a.focal * Math.pow(b.focal / a.focal, t),
    cx: mix(a.cx, b.cx, t),
    horizon: mix(a.horizon, b.horizon, t),
  }
}
