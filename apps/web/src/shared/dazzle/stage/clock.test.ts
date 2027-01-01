import { afterEach, describe, expect, it, vi } from 'vitest'
import { Pace, Waits } from './clock'

afterEach(() => vi.unstubAllGlobals())

describe('the frame clock', () => {
  it('draws fewer pixels on a slow machine, and not because a tab was away', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 })
    const pace = new Pace()
    pace.keep(5000)
    for (let i = 0; i < 100; i++) pace.keep(16)
    expect(pace.dprFor(800, 600)).toBe(2)
    for (let i = 0; i < 100; i++) pace.keep(50)
    expect(pace.dprFor(800, 600)).toBeLessThan(2)
  })

  it('lets a waiting step go when its moment has come, and only once', async () => {
    const waits = new Waits()
    const done = vi.fn()
    void waits.until(100).then(done)
    waits.run(99)
    await Promise.resolve()
    expect(done).not.toHaveBeenCalled()
    waits.run(100)
    waits.run(200)
    await Promise.resolve()
    expect(done).toHaveBeenCalledTimes(1)
  })
})
