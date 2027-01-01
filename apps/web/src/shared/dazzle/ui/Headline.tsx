import { useLayoutEffect, useRef, useState } from 'react'
import { CAP, fitBlock, NARROW, rulerIn, type Block } from './fit'
import { useFonts, useSize } from './hooks'

interface Props {
  id?: string
  as?: 'h1' | 'h2' | 'p'
  /** The sentence as it is read aloud. Leave out inside something that is hidden from readers. */
  label?: string
  /** Every way it may be broken into lines, in capitals. */
  splits: readonly (readonly string[])[]
  /** Share of some time that is left. The letters close up with it, like those of a clock. */
  left?: number
  className?: string
}

/**
 * A headline is a block: every line ends at the same edge, because its letters
 * are as wide as they need to be. The style sheet gives it a width and a
 * max-height, and the break with the tallest letters wins.
 */
export function Headline({ id, as: Tag = 'h2', label, splits, left = 1, className = '' }: Props) {
  const ref = useRef<HTMLHeadingElement>(null)
  const { width } = useSize(ref)
  const fonts = useFonts()
  const [block, setBlock] = useState<(Block & { gap: number }) | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !width) return
    const fit = () => {
      const limit = parseFloat(getComputedStyle(el).maxHeight) || Infinity
      const gap = Math.max(5, Math.min(width * 0.024, limit * 0.05))
      const { ruler, done } = rulerIn(el)
      setBlock({ ...fitBlock(ruler, splits, { width, height: limit, gap }, 'letters'), gap })
      done()
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [width, fonts, splits])

  const lines = block?.lines ?? splits[0]!
  return (
    <Tag ref={ref} id={id} className={`headline ${className}`} aria-label={label}>
      {lines.map((text, i) => (
        <span
          key={text}
          className="headline-row"
          aria-hidden={label ? true : undefined}
          style={block ? { height: block.size * CAP, marginTop: i ? block.gap : 0 } : undefined}
        >
          <span className="fit-line" style={block ? { fontSize: block.size, fontStretch: `${NARROW + (block.stretch[i]! - NARROW) * left}%` } : undefined}>
            {text}
          </span>
        </span>
      ))}
    </Tag>
  )
}
