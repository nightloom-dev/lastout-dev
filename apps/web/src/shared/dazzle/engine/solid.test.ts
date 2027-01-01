import { describe, expect, it } from 'vitest'
import { breadth, buildSolid, leavingOrder, solidLines, solidPanes, SOLID_STRIDE, STACK, type Vec3 } from './solid'

const solid = buildSolid()
const vertices = Array.from({ length: solid.data.length / SOLID_STRIDE }, (_, i) =>
  Array.from(solid.data.subarray(i * SOLID_STRIDE, (i + 1) * SOLID_STRIDE)),
)
const side = ([from, count]: [number, number]) => vertices.slice(from, from + count)

describe('the ship with a far side', () => {
  it('has two sides of whole triangles that mirror each other and share the buffer', () => {
    expect(vertices.length % 3).toBe(0)
    expect(solid.data.every(Number.isFinite)).toBe(true)
    expect(solid.starboard[0]).toBe(0)
    expect(solid.port).toEqual([solid.starboard[1], solid.starboard[1]])
    expect(solid.starboard[1] + solid.port[1]).toBe(vertices.length)
    const mirrored = side(solid.starboard).map(([x, y, z, ...skin]) => [x, y, -z! || 0, ...skin])
    expect(side(solid.port).map(([x, y, z, ...skin]) => [x, y, z || 0, ...skin])).toEqual(mirrored)
  })

  it('is closed at the bow and wide amidships', () => {
    expect(breadth(1010, 100)).toBe(0)
    expect(breadth(500, 150)).toBeGreaterThan(90)
    // The flare: narrower at the water than higher up.
    expect(breadth(850, 10)).toBeLessThan(breadth(850, 180))
  })

  it('has nothing but the foremast above the top of the first funnel', () => {
    expect(Math.max(...vertices.map((v) => v[1]!))).toBe(STACK[1])
    const higher = solidLines().flatMap((l): Vec3[] => [l.a, l.b]).filter((p) => p[1] > STACK[1])
    expect(higher.map((p) => p[0])).toEqual([822, 822, 822])
  })
})

describe('the windows and the order of leaving', () => {
  it("has unit directions along the walls and keeps the captain's for last, on the port side", () => {
    const panes = solidPanes()
    for (const p of panes) expect(Math.hypot(...p.along)).toBeCloseTo(1)
    expect(panes.filter((p) => p.captain)).toEqual([panes.at(-1)])
    expect(panes.at(-1)!.hand).toBe(-1)
  })

  it('names every place once, the same way for the same seed', () => {
    const order = leavingOrder('a ship', 50)
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 50 }, (_, i) => i))
    expect(leavingOrder('a ship', 50)).toEqual(order)
    expect(leavingOrder('another ship', 50)).not.toEqual(order)
  })
})
