import { useLayoutEffect, useRef, useState } from 'react'
import { CAP, fitBlock, rulerIn, type Block } from './fit'
import { useFonts, useSize } from './hooks'
import './wall.css'

/** A word that fills its box, edge to edge and top to bottom. */

const ABOARD = [
  ['PASSENGERS', 'ABOARD'],
  ['PASSEN', 'GERS', 'ABOARD'],
  ['PASS', 'ENG', 'ERS', 'ABOARD'],
  ['PASS', 'ENG', 'ERS', 'ABO', 'ARD'],
]

interface Props {
  closing?: boolean
  /** Every way the word may be broken. The box decides. */
  splits?: readonly (readonly string[])[]
  className?: string
}

export function Wall({ closing = false, splits = ABOARD, className = 'wall' }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(ref)
  const fonts = useFonts()
  const [block, setBlock] = useState<Block | null>(null)
  const gap = Math.max(6, height * 0.016)

  useLayoutEffect(() => {
    if (!ref.current || !width || !height || !fonts) return
    const { ruler, done } = rulerIn(ref.current)
    const pad = Math.max(8, width * 0.012)
    setBlock(fitBlock(ruler, splits, { width: width - pad * 2, height: height - gap * 2, gap }, 'cover'))
    done()
  }, [width, height, gap, fonts, splits])

  const cap = block ? block.size * CAP : 0
  const pitch = block ? (height - gap) / block.lines.length : 0
  return (
    <div ref={ref} className={className} data-closing={closing || undefined} aria-hidden>
      {block?.lines.map((text, i) => (
        <span key={text} className="wall-row" style={{ top: gap + pitch * i + (pitch - gap - cap) / 2, height: cap, transformOrigin: i % 2 ? 'bottom' : 'top' }}>
          <span className="fit-line" style={{ fontSize: block.size, fontStretch: `${block.stretch[i]}%` }}>
            {text}
          </span>
        </span>
      ))}
    </div>
  )
}
