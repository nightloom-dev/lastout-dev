/**
 * The same ship as in engine/ship.ts, but with a far side.
 *
 * The landing looks at it from the front and walks around it, so the hull needs
 * real width. It is still printed flat: no light, no shade, every face is one
 * paint or the pattern. Volume comes only from perspective and from stripes.
 *
 * Space: x runs 0 (stern) to about 1000 (bow), y up from the waterline,
 * z across, positive to starboard.
 */
import { rngFrom } from '../engine/random'

export type Vec3 = [number, number, number]
export type Hand = 1 | -1

/** Half the width of the hull. Wider than a real liner: this one has to tower. */
const BEAM = 104

const INK = 0
const WHITE = 1
const DAZZLE = -1

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const unit = (t: number) => Math.min(1, Math.max(0, t))

/** Where the bow edge is at a given height. It leans forward as it climbs. */
function stemX(y: number): number {
  return 962 + 42 * Math.pow(unit(y / 250), 1.5)
}

function sternX(y: number): number {
  return y < 60 ? 80 - y * 0.2 : 68 - 76 * Math.pow(unit((y - 60) / 138), 0.9)
}

function sheer(x: number): number {
  const t = (x - 380) / 620
  return t > 0 ? 160 + 62 * t * t : 160 + 26 * t * t
}

/** The rail: low amidships, a step up to the forecastle, highest at the bow. */
function railY(x: number): number {
  if (x >= 866) return mix(sheer(866) + 22, 250, unit((x - 866) / 138))
  if (x > 860) return mix(sheer(860), sheer(866) + 22, (x - 860) / 6)
  if (x < 134) return mix(198, sheer(134) + 22, unit((x + 8) / 142))
  if (x < 140) return mix(sheer(134) + 22, sheer(140), (x - 134) / 6)
  return sheer(x)
}

/** How fast the hull fills out behind the bow: 0 at the edge, 1 at full width. */
const fill = (r: number, p: number) => (r >= 1 ? 1 : 1 - Math.pow(1 - Math.max(r, 0), p))

/** Half width at a point of the side. Narrow at the water, wide at the rail: that is the flare. */
export function breadth(x: number, y: number): number {
  const v = Math.pow(unit(y / railY(x)), 1.35)
  const fore = fill((stemX(y) - x) / mix(470, 285, v), mix(1.35, 2.45, v))
  const aft = fill((x - sternX(y)) / mix(280, 150, v), mix(1.5, 2.4, v))
  return BEAM * mix(0.9, 1, v) * Math.min(fore, aft)
}

/** Floats per vertex: x, y, z, plan x, plan y, paint. */
export const SOLID_STRIDE = 6

class Sheet {
  readonly data: number[] = []

  put(p: Vec3, plan: [number, number], paint: number) {
    this.data.push(p[0], p[1], p[2], plan[0], plan[1], paint)
  }

  /** Four corners in order around the face. The plan defaults to the side view. */
  face(a: Vec3, b: Vec3, c: Vec3, d: Vec3, paint: number, plan?: [number, number][]) {
    const at = plan ?? [a, b, c, d].map((p) => [p[0], p[1]] as [number, number])
    const corners: [Vec3, [number, number]][] = [
      [a, at[0]],
      [b, at[1]],
      [c, at[2]],
      [d, at[3]],
    ]
    for (const i of [0, 1, 2, 0, 2, 3]) this.put(corners[i][0], corners[i][1], paint)
  }

  get count() {
    return this.data.length / SOLID_STRIDE
  }
}

const ROWS = 14

/** Points up one frame of the hull, from the water to the rail. */
function frame(at: (y: number) => number, hand: Hand): Vec3[] {
  const out: Vec3[] = []
  for (let j = 0; j <= ROWS; j++) {
    const v = j / ROWS
    let y = v * 200
    let x = at(y)
    // The rail depends on x and the bow edge on y: a few rounds settle both.
    for (let n = 0; n < 5; n++) {
      y = v * railY(x)
      x = at(y)
    }
    out.push([x, y, hand * breadth(x, y)])
  }
  return out
}

/** How far the white edge of the bow reaches back from the stem. Wider at the top. */
const edgeWidth = (y: number) => 2.1 + y * 0.0073

function hullSide(sheet: Sheet, hand: Hand) {
  const frames: Vec3[][] = []
  // The first few frames are white: the edge keeps the bow sharp even where both sides are dark.
  const EDGE = 5
  for (let i = 0; i < EDGE; i++) frames.push(frame((y) => stemX(y) - edgeWidth(y) * (i / EDGE) ** 2, hand))
  const FORE = 22
  for (let i = 0; i <= FORE; i++) {
    const u = Math.pow(i / FORE, 1.35)
    frames.push(frame((y) => mix(stemX(y) - edgeWidth(y), 866, u), hand))
  }
  for (let x = 860; x >= 140; x -= 24) frames.push(frame(() => x, hand))
  const AFT = 12
  for (let i = 0; i <= AFT; i++) {
    const u = 1 - Math.pow(1 - i / AFT, 1.4)
    frames.push(frame((y) => mix(134, sternX(y), u), hand))
  }
  for (let i = 1; i < frames.length; i++) {
    for (let j = 0; j < ROWS; j++) {
      sheet.face(frames[i - 1][j], frames[i][j], frames[i][j + 1], frames[i - 1][j + 1], i <= EDGE ? WHITE : DAZZLE)
    }
  }
  // The deck, seen only when the camera climbs above the rail.
  for (let i = 1; i < frames.length; i++) {
    const [a, b] = [frames[i - 1][ROWS], frames[i][ROWS]]
    if (Math.min(Math.abs(a[2]), Math.abs(b[2])) < 14) continue
    const rim = (p: Vec3): Vec3 => [p[0], p[1] - 14, hand * Math.max(0, breadth(p[0], p[1] - 14) - 3)]
    const keel = (p: Vec3): Vec3 => [p[0], p[1] - 14, 0]
    sheet.face(rim(a), rim(b), keel(b), keel(a), INK)
  }
}

/**
 * The wave at the bow. It says the ship is moving, and how big it is. White,
 * flat and cut with scissors, like everything else here.
 */
function bowWave(sheet: Sheet, hand: Hand) {
  /** Along the hull from the stem, how high the edge is, how far it leans out. */
  const crest: [number, number][] = [
    [0, 24], [0.05, 21], [0.13, 9.5], [0.15, 15], [0.26, 6.5], [0.28, 11], [0.41, 4.6], [0.43, 8], [0.58, 3], [0.6, 5.4], [0.78, 1.8], [0.8, 3.4], [1, 0.4],
  ]
  const foot = (u: number): Vec3 => {
    const x = 968 - 372 * u
    return [x, -1, hand * (breadth(Math.min(x, 961), 0) + 2 + 30 * Math.pow(u, 0.75))]
  }
  const top = ([u, h]: [number, number]): Vec3 => {
    const x = 968 - 372 * u
    return [x + 4 * (1 - u), h, hand * (breadth(Math.min(x, 961), h) + 1.6 + 12 * Math.pow(u, 0.75))]
  }
  for (let i = 1; i < crest.length; i++) {
    const [a, b] = [crest[i - 1], crest[i]]
    sheet.face(foot(a[0]), foot(b[0]), top(b), top(a), WHITE)
  }
}

interface House {
  x0: number
  x1: number
  y0: number
  y1: number
  half: number
  side: number
  front: number
  rake?: number
}

/** Deck houses. Same places and paints as the flat ship. */
const HOUSES: House[] = [
  { x0: 176, x1: 804, y0: 150, y1: 208, half: 74, side: WHITE, front: WHITE },
  { x0: 206, x1: 776, y0: 206, y1: 246, half: 70, side: INK, front: INK },
  { x0: 250, x1: 742, y0: 240, y1: 278, half: 58, side: DAZZLE, front: INK },
  { x0: 712, x1: 786, y0: 204, y1: 318, half: 63, side: DAZZLE, front: WHITE, rake: 6 },
  { x0: 700, x1: 788, y0: 288, y1: 310, half: 68, side: INK, front: INK, rake: 2 },
]

function houseSide(sheet: Sheet, h: House, hand: Hand) {
  const rake = h.rake ?? 0
  const z = hand * h.half
  const a: Vec3 = [h.x0, h.y0, z]
  const b: Vec3 = [h.x1, h.y0, z]
  const c: Vec3 = [h.x1 - rake, h.y1, z]
  const d: Vec3 = [h.x0 - rake, h.y1, z]
  sheet.face(a, b, c, d, h.side)
  // Half of the front, half of the back and half of the roof.
  sheet.face(b, [h.x1, h.y0, 0], [h.x1 - rake, h.y1, 0], c, h.front)
  sheet.face(a, [h.x0, h.y0, 0], [h.x0 - rake, h.y1, 0], d, h.front)
  sheet.face(d, c, [h.x1 - rake, h.y1, 0], [h.x0 - rake, h.y1, 0], INK)
}

export const FUNNELS = [312, 424, 536, 648]
const RAKE = 18
/** The horn sits on the front of the first funnel. */
export const WHISTLE: Vec3 = [FUNNELS[3] + 14, 396, 0]
/** The top of that funnel: nothing but the foremast is higher. */
export const STACK: Vec3 = [FUNNELS[3] + 9, 432, 0]

function funnel(sheet: Sheet, x: number, hand: Hand) {
  const steps = 12
  const ring = (i: number, y: number): Vec3 => {
    const a = (i / steps) * Math.PI
    return [x + 27 * Math.cos(a) - (RAKE * (y - 262)) / 170, y, hand * 25 * Math.sin(a)]
  }
  // The pattern is wrapped around, not pressed through from the side.
  const plan = (i: number, y: number): [number, number] => [x + 27 * (1 - (2 * i) / steps), y]
  for (let i = 0; i < steps; i++) {
    sheet.face(ring(i, 262), ring(i + 1, 262), ring(i + 1, 405), ring(i, 405), DAZZLE, [plan(i, 262), plan(i + 1, 262), plan(i + 1, 405), plan(i, 405)])
    sheet.face(ring(i, 405), ring(i + 1, 405), ring(i + 1, 432), ring(i, 432), INK)
  }
}

function lifeboat(sheet: Sheet, x: number, hand: Hand) {
  const z = hand * 75
  sheet.face([x + 5, 256, z], [x + 24, 256, z], [x + 30, 268, z], [x, 268, z], WHITE)
}

export interface Solid {
  data: Float32Array
  /** First vertex and number of vertices for each side. Each side has its own pattern. */
  starboard: [number, number]
  port: [number, number]
}

export function buildSolid(): Solid {
  const sheet = new Sheet()
  const side = (hand: Hand): [number, number] => {
    const from = sheet.count
    hullSide(sheet, hand)
    for (const h of HOUSES) houseSide(sheet, h, hand)
    for (const x of FUNNELS) funnel(sheet, x, hand)
    for (let i = 0; i < 12; i++) lifeboat(sheet, 262 + i * 37, hand)
    bowWave(sheet, hand)
    return [from, sheet.count - from]
  }
  const starboard = side(1)
  const port = side(-1)
  return { data: new Float32Array(sheet.data), starboard, port }
}

export interface Line {
  a: Vec3
  b: Vec3
  /** Thickness in css px where one ship unit is one px. */
  width: number
}

export function solidLines(): Line[] {
  const fore: Vec3 = [822, 442, 0]
  const aft: Vec3 = [130, 418, 0]
  const out: Line[] = [
    { a: [846, 190, 0], b: fore, width: 4.4 },
    { a: [150, 170, 0], b: aft, width: 4.4 },
    { a: fore, b: [1000, 250, 0], width: 1 },
    { a: fore, b: aft, width: 1 },
    { a: [824, 420, 0], b: [131, 398, 0], width: 1 },
    { a: aft, b: [-4, 198, 0], width: 1 },
    { a: [829, 384, 0], b: [772, 318, 0], width: 1 },
  ]
  for (const hand of [1, -1] as Hand[]) {
    const rail = (x: number): Vec3 => [x, railY(x), hand * breadth(x, railY(x))]
    out.push(
      { a: [829, 384, 0], b: rail(806), width: 1 },
      { a: [829, 384, 0], b: rail(868), width: 1 },
      { a: [829, 384, 0], b: rail(890), width: 1 },
      { a: [135, 366, 0], b: rail(176), width: 1 },
      { a: [135, 366, 0], b: rail(112), width: 1 },
    )
  }
  return out
}

export interface Pane {
  at: Vec3
  /** Direction along the wall, a unit vector in the x-z plane. */
  along: [number, number]
  w: number
  h: number
  round: boolean
  hand: Hand
  captain: boolean
}

/** Every window on both sides. The captain's is the last in the list, on the side the page looks at. */
export function solidPanes(): Pane[] {
  const out: Pane[] = []
  for (const hand of [1, -1] as Hand[]) {
    const wall = (x0: number, x1: number, step: number, y: number, z: number, w: number, h: number) => {
      for (let x = x0; x <= x1 + 0.01; x += step) out.push({ at: [x, y, hand * (z + 0.5)], along: [1, 0], w, h, round: false, hand, captain: false })
    }
    const hull = (x0: number, x1: number, step: number, y: number, r: number) => {
      for (let x = x0; x <= x1 + 0.01; x += step) {
        const z = breadth(x, y)
        const dz = breadth(x + 1, y) - breadth(x - 1, y)
        const n = Math.hypot(2, dz)
        out.push({ at: [x, y, hand * (z + 0.6)], along: [2 / n, (hand * dz) / n], w: r, h: r, round: true, hand, captain: false })
      }
    }
    wall(190, 794, 13, 178, 74, 3.4, 7)
    wall(220, 690, 13, 226, 70, 3.4, 6)
    hull(150, 850, 16, 122, 3.4)
    hull(136, 904, 16, 92, 3.4)
    hull(130, 918, 18, 62, 3.2)
    wall(714, 760, 14, 299, 68, 4.4, 6)
  }
  // The bridge looks forward.
  for (let z = -60; z <= 60; z += 12) {
    if (z === 0) continue
    out.push({ at: [788.6, 299, z], along: [0, -1], w: 3.8, h: 6, round: false, hand: z > 0 ? 1 : -1, captain: false })
  }
  out.push({ at: [776, 299, -68.6], along: [1, 0], w: 7, h: 7.5, round: false, hand: -1, captain: true })
  return out
}

/** Nothing here may depend on luck: the same seed, the same order, on every device. */
export function leavingOrder(seed: string, count: number): number[] {
  return rngFrom(`${seed}/leaving`).shuffle(Array.from({ length: count }, (_, i) => i))
}
