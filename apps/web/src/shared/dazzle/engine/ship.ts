/**
 * The ship, as flat cut-out shapes in ship space.
 *
 * Ship space: x runs 0 (stern) to 1000 (bow), y runs up from the waterline (0).
 * Nothing here is 3D. The renderer pushes the cut-out into one-point
 * perspective, so a flat print gets a towering bow.
 */
import earcut from 'earcut'

export type Point = [number, number]

/** dazzle: painted by the pattern. flat: one paint, used wherever data sits. */
export type Skin = { kind: 'dazzle' } | { kind: 'flat'; paint: number }

export interface Part {
  name: string
  skin: Skin
  outline: Point[]
  /** 0 = hull side, larger = further inboard. Drives parallax. */
  depth: number
}

export interface Rope {
  a: Point
  b: Point
  /** Thickness in CSS pixels at the bow. */
  width: number
  depth: number
}

export interface Window {
  x: number
  y: number
  /** Half size in ship units. */
  w: number
  h: number
  round: boolean
  depth: number
  captain: boolean
}

const INK = 0
const WHITE = 1

function curve(from: Point, c1: Point, c2: Point, to: Point, steps = 14): Point[] {
  const out: Point[] = []
  for (let i = 1; i <= steps; i++) {
    const t = i / steps
    const u = 1 - t
    out.push([
      u * u * u * from[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * to[0],
      u * u * u * from[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * to[1],
    ])
  }
  return out
}

/** Height of the main deck at x. The hull dips amidships and climbs to the bow. */
export function sheer(x: number): number {
  const t = (x - 380) / 620
  return t > 0 ? 160 + 62 * t * t : 160 + 26 * t * t
}

const rect = (x0: number, y0: number, x1: number, y1: number, rake = 0): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1 - rake, y1],
  [x0 - rake, y1],
]

function hullOutline(): Point[] {
  const deck: Point[] = []
  for (let x = 850; x >= 146; x -= 32) deck.push([x, sheer(x)])
  return [
    [80, 0],
    [962, 0],
    ...curve([962, 0], [968, 80], [980, 160], [1004, 250]),
    [866, sheer(866) + 22],
    [860, sheer(860)],
    ...deck,
    [140, sheer(140)],
    [134, sheer(134) + 22],
    [-8, 198],
    ...curve([-8, 198], [2, 120], [44, 96], [68, 60], 12),
  ]
}

/** The far side of the bow, seen past the stem. Gives the flat print its prow. */
function farBow(): Point[] {
  return [
    [962, 0],
    ...curve([962, 0], [974, 70], [996, 160], [1032, 243]),
    [1004, 250],
    ...curve([1004, 250], [980, 160], [968, 80], [962, 0]),
  ]
}

/** A white line down the stem keeps the prow sharp even when both sides are dark. */
function stemLine(): Point[] {
  return [
    [962, 0],
    ...curve([962, 0], [968, 80], [980, 160], [1004, 250]),
    [1000, 250],
    ...curve([1000, 250], [976.5, 160], [965, 80], [959.5, 0]),
  ]
}

export const FUNNELS = [312, 424, 536, 648]
export const FUNNEL_RAKE = 18

export function shipParts(): Part[] {
  const parts: Part[] = []
  const add = (name: string, outline: Point[], skin: Skin, depth = 0) => parts.push({ name, outline, skin, depth })
  const dazzle: Skin = { kind: 'dazzle' }
  const ink: Skin = { kind: 'flat', paint: INK }
  const white: Skin = { kind: 'flat', paint: WHITE }

  // Funnels stand behind everything.
  for (const x of FUNNELS) {
    add('funnel', rect(x - 26, 262, x + 26, 432, FUNNEL_RAKE), dazzle, 1)
    add('funnel cap', rect(x - 26 - FUNNEL_RAKE * 0.84, 405, x + 26 - FUNNEL_RAKE * 0.84, 432, FUNNEL_RAKE * 0.16), ink, 1)
  }

  // Deck houses, lowest last so each one hides the foot of the one above.
  add('boat deck', rect(250, 240, 742, 278), dazzle, 0.7)
  add('bridge', rect(712, 200, 786, 318, 6), dazzle, 0.6)
  add('bridge front', [
    [786, 200],
    [800, 196],
    [792, 312],
    [780, 318],
  ], ink, 0.6)
  add('bridge glass', rect(700, 288, 794, 310, 2), ink, 0.5)
  add('upper promenade', rect(206, 206, 776, 246), ink, 0.5)
  add('promenade', rect(168, 150, 812, 208), white, 0.35)

  // Lifeboats, hung over the upper promenade.
  for (let i = 0; i < 12; i++) {
    const x = 262 + i * 37
    add('lifeboat', [
      [x, 268],
      [x + 5, 256],
      [x + 24, 256],
      [x + 30, 268],
    ], white, 0.45)
  }

  add('far bow', farBow(), ink, -0.1)
  add('hull', hullOutline(), dazzle, 0)
  add('stem', stemLine(), white, 0)
  return parts
}

export function shipRopes(): Rope[] {
  const fore: Point = [822, 442]
  const aft: Point = [130, 418]
  return [
    // Masts.
    { a: [846, 190], b: fore, width: 4.2, depth: 0.5 },
    { a: [150, 170], b: aft, width: 4.2, depth: 0.5 },
    // Stays and aerials.
    { a: fore, b: [1000, 252], width: 1.1, depth: 0.3 },
    { a: fore, b: aft, width: 1.0, depth: 0.5 },
    { a: [824, 420], b: [131, 398], width: 1.0, depth: 0.5 },
    { a: aft, b: [-4, 200], width: 1.0, depth: 0.3 },
    { a: [829, 384], b: [772, 316], width: 1.0, depth: 0.5 },
    { a: [829, 384], b: [806, 210], width: 1.0, depth: 0.3 },
    { a: [829, 384], b: [866, 222], width: 1.0, depth: 0.3 },
    { a: [829, 384], b: [888, 226], width: 1.0, depth: 0.3 },
    { a: [135, 366], b: [176, 208], width: 1.0, depth: 0.3 },
    { a: [135, 366], b: [112, 190], width: 1.0, depth: 0.3 },
  ]
}

/**
 * One window is one place in the lifeboats, so the count is the ship's capacity.
 * Order matters: places fill from the stern-side promenade forward, and the
 * captain's window is always last in the list.
 */
export function shipWindows(): Window[] {
  const out: Window[] = []
  const row = (x0: number, x1: number, step: number, y: number, w: number, h: number, round: boolean, depth: number) => {
    for (let x = x0; x <= x1 + 0.01; x += step) out.push({ x, y, w, h, round, depth, captain: false })
  }
  row(184, 798, 13, 178, 3.4, 7, false, 0.35)
  row(220, 690, 13, 226, 3.4, 6, false, 0.5)
  row(150, 850, 16, 122, 3.4, 3.4, true, 0)
  row(136, 880, 16, 92, 3.4, 3.4, true, 0)
  row(130, 900, 18, 62, 3.2, 3.2, true, 0)
  row(714, 760, 14, 299, 4.4, 6, false, 0.5)
  out.push({ x: 780, y: 299, w: 7.5, h: 7.5, round: false, depth: 0.5, captain: true })
  return out
}

export interface Mesh {
  /** x, y, depth, paint (-1 = dazzle) per vertex. */
  data: Float32Array
  count: number
}

/** Triangulate parts into one draw call, in painter's order. */
export function buildMesh(parts: Part[]): Mesh {
  const data: number[] = []
  for (const part of parts) {
    const flat = part.outline.flat()
    const paint = part.skin.kind === 'dazzle' ? -1 : part.skin.paint
    for (const i of earcut(flat)) data.push(flat[i * 2]!, flat[i * 2 + 1]!, part.depth, paint)
  }
  return { data: new Float32Array(data), count: data.length / 4 }
}
