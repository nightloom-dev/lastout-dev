/**
 * Small things kept in this browser. Storage can be missing (private windows,
 * sandboxed previews), and then everything still works until the page is closed.
 */
export function readKept<T>(key: string): T | null {
  try {
    const text = localStorage.getItem(`lastout.${key}`)
    return text ? (JSON.parse(text) as T) : null
  } catch {
    return null
  }
}

export function keep(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(`lastout.${key}`)
    else localStorage.setItem(`lastout.${key}`, JSON.stringify(value))
  } catch {
    // Nothing to do: the page goes on without it.
  }
}

/** Another tab has changed something. */
export function onKept(key: string, fn: () => void): () => void {
  const listen = (e: StorageEvent) => {
    if (e.key === `lastout.${key}` || e.key === null) fn()
  }
  window.addEventListener('storage', listen)
  return () => window.removeEventListener('storage', listen)
}
