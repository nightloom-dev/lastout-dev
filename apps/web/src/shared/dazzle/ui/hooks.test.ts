import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whenSeen } from './hooks'

/** An observer the test can speak for. */
class Eye {
  static all: Eye[] = []
  on = true
  constructor(private tell: (entries: { isIntersecting: boolean }[]) => void) {
    Eye.all.push(this)
  }
  observe() {}
  disconnect() {
    this.on = false
  }
  say(...seen: boolean[]) {
    if (this.on) this.tell(seen.map((isIntersecting) => ({ isIntersecting })))
  }
}

beforeEach(() => {
  Eye.all = []
  vi.stubGlobal('IntersectionObserver', Eye)
})
afterEach(() => vi.unstubAllGlobals())

describe('a picture that waits to be seen', () => {
  it('is not painted off screen, and is painted once when it gets there', () => {
    const paint = vi.fn()
    whenSeen({} as Element, paint)
    const eye = Eye.all[0]!
    eye.say(false)
    expect(paint).not.toHaveBeenCalled()
    eye.say(false, true)
    eye.say(true)
    expect(paint).toHaveBeenCalledTimes(1)
  })

  it('is not painted after it was taken away', () => {
    const paint = vi.fn()
    whenSeen({} as Element, paint)()
    Eye.all[0]!.say(true)
    expect(paint).not.toHaveBeenCalled()
  })
})
