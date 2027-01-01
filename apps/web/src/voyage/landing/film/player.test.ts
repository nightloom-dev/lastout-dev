import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HEADSTART, HORN, type Act } from './cues'
import { Film, type FilmEvents, type Plan } from './film'

const H = 800

/** A small page: one screen for the bow, then the queue, the card, the horn and the vote. */
const PLAN: Plan = {
  width: 1200,
  height: H,
  copy: { top: 240, right: 500 },
  hero: { top: 0, height: H },
  order: { top: H, height: 2 * H },
  card: { top: 3 * H, height: 2 * H },
  horn: { top: 5 * H, height: 2 * H },
  ballot: { top: 7 * H, height: H },
  plastic: { x: 400, y: 200, width: 400, height: 250 },
  sky: 300,
  stand: { top: 240, right: 500 },
  lamp: [500, 600],
}

/** No WebGL here: the film plays all the same, only the words change. */
const canvas = { getContext: () => null } as unknown as HTMLCanvasElement

function film() {
  const acts: Act[] = []
  const clock: number[] = []
  const on: FilmEvents = {
    entered: vi.fn(),
    slam: vi.fn(),
    order: vi.fn(),
    card: vi.fn(),
    dark: vi.fn(),
    clock: (says) => clock.push(says),
    act: (act) => acts.push(act),
  }
  const it = new Film(canvas, 'a ship', on, false)
  it.layout(PLAN)
  return { it, on, acts, clock }
}

describe('the film on a screen that cannot draw it', () => {
  const screen = { scrollY: 0, devicePixelRatio: 1 }
  let frame: (now: number) => void = () => {}

  beforeEach(() => {
    vi.useFakeTimers()
    screen.scrollY = 0
    vi.stubGlobal('window', screen)
    vi.stubGlobal('requestAnimationFrame', (next: (now: number) => void) => {
      frame = next
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('has nothing to enter or to refuse with, and says so at once', async () => {
    const { it: player, on } = film()
    expect(player.canDraw).toBe(false)
    await player.enter(Promise.resolve())
    await player.refuse()
    expect(on.entered).toHaveBeenCalledOnce()
    expect(on.slam).toHaveBeenCalledOnce()
  })

  it('plays the horn through on time moved by hand', async () => {
    const { it: player, acts, clock } = film()
    screen.scrollY = PLAN.horn.top
    player.paused = true
    await player.advance(HORN.out + 1)
    expect(acts).toEqual(['day', 'dusk', 'headstart', 'alone', 'out'])
    expect(clock[0]).toBe(HEADSTART)
    expect(clock.at(-1)).toBe(0)
  })

  it('lets no time pass while it is paused', () => {
    const { it: player, acts } = film()
    screen.scrollY = PLAN.horn.top
    player.start()
    player.paused = true
    for (let i = 1; i <= 600; i++) frame(performance.now() + i * 100)
    expect(acts).toEqual([])
    player.paused = false
    for (let i = 601; i <= 700; i++) frame(performance.now() + i * 100)
    expect(acts).toContain('dusk')
    player.dispose()
  })
})
