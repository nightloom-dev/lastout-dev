import { describe, expect, it } from 'vitest'
import { Crew, nearest, type CrewState } from './crew'
import { between, see } from '../../../shared/dazzle/engine/lens'
import { LAMP, PANE_STRIDE } from '../../../shared/dazzle/engine/solid-renderer'
import { buildSolid, SOLID_STRIDE, STACK, type Vec3 } from '../../../shared/dazzle/engine/solid'
import { bowView, bridgeView, EYES, isTall, sideView, sunOf, wallView, WAYS, type Room } from './views'

const { data } = buildSolid()
const hull: Vec3[] = []
for (let i = 0; i < data.length; i += SOLID_STRIDE) hull.push([data[i]!, data[i + 1]!, data[i + 2]!])

/** The layout of the landing page: words on the left of a wide screen, under the ship on a tall one. */
function roomOf(width: number, height: number): Room {
  const gutter = Math.min(40, Math.max(16, width * 0.028))
  const right = gutter + Math.min(680, Math.max(380, width * 0.385))
  const words = Math.min(height * 0.5, 390)
  return width < height * 0.95 ? { width, height, copy: { top: height - words, right: width } } : { width, height, copy: { top: height * 0.3, right } }
}

const SCREENS: [width: number, height: number][] = [
  [320, 568], [360, 740], [390, 664], [390, 844], [430, 932], [768, 1024], [820, 1180],
  [844, 390], [1024, 768], [1200, 750], [1280, 640], [1366, 768], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440],
]

describe('the bow on the front page', () => {
  for (const [width, height] of SCREENS) {
    it(`keeps clear of the words at ${width} by ${height}`, () => {
      const room = roomOf(width, height)
      const lens = bowView(room)
      const seen = hull.map((p) => see(lens, p))
      expect(Math.min(...seen.map((s) => s.depth))).toBeGreaterThan(0)
      const [left, right, top] = [Math.min(...seen.map((s) => s.x)), Math.max(...seen.map((s) => s.x)), Math.min(...seen.map((s) => s.y))]
      if (isTall(room)) {
        expect(left).toBeGreaterThanOrEqual(0)
        expect(lens.horizon).toBeLessThan(room.copy.top)
        expect(top).toBeGreaterThan(20)
      } else {
        expect(left).toBeGreaterThan(room.copy.right)
        const [x, , r] = sunOf(room)
        expect(x - r).toBeGreaterThan(room.copy.right)
      }
      // The stem and most of the hull are always in the picture.
      expect(left + (right - left) * 0.6).toBeLessThan(width)
    })
  }
})

describe('the side of the ship, where the clock is', () => {
  for (const [width, height] of SCREENS) {
    it(`leaves the digits their sky at ${width} by ${height}`, () => {
      const room = roomOf(width, height)
      for (const sky of [0, height * 0.3, height * 0.46]) {
        const lens = sideView(room, sky)
        expect(see(lens, STACK).y).toBeGreaterThanOrEqual(sky - 0.01)
        // Room for a reflection and for the boats.
        expect(lens.horizon).toBeLessThanOrEqual(height * 0.84 + 0.01)
        expect(see(lens, [960, 200, 0]).x).toBeGreaterThan(0)
      }
    })
  }
})

describe('the camera', () => {
  const room = roomOf(1440, 900)
  const [bow, , side, bridge] = [bowView(room), wallView(room), sideView(room), bridgeView(room)]

  it('starts where one view is and ends where the next one is', () => {
    expect(between(bow, side, 0)).toEqual(bow)
    expect(between(bow, side, 1)).toEqual(side)
  })

  it('never has the ship behind it on the way from one to the other', () => {
    for (const [a, b] of [[side, bridge], [bridge, bow], [side, bow]] as const) {
      for (let t = 0; t <= 1; t += 0.05) {
        const lens = between(a, b, t)
        const spot = see(lens, [740, 300, 0])
        expect(spot.depth).toBeGreaterThan(100)
      }
    }
  })
})

describe('the crew', () => {
  const crew = new Crew('a ship')
  const at = (gone: number, over: Partial<CrewState> = {}) => {
    crew.update({ gone, captain: true, you: true, vote: 0, time: 0, heading: 1, ...over })
    const rows = Array.from({ length: crew.count }, (_, i) => Array.from(crew.data.slice(i * PANE_STRIDE, (i + 1) * PANE_STRIDE)))
    return { windows: rows.slice(0, crew.windows), water: rows.slice(crew.windows) }
  }
  const lit = (rows: number[][]) => rows.filter((r) => r[9] === 1)
  const boats = (rows: number[][]) => rows.filter((r) => r[7] === 1)

  it('is all aboard before the horn', () => {
    const { windows, water } = at(0)
    expect(lit(windows)).toHaveLength(crew.aboard)
    expect(water).toHaveLength(0)
  })

  it('loses nobody: a dark window is a boat', () => {
    for (let gone = 0; gone <= 1; gone += 0.04) {
      const { windows, water } = at(gone)
      expect(lit(windows).length + boats(water).length).toBe(crew.aboard)
    }
  })

  it('lets the visitor go first and the captain last', () => {
    const tones = (gone: number) => lit(at(gone).windows).map((r) => r[8])
    expect(tones(0)).toContain(LAMP.you)
    expect(tones(0.045)).not.toContain(LAMP.you)
    expect(tones(0.045)).toHaveLength(crew.aboard - 1)
    expect(tones(1)).toEqual([LAMP.captain])
    expect(lit(at(1, { captain: false }).windows)).toHaveLength(0)
  })

  it('comes back aboard when time runs backwards', () => {
    const before = at(0.3)
    at(0.9)
    expect(at(0.3)).toEqual(before)
  })

  it('has the visitor back first, with the window their vote has lit', () => {
    const { windows, water } = at(1, { captain: false, vote: 0.5 })
    expect(lit(windows).map((r) => r[8])).toEqual([LAMP.you])
    expect(boats(water)).toHaveLength(crew.aboard - 2)
    expect(boats(water).map((r) => r[8])).not.toContain(LAMP.you)
    // It flares up, then it is a window like before.
    const size = (vote: number) => lit(at(1, { captain: false, vote }).windows)[0]![10]!
    expect(size(0.5)).toBeGreaterThan(size(1))
    expect(size(1)).toBeCloseTo(lit(at(0).windows).find((r) => r[8] === LAMP.you)![10]!)
  })

  it('never rows right under a camera, standing or moving', () => {
    for (const [x, , z] of at(1).water) {
      for (const [ex, , ez] of EYES) expect(Math.hypot(x! - ex, z! - ez)).toBeGreaterThan(280)
      for (const [from, to] of WAYS) expect(nearest(from, to, x!, z!)).toBeGreaterThan(170)
    }
  })
})
