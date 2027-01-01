/**
 * Address in, paint scheme out.
 *
 * A scheme is a set of cuts that divide the hull into zones, and a stripe field
 * for every zone. All fields reduce to one number per point (how many stripes
 * along are we?), which is what lets the renderer open and close any scheme by
 * changing stripe thickness alone.
 */
import { rngFrom, type Rng } from './random'

export const FIELD = { linear: 0, chevron: 1, arcs: 2, rays: 3, stair: 4, wave: 5 } as const
export type FieldName = keyof typeof FIELD

export const SCHOOLS = ['splinter', 'arc', 'rays', 'chevron', 'stair', 'wave'] as const
export type School = (typeof SCHOOLS)[number]

/** Starboard is the side with the bow to the right. Real dazzle plans never matched the two. */
export type Side = 'starboard' | 'port'

export interface Zone {
  field: FieldName
  /** Direction across the stripes, radians. */
  angle: number
  /** Ship units per stripe pair. Radians per pair for rays. */
  period: number
  /** Share of each pair covered by paint a. 1 = solid. */
  duty: number
  /** Change of duty per ship unit along the hull. Makes stripes swell and thin. */
  taper: number
  a: number
  b: number
  /** Whole number, so a full turn of the phase always lands back on the scheme. */
  drift: number
  ox: number
  oy: number
  e1: number
  e2: number
}

/** A boundary: x = at + slope * (y - 90) + bend * (y - 90)^2 */
export interface Cut {
  at: number
  slope: number
  bend: number
  wobble: number
}

/** A stroke across several zones. Inside it the two paints trade places. */
export interface Band {
  x: number
  y: number
  angle: number
  half: number
  bend: number
  shift: number
}

export interface Pattern {
  address: string
  side: Side
  school: School
  cuts: Cut[]
  zones: Zone[]
  bands: Band[]
}

export const MAX_CUTS = 8
export const MAX_ZONES = MAX_CUTS + 1
export const MAX_BANDS = 3
/** Stripes a zone may take per turn of the phase. */
export const MAX_DRIFT = 2

const INK = 0
const WHITE = 1
const BLUE = 2
const PINK = 3
const BLUSH = 4

type Pair = [number, number]
const LOUD: Pair[] = [
  [INK, WHITE],
  [INK, WHITE],
  [INK, BLUSH],
]
const COOL: Pair[] = [
  [BLUE, WHITE],
  [BLUE, BLUSH],
  [INK, BLUE],
]
const WARM: Pair[] = [
  [INK, PINK],
  [PINK, WHITE],
  [BLUE, PINK],
]

/** Loud, cool, loud, warm: contrast never drops for two zones in a row. */
function paintSequence(rng: Rng, n: number): Pair[] {
  const out: Pair[] = []
  let coolNext = rng.chance(0.5)
  for (let i = 0; i < n; i++) {
    let pair: Pair
    if (i % 2 === 0) pair = rng.pick(LOUD)
    else {
      pair = rng.pick(coolNext ? COOL : WARM)
      coolNext = !coolNext
    }
    out.push(rng.chance(0.35) ? [pair[1], pair[0]] : pair)
  }
  return out
}

const deg = (d: number) => (d * Math.PI) / 180

function cutsFor(rng: Rng, school: School): Cut[] {
  const count = { splinter: 7, arc: 4, rays: 5, chevron: 5, stair: 6, wave: 4 }[school] - rng.int(0, 1)
  const curved = school === 'arc' || school === 'wave'
  const cuts: Cut[] = []
  let lean = rng.sign()
  for (let i = 0; i < count; i++) {
    // Zones shorten toward the stern so perspective does not swallow them.
    const u = (i + 0.7 + rng.range(-0.22, 0.22)) / (count + 0.4)
    const at = 40 + 960 * Math.pow(u, 0.92)
    cuts.push({
      at,
      slope: lean * rng.range(curved ? 0.2 : 0.45, curved ? 0.9 : 1.7),
      bend: curved ? rng.sign() * rng.range(0.0016, 0.0042) : 0,
      wobble: rng.range(0, Math.PI * 2),
    })
    lean = rng.chance(0.78) ? ((-lean) as 1 | -1) : lean
  }
  return cuts
}

function zoneFor(rng: Rng, school: School, index: number, count: number, mid: number, pair: Pair): Zone {
  const signature: FieldName = {
    splinter: 'linear',
    arc: 'arcs',
    rays: 'rays',
    chevron: 'chevron',
    stair: 'stair',
    wave: 'wave',
  }[school] as FieldName
  const field: FieldName = rng.chance(school === 'splinter' ? 1 : 0.68) ? signature : 'linear'
  const zone: Zone = {
    field,
    angle: deg(rng.pick([-64, -48, -32, -14, 14, 32, 48, 64, 90])),
    period: rng.range(26, 46),
    duty: rng.range(0.42, 0.58),
    taper: rng.chance(0.4) ? rng.sign() * rng.range(0.0012, 0.0026) : 0,
    a: pair[0],
    b: pair[1],
    drift: rng.sign() * rng.int(1, MAX_DRIFT),
    ox: mid,
    oy: 80,
    e1: 0,
    e2: 0,
  }
  // One or two zones per ship stay solid. Without rest the eye gives up.
  const restful = school === 'splinter' ? 0.24 : 0.16
  if (index > 0 && index < count - 1 && rng.chance(restful)) {
    zone.field = 'linear'
    zone.duty = 1
    zone.taper = 0
    zone.period = 120
    return zone
  }
  switch (zone.field) {
    case 'chevron':
      zone.angle = deg(rng.sign() * rng.range(30, 52))
      zone.oy = rng.range(60, 130)
      zone.period = rng.range(34, 52)
      break
    case 'arcs':
      zone.ox = mid + rng.range(-150, 150)
      zone.oy = rng.pick([-60, -20, 230, 300]) + rng.range(-20, 20)
      zone.period = rng.range(28, 44)
      break
    case 'rays':
      zone.ox = mid + rng.pick([-1, 1]) * rng.range(90, 190)
      zone.oy = rng.pick([-30, -10, 210, 260])
      zone.period = deg(rng.range(11, 19))
      zone.taper = 0
      break
    case 'stair':
      zone.period = rng.range(36, 58)
      zone.e1 = rng.range(26, 46)
      zone.e2 = rng.pick([0.5, 0.25, -0.25, 0.33])
      break
    case 'wave':
      zone.period = rng.range(30, 46)
      zone.e1 = rng.range(22, 44)
      zone.e2 = rng.range(38, 72)
      break
  }
  return zone
}

export function patternFrom(address: string, side: Side = 'starboard'): Pattern {
  const rng = rngFrom(`${address}/${side}`)
  // The school belongs to the ship, so both sides share a hand but not a drawing.
  const school = rngFrom(address).pick(SCHOOLS)
  const cuts = cutsFor(rng, school)
  const count = cuts.length + 1
  const pairs = paintSequence(rng, count)
  const zones = pairs.map((pair, i) => {
    const from = i === 0 ? 0 : cuts[i - 1]!.at
    const to = i === count - 1 ? 1000 : cuts[i]!.at
    return zoneFor(rng, school, i, count, (from + to) / 2, pair)
  })
  const bands: Band[] = []
  const strokes = rng.int(1, 2)
  for (let i = 0; i < strokes; i++) {
    bands.push({
      x: rng.range(180, 860),
      y: rng.range(60, 140),
      angle: deg(rng.sign() * rng.range(14, 40) + 90),
      half: rng.range(13, 28),
      bend: rng.chance(0.4) ? rng.sign() * rng.range(0.0004, 0.0012) : 0,
      shift: rng.pick([0.5, 0.5, 0.25]),
    })
  }
  return { address, side, school, cuts, zones, bands }
}

/** Four characters painted on the bow. Read straight from the address. */
export function pennant(address: string): string {
  return address.slice(0, 4).toUpperCase()
}
