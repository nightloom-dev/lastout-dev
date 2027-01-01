import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listening } from './canvas.fixture'
import type { Scene } from './scene'
import { Stage, type Room } from './stage'

const MINUTE = 60_000
const START = new Date(2026, 11, 31, 12, 0).getTime()
const room: Room = { width: 900, height: 600, box: { x0: 0, x1: 500, top: 300, bottom: 500, step: 5 }, phone: false, crew: true, over: 0, sky: 40 }

const scene: Scene = {
  address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
  candles: Array.from({ length: 150 }, (_, i) => ({ t: START + i * MINUTE, o: 10, h: 12, l: 9, c: 11 })),
  frame: MINUTE,
  paid: 10,
  you: null,
  openedAt: START + 100 * MINUTE,
  autoHornAt: START + 600 * MINUTE,
  seats: [],
  hornAt: null,
  headstart: 60,
  end: null,
}

/** A stage on canvases that cannot draw in 3D, as in a browser without WebGL. */
function stageOf(shown: Scene, still = false) {
  const { ctx, said } = listening()
  const canvas = () => ({ getContext: (kind: string) => (kind === '2d' ? ctx : null), style: {} }) as unknown as HTMLCanvasElement
  const styles = new Map<string, string>()
  const host = { style: { setProperty: (name: string, value: string) => styles.set(name, value) } } as unknown as HTMLElement
  const ship = canvas()
  const stage = new Stage(ship, canvas(), host, { slam: () => {}, dark: () => {} }, still)
  stage.paused = true
  stage.layout(room)
  stage.show({ scene: shown, me: null, now: () => START + 150 * MINUTE }, false)
  return { stage, ship, said, styles }
}

/** A running stage with reduced motion that has rested long enough to stop painting. Frames are run by hand. */
function resting() {
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run))
  vi.stubGlobal('cancelAnimationFrame', () => {})
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    disconnect() {}
  })
  const made = stageOf(scene, true)
  made.stage.paused = false
  made.stage.start()
  let at = performance.now()
  const run = (count: number) => {
    for (let i = 0; i < count; i++) frames.shift()!((at += 20))
  }
  run(60)
  made.said.length = 0
  run(10)
  expect(made.said).toEqual([])
  return { ...made, run }
}

describe('the stage of a voyage', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 })
    vi.stubGlobal('document', { fonts: { check: () => true } })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows as many of the latest candles as the box holds, and reads them under the pointer', async () => {
    const { stage, said } = stageOf(scene)
    await stage.advance(0.1)
    expect(stage.readable).toEqual({ from: 0, step: 5, count: 100 })
    expect(stage.read(499)).toMatchObject({ candle: scene.candles.at(-1), gain: expect.closeTo(0.1) })
    // Nothing is gained or lost on a candle that closed before the lock.
    expect(stage.read(1)).toMatchObject({ candle: scene.candles[50], gain: null })
    expect(said.some((text) => text.startsWith('Locked'))).toBe(true)
  })

  it('draws no wake and reads nothing without candles', async () => {
    const { stage, said, styles } = stageOf({ ...scene, candles: [] })
    await stage.advance(0.1)
    expect(said).toEqual([])
    expect(stage.read(250)).toBeNull()
    expect(styles.get('--now')).toBe('401.0px')
  })

  it('draws the wake again when the same voyage brings new data', async () => {
    const seat = { wallet: 'crew', places: 1, at: START + 110 * MINUTE }
    const { stage, said } = stageOf({ ...scene, seats: [seat] })
    await stage.advance(2)
    said.length = 0
    await stage.advance(0.1)
    expect(said).toEqual([])
    stage.show({ scene: { ...scene, seats: [{ ...seat, out: { at: START + 140 * MINUTE } }] }, me: null, now: () => START + 150 * MINUTE }, false)
    await stage.advance(0.1)
    expect(said.some((text) => text.startsWith('Locked'))).toBe(true)
  })

  it('paints a frame for new data when motion is reduced', () => {
    const { stage, said, run } = resting()
    stage.show({ scene: { ...scene, hornAt: START + 150 * MINUTE }, me: null, now: () => START + 150 * MINUTE }, false)
    run(1)
    expect(said.length).toBeGreaterThan(0)
    stage.dispose()
  })

  it('draws and removes the line under the pointer when motion is reduced', () => {
    const { stage, said, run } = resting()
    stage.read(499)
    run(1)
    expect(said.length).toBeGreaterThan(0)
    run(60)
    said.length = 0
    stage.read(null)
    run(1)
    expect(said.length).toBeGreaterThan(0)
    stage.dispose()
  })

  it('paints the night when motion is reduced', async () => {
    const { stage, ship, run } = resting()
    const day = ship.style.clipPath
    await stage.nightfall()
    run(1)
    expect(ship.style.clipPath).not.toBe(day)
    stage.dispose()
  })

  it('counts no gain when what the captain paid is not known', async () => {
    const { stage } = stageOf({ ...scene, paid: null })
    await stage.advance(0.1)
    expect(stage.read(499)).toMatchObject({ candle: scene.candles.at(-1), gain: null })
  })
})
