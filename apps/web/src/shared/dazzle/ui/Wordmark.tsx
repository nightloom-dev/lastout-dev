import { useId } from 'react'
import { PAINT } from '../engine/paints'
import { LETTERS } from './letters'

/**
 * LASTOUT. Every letter is its own dazzle zone and the stripes thicken from the
 * first letter to the last. The last T is solid: that is the captain, and it is
 * the only letter that never leaves before the others.
 */

/** angle, stripe share: thin at L, almost closed at U. */
export const ZONES = [
  [30, 0.42],
  [150, 0.48],
  [90, 0.52],
  [24, 0.58],
  [150, 0.64],
  [62, 0.75],
] as const

const DRESS = [
  [PAINT.ink, PAINT.white],
  [PAINT.blue, PAINT.white],
  [PAINT.ink, PAINT.blush],
  [PAINT.ink, PAINT.white],
  [PAINT.blue, PAINT.blush],
  [PAINT.ink, PAINT.pink],
] as const

export const GAP = 9

interface Props {
  /** Letters that have already left, counted from L. 7 empties the word. */
  gone?: number
  /** dress: painted like a ship. plain: ink and white. */
  look?: 'plain' | 'dress'
  /** Colour of the last T. */
  last?: string
  /** Fewer, wider stripes for heights under about 40px. */
  small?: boolean
  /** After the horn: day-grey stripes on the dark, the last T white. */
  night?: boolean
  className?: string
}

export function Wordmark({ gone = 0, look = 'plain', small = false, night = false, last = night ? PAINT.white : PAINT.ink, className }: Props) {
  const id = useId()
  const period = small ? 34 : 24
  let x = 0
  const placed = LETTERS.map((letter, i) => {
    const at = x
    x += letter.width + GAP
    return { ...letter, at, i }
  })
  const width = x - GAP
  return (
    <svg className={className} viewBox={`0 0 ${width.toFixed(1)} 100`} role="img" aria-label="LastOut">
      <defs>
        {ZONES.map(([angle, share], i) => {
          const [a, b] = night ? [PAINT.fog, PAINT.hullNight] : look === 'dress' ? DRESS[i]! : [PAINT.ink, PAINT.white]
          return (
            <pattern key={i} id={`${id}-${i}`} width={period} height={period} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
              <rect width={period} height={period} fill={b} />
              <rect className="letter-paint" data-gone={i < gone || undefined} width={period * share} height={period} fill={a} />
            </pattern>
          )
        })}
      </defs>
      {placed.map(({ char, path, at, i }) => (
        <g key={i} transform={`translate(${at.toFixed(1)} 0)`} className="letter" data-gone={i < gone || undefined}>
          <path d={path} fill={i === 6 ? last : `url(#${id}-${i})`}>
            <title>{char}</title>
          </path>
        </g>
      ))}
    </svg>
  )
}
