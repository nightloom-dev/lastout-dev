import { describe, expect, it } from 'vitest'
import { between, see, type Lens } from './lens'

const ahead: Lens = { eye: [2000, 50, 0], heading: 0, focal: 1000, cx: 700, horizon: 500 }
const abeam: Lens = { eye: [500, 150, 900], heading: -Math.PI / 2, focal: 4000, cx: 600, horizon: 700 }

describe('the camera', () => {
  it('puts a point at eye height on the horizon and shrinks it with distance', () => {
    // Heading zero looks from dead ahead, towards the stern.
    const near = see(ahead, [1000, 50, 0])
    expect(near).toEqual({ x: 700, y: 500, scale: 1, depth: 1000 })
    expect(see(ahead, [0, 150, 0])).toMatchObject({ y: 450, scale: 0.5, depth: 2000 })
    expect(see(ahead, [1000, 50, 100]).x).not.toBe(near.x)
    expect(see(ahead, [2100, 50, 0]).depth).toBeLessThan(0)
  })

  it('starts where one view is and ends where the next one is', () => {
    expect(between(ahead, abeam, 0)).toEqual(ahead)
    expect(between(ahead, abeam, 1)).toEqual(abeam)
  })

  it('zooms at an even pace and moves the rest in a straight line', () => {
    const half = between(ahead, abeam, 0.5)
    expect(half.focal).toBeCloseTo(2000)
    expect(half.eye).toEqual([1250, 100, 450])
    expect(half).toMatchObject({ heading: -Math.PI / 4, cx: 650, horizon: 600 })
  })
})
