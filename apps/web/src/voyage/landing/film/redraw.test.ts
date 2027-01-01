import { afterEach, describe, expect, it, vi } from 'vitest'
import { Film, type Plan } from './film'

// There is no graphics card here. Only the number of frames asked of it matters.
const drawn = vi.hoisted(() => vi.fn())
vi.mock('../../../shared/dazzle/engine/solid-renderer', async (original) => ({
  ...(await original<object>()),
  FilmRenderer: class {
    draw = drawn
    setName() {}
    setPanes() {}
    dispose() {}
  },
}))

const plan: Plan = {
  width: 1440,
  height: 900,
  copy: { top: 270, right: 600 },
  hero: { top: 0, height: 900 },
  order: { top: 900, height: 900 },
  card: { top: 9000, height: 900 },
  horn: { top: 1800, height: 1800 },
  ballot: { top: 3600, height: 900 },
  plastic: { x: 0, y: 0, width: 1, height: 1 },
  sky: 300,
  stand: { top: 270, right: 600 },
  lamp: [500, 600],
}

describe('a still film', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('paints the day of a vote although nothing on the screen has moved', () => {
    let next: FrameRequestCallback = () => undefined
    let now = 0
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => ((next = frame), 1))
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    vi.stubGlobal('window', { scrollY: plan.ballot.top })
    const run = (frames: number) => {
      for (let i = 0; i < frames; i++) next((now += 16))
    }
    const quiet = () => undefined
    const events = { entered: quiet, slam: quiet, order: quiet, card: quiet, dark: quiet, clock: quiet, act: quiet }
    const film = new Film({ addEventListener: quiet } as unknown as HTMLCanvasElement, 'a ship', events, true)
    vi.spyOn(performance, 'now').mockReturnValue(0)
    film.layout(plan)
    film.start()
    run(100)
    drawn.mockClear()
    run(10)
    expect(drawn).not.toHaveBeenCalled()

    film.setVoted(true)
    run(1)
    expect(drawn).toHaveBeenCalled()
    film.dispose()
  })
})
