import { useCallback, useRef, type CSSProperties } from 'react'
import { clock } from '../data/words'
import { useBeat } from './hooks'

interface Props {
  /** The moment it runs out, ms. */
  until: number
  /** ms in all. Full, the letters are at their widest. */
  total: number
  /** The hour on the ship. A replay has its own. */
  now?: () => number
  className?: string
}

/**
 * Time in letters: the less is left, the narrower they are. Digits this big may
 * not flicker, so they change five times a second at most, however fast time runs.
 */
export function Clock({ until, total, now = Date.now, className = '' }: Props) {
  const ref = useRef<HTMLParagraphElement>(null)
  // Whoever shows it may hand over a new function every time. That is no reason to beat faster.
  const time = useRef(now)
  time.current = now
  const beat = useCallback(() => {
    const el = ref.current
    if (!el) return
    const left = Math.max(0, until - time.current())
    const text = clock(left)
    if (el.textContent !== text) el.textContent = text
    el.style.setProperty('--left', Math.min(1, left / total).toFixed(3))
  }, [until, total])
  useBeat(beat, 200)
  // How many em the digits need at their widest, so that the style sheet can fit them in.
  const digits = total >= 600_000 ? 4.39 : 3.38
  return <p ref={ref} className={`clock ${className}`} style={{ '--digits': digits } as CSSProperties} role="timer" aria-live="off" />
}
