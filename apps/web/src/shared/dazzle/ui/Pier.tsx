import Link from 'next/link'
import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { whereOf } from '../verdict'
import { capital, stretchOf } from '../words'
import { useOpened } from './hooks'

/** The pieces a pier is put together from. */

interface GaugeProps {
  label: string
  says: string
  parts: readonly { share: number; name: string }[]
  /** 0 to 1. */
  at: number
}

/** A dial to read. Behind the handle it is solid, ahead it is still stripes. */
export function Gauge({ label, says, parts, at }: GaugeProps) {
  const total = parts.reduce((s, p) => s + p.share, 0)
  let from = 0
  const spans = parts.map((p) => {
    const a = from / total
    from += p.share
    return { ...p, k: Math.min(1, Math.max(0, (at - a) / (p.share / total))), here: at >= a && at <= from / total }
  })
  const here = spans.find((s) => s.here)?.name
  return (
    <div className="gauge" role="img" aria-label={`${label}: ${says}. ${here ?? ''}`}>
      <p>
        <span>{label}</span>
        <b>{says}</b>
      </p>
      <div className="track">
        {spans.map((s) => (
          <i key={s.name} style={{ flex: s.share, '--k': s.k } as CSSProperties} />
        ))}
        <em style={{ left: `calc(${(at * 100).toFixed(2)}% - 8px)` }} />
      </div>
      <ul>
        {spans.map((s) => (
          <li key={s.name} style={{ flex: s.share }} data-here={s.here || undefined}>
            {s.name}
          </li>
        ))}
      </ul>
    </div>
  )
}

interface AmountsProps {
  label: string
  presets: readonly number[]
  value: number | null
  onChange: (value: number | null) => void
}

/** What was typed as an amount of your own: digits with one comma or point, and the dollars they make. */
export function typedAmount(typed: string): { text: string; value: number | null } {
  const text = typed.replace(',', '.').replace(/[^\d.]/g, '')
  const n = Number(text)
  return { text, value: text && Number.isFinite(n) ? Math.round(n * 100) / 100 : null }
}

/** A few amounts and a place for your own. */
export function Amounts({ label, presets, value, onChange }: AmountsProps) {
  const [own, setOwn] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()
  return (
    <div className="choice amounts" role="group" aria-label={label}>
      {presets.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={own === null && value === n}
          onClick={() => {
            setOwn(null)
            onChange(n)
          }}
        >
          ${n}
        </button>
      ))}
      {own === null ? (
        <button
          type="button"
          className="other"
          onClick={() => {
            setOwn(value === null ? '' : String(value))
            requestAnimationFrame(() => input.current?.select())
          }}
        >
          Other
        </button>
      ) : (
        <span className="own">
          <label htmlFor={id}>$</label>
          <input
            ref={input}
            id={id}
            className="field"
            inputMode="decimal"
            autoComplete="off"
            maxLength={7}
            aria-label={`${label}, dollars`}
            value={own}
            onChange={(e) => {
              const { text, value } = typedAmount(e.target.value)
              setOwn(text)
              onChange(value)
            }}
          />
        </span>
      )}
    </div>
  )
}

/** Names on the left, what they come to on the right. */
export function Lines({ rows }: { rows: [name: ReactNode, value: ReactNode][] }) {
  return (
    <dl className="lines">
      {rows.map(([name, value], i) => (
        <div key={i}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

interface AnotherProps {
  symbol: string
  /** Where that ship is. */
  href: string
  /** Its price against the captain's, a share; null when there is no price to compare. */
  gain: number | null
  /** ms to its auto-horn; null when that is not known. */
  toHorn: number | null
  picture: ReactNode
  title?: string
}

/** When this ship is not the one, here is the next. */
export function Another({ symbol, href, gain, toHorn, picture, title = 'Still open' }: AnotherProps) {
  return (
    <Link className="another" href={href}>
      <span className="small">{title}</span>
      <b className="head">{symbol}</b>
      {picture}
      <span className="small">
        {gain !== null && `${capital(whereOf(gain))}. `}
        {toHorn !== null && `Horn in ${stretchOf(toHorn)} at the latest.`}
      </span>
    </Link>
  )
}

/** Hand the link of a ship or of a captain to somebody. */
export function CopyLink({ to, text, className = 'slab pale' }: { to: string; text: string; className?: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'by hand'>('idle')
  // The address of the site is known only in the browser, so the whole link is made there, after a press.
  const link = () => new URL(to, window.location.origin).href
  if (state === 'by hand') return <input className="field by-hand" readOnly autoFocus value={link()} aria-label="Link to copy" onFocus={(e) => e.target.select()} />
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        // A page in a frame may not write to the clipboard. Then the link is there to be copied by hand.
        const write = navigator.clipboard?.writeText(link()) ?? Promise.reject(new Error('no clipboard'))
        write.then(
          () => {
            setState('done')
            setTimeout(() => setState('idle'), 2500)
          },
          () => setState('by hand'),
        )
      }}
    >
      {state === 'done' ? 'Copied' : text}
    </button>
  )
}

/** A promise that can't be taken back needs a second word. */
export function Confirm({ children, yes, no = 'Not yet', onYes, onNo, danger = false }: { children: ReactNode; yes: string; no?: string; onYes: () => void; onNo: () => void; danger?: boolean }) {
  const id = useId()
  return (
    <div className="confirm" role="group" aria-label="Are you sure?" aria-describedby={id} {...useOpened(onNo)}>
      <p id={id}>{children}</p>
      <button type="button" className={`slab ${danger ? 'danger' : ''}`} onClick={onYes}>
        {yes}
      </button>
      <button type="button" className="slab pale" onClick={onNo}>
        {no}
      </button>
    </div>
  )
}
