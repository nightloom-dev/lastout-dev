import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type RefObject } from 'react'

/** Size of an element in css px. Zero until it has been laid out. */
export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }))
    }
    read()
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref])
  return size
}

export function pixelRatio(max = 2): number {
  return Math.min(window.devicePixelRatio || 1, max)
}

function subscribeTo(query: string) {
  return (fn: () => void) => {
    const list = window.matchMedia(query)
    list.addEventListener('change', fn)
    return () => list.removeEventListener('change', fn)
  }
}

const watchStill = subscribeTo('(prefers-reduced-motion: reduce)')
/** The server cannot ask the browser. Its answer is used until the page has come to life. */
const onServer = () => false
const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The visitor asked for less motion: nothing flows and states change at once. */
export function useStill(): boolean {
  return useSyncExternalStore(watchStill, isStill, onServer)
}

/** Call back once, as soon as the element is on screen. Returns a way to stop waiting. */
export function whenSeen(el: Element, fn: () => void): () => void {
  const eye = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    eye.disconnect()
    fn()
  })
  eye.observe(el)
  return () => eye.disconnect()
}

/** Paint a picture once it is seen, and again for every new `paint`. One that is never scrolled to costs nothing. */
export function usePaint(ref: RefObject<HTMLElement | null>, paint: () => void) {
  useEffect(() => (ref.current ? whenSeen(ref.current, paint) : undefined), [ref, paint])
}

/** Call back on every frame while the element is on screen. */
export function useFrames(ref: RefObject<HTMLElement | null>, fn: (seconds: number) => void, on = true) {
  useEffect(() => {
    const el = ref.current
    if (!el || !on) return
    let raf = 0
    let last = -1
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      // Thirty frames a second is plenty for something this slow.
      if (last >= 0 && now - last < 30) return
      last = now
      fn(now / 1000)
    }
    const eye = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(raf)
      if (entry?.isIntersecting) raf = requestAnimationFrame(loop)
    })
    eye.observe(el)
    return () => {
      eye.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [ref, fn, on])
}

let fontsReady = false

/** Web fonts are ready, so text can be measured and drawn into a canvas. */
export function useFonts(): boolean {
  const [ready, setReady] = useState(fontsReady)
  useEffect(() => {
    let live = true
    const done = () => {
      fontsReady = true
      if (live) setReady(true)
    }
    Promise.all([
      document.fonts.load('900 40px "Anybody Variable"'),
      document.fonts.load('500 14px "Golos Text Variable"'),
    ]).then(done, done)
    return () => {
      live = false
    }
  }, [])
  return ready
}

/**
 * Less room, narrower letters: the one big button or sum on a pier never breaks its words
 * into a second line while there is a narrower width to take. Reads every such
 * element inside the given one, whatever put it there.
 */
export function useNarrowing(ref: RefObject<HTMLElement | null>, selector: string) {
  const fonts = useFonts()
  useLayoutEffect(() => {
    const host = ref.current
    if (!host) return
    const words = document.createRange()
    const fit = () => {
      for (const el of host.querySelectorAll<HTMLElement>(selector)) {
        el.style.fontStretch = ''
        el.style.whiteSpace = 'nowrap'
        const { paddingLeft, paddingRight, fontStretch } = getComputedStyle(el)
        const room = el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
        words.selectNodeContents(el)
        const wide = () => words.getBoundingClientRect().width > room
        let stretch = parseFloat(fontStretch)
        while (wide() && stretch > 70) el.style.fontStretch = `${(stretch = Math.max(70, stretch - 4))}%`
        // Too long even so: then two lines of the letters it came with.
        if (wide()) el.style.cssText = ''
      }
    }
    fit()
    const size = new ResizeObserver(fit)
    size.observe(host)
    const text = new MutationObserver(fit)
    text.observe(host, { childList: true, characterData: true, subtree: true })
    return () => {
      size.disconnect()
      text.disconnect()
    }
  }, [ref, selector, fonts])
}

/** Follow a media query. */
export function useQuery(query: string): boolean {
  const watch = useMemo(() => subscribeTo(query), [query])
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches, onServer)
}

/** The pier stands at the side: on a desk, and on a phone that lies on its side. Same words as in ui/frame.css. */
export const SIDE = '(min-width: 1000px), (min-width: 620px) and (max-height: 520px) and (orientation: landscape)'
export const useSide = () => useQuery(SIDE)
/** A desk: there is room for everything that can be said. */
export const useDesk = () => useQuery('(min-width: 1000px)')

/** Call back so many times a second while it is on. */
export function useBeat(fn: () => void, ms: number, on = true) {
  useEffect(() => {
    if (!on) return
    fn()
    const timer = window.setInterval(fn, ms)
    return () => clearInterval(timer)
  }, [fn, ms, on])
}

/**
 * For a thing that opens where its button was. The focus goes onto the thing itself and not onto
 * its first button: an Enter held a moment too long must not answer a question. Escape closes it,
 * and the focus goes back, if the button is still there.
 */
export function useOpened(close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null
    ref.current?.focus({ preventScroll: true })
    return () => {
      if (document.activeElement === document.body && from?.isConnected) from.focus({ preventScroll: true })
    }
  }, [])
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    close()
  }
  return { ref, onKeyDown, tabIndex: -1 }
}
