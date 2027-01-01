import { vi } from 'vitest'

/** As much of a browser as the data layer asks for: a window that hears events, and a storage. */
export function fakeBrowser(kept: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(kept).map(([key, value]) => [`lastout.${key}`, JSON.stringify(value)]))
  const window = Object.assign(new EventTarget(), {
    matchMedia: () => ({ matches: false }),
    location: { href: 'https://ship.example/#terminal', origin: 'https://ship.example', pathname: '/', hash: '' },
    setInterval: () => 0,
  })
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  })
  return { window, store, read: (key: string): unknown => JSON.parse(store.get(`lastout.${key}`) ?? 'null') }
}
