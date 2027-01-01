import { afterEach, describe, expect, it, vi } from 'vitest'
import { LIGHT_STRIDE, TONE } from './renderer'
import { shipWindows } from './ship'

const ADDRESS = 'Fixture1111111111111111111111111111111111111'

/** A WebGL 2 context that accepts every call and, like a real one, creates nothing while lost. */
function fakeGl() {
  const calls: { name: string; args: unknown[] }[] = []
  const state = { lost: false }
  const answer = (name: string) => {
    if (name === 'isContextLost') return state.lost
    if (name === 'getShaderParameter' || name === 'getProgramParameter') return true
    if (name === 'getExtension') return null
    return name.startsWith('create') && state.lost ? null : {}
  }
  const gl = new Proxy(
    {},
    {
      get: (_, name: string) =>
        /^[A-Z0-9_]+$/.test(name)
          ? name
          : (...args: unknown[]) => {
              calls.push({ name, args })
              return answer(name)
            },
    },
  )
  return { gl, calls, state, count: (name: string) => calls.filter((c) => c.name === name).length }
}

function fake2d() {
  const calls: string[] = []
  const ctx = new Proxy(
    {},
    {
      get: (_, name: string) => {
        if (name === 'measureText') return () => ({ width: 100 })
        return () => calls.push(name)
      },
      set: () => true,
    },
  )
  return { ctx, calls }
}

function fakeCanvas(webgl2: object | null) {
  const flat = fake2d()
  const listeners = new Map<string, (event: { preventDefault: () => void }) => void>()
  const canvas = {
    width: 300,
    height: 150,
    getContext: (kind: string) => (kind === '2d' ? flat.ctx : webgl2),
    addEventListener: (type: string, listener: (event: { preventDefault: () => void }) => void) => listeners.set(type, listener),
  }
  return { canvas, element: canvas as unknown as HTMLCanvasElement, calls: flat.calls, listeners }
}

/** A fresh copy of the module, as on a new page, in a browser with or without WebGL 2. */
async function openPage(webgl2: object | null) {
  vi.resetModules()
  const made: ReturnType<typeof fakeCanvas>[] = []
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = fakeCanvas(webgl2)
      made.push(canvas)
      return canvas.canvas
    },
  })
  return { still: await import('./still'), made }
}

type Still = typeof import('./still')

const size = { width: 320, height: 120, dpr: 2 }
const paintAll = (still: Still, target: HTMLCanvasElement) => {
  still.paintShip(target, { address: ADDRESS, ...size, fill: 0.5, mark: true })
  still.paintScene(target, { address: ADDRESS, ...size, lock: 0.5, phase: 0.2, fill: 0.5, night: 0.4 })
  still.paintField(target, { address: ADDRESS, ...size })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('still pictures', () => {
  it('can be imported and asked for on the server, where there is no window', async () => {
    vi.resetModules()
    expect(typeof window).toBe('undefined')
    expect(typeof document).toBe('undefined')
    const still = await import('./still')
    const target = fakeCanvas(null)
    expect(still.canPaint()).toBe(false)
    expect(() => paintAll(still, target.element)).not.toThrow()
    expect(target.calls).toEqual([])
  })

  it('leaves the picture out, without an error, where WebGL 2 is missing', async () => {
    const { still } = await openPage(null)
    const target = fakeCanvas(null)
    expect(still.canPaint()).toBe(false)
    expect(() => paintAll(still, target.element)).not.toThrow()
    expect(target.calls).toEqual([])
    expect([target.canvas.width, target.canvas.height]).toEqual([300, 150])
  })

  it('paints every picture on one shared context and copies it out', async () => {
    const webgl = fakeGl()
    const { still, made } = await openPage(webgl.gl)
    const first = fakeCanvas(null)
    const second = fakeCanvas(null)
    paintAll(still, first.element)
    const programs = webgl.count('createProgram')
    paintAll(still, second.element)
    expect([first.canvas.width, first.canvas.height]).toEqual([640, 240])
    expect(first.calls.filter((c) => c === 'drawImage')).toHaveLength(3)
    expect(second.calls.filter((c) => c === 'drawImage')).toHaveLength(3)
    expect(webgl.count('createProgram')).toBe(programs)
    expect(made.filter((c) => c.listeners.size > 0)).toHaveLength(1)
  })

  it('survives a lost context and rebuilds when it comes back', async () => {
    const webgl = fakeGl()
    const { still, made } = await openPage(webgl.gl)
    const target = fakeCanvas(null)
    expect(still.canPaint()).toBe(true)
    const { listeners } = made[0]!
    const programs = webgl.count('createProgram')

    const preventDefault = vi.fn()
    webgl.state.lost = true
    listeners.get('webglcontextlost')!({ preventDefault })
    // Without this the browser never gives the context back.
    expect(preventDefault).toHaveBeenCalled()
    expect(() => paintAll(still, target.element)).not.toThrow()

    webgl.state.lost = false
    listeners.get('webglcontextrestored')!({ preventDefault })
    expect(webgl.count('createProgram')).toBe(programs * 2)
    expect(() => paintAll(still, target.element)).not.toThrow()
  })

  it('lights the share of windows it was told to, and marks the visitor and a captain who left', async () => {
    const webgl = fakeGl()
    const { still } = await openPage(webgl.gl)
    const windows = shipWindows()
    const lamps = (aboard: { you?: boolean; forsaken?: boolean }) => {
      webgl.calls.length = 0
      still.paintScene(fakeCanvas(null).element, { address: ADDRESS, ...size, lock: 1, phase: 0, fill: 0.5, night: 1, ...aboard })
      const data = webgl.calls
        .filter((c) => c.name === 'bufferData' || c.name === 'bufferSubData')
        .flatMap((c) => c.args.filter((a): a is Float32Array => a instanceof Float32Array))
        .find((a) => a.length === windows.length * LIGHT_STRIDE)!
      return windows.map((_, i) => ({ tone: data[i * LIGHT_STRIDE + 7], lit: data[i * LIGHT_STRIDE + 8] === 1 }))
    }
    const half = Math.round(0.5 * (windows.length - 1))

    const crowd = lamps({})
    expect(crowd.filter((w) => w.lit && w.tone === TONE.lamp)).toHaveLength(half)
    expect(crowd.at(-1)).toEqual({ tone: TONE.captain, lit: true })

    const gone = lamps({ you: true, forsaken: true })
    expect(gone.filter((w) => w.tone === TONE.you && w.lit)).toHaveLength(1)
    expect(gone.at(-1)).toEqual({ tone: TONE.captain, lit: false })
  })
})
