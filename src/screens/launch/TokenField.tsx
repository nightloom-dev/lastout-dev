import { useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Market } from '../../data/market'
import { price } from '../../data/words'

interface Props {
  label: string
  markets: readonly Market[]
  /** The ticker that is chosen. It may be one nobody knows, when it came with a link. */
  value: string | null
  onChange: (symbol: string) => void
  /** Id of the sentence below that says whether it can sail. */
  describedBy: string
}

/** Looks like the address of a mint. */
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** Find a token by ticker, by name or by its mint. What can't sail is in the list too, with the reason. */
export function TokenField({ label, markets, value, onChange, describedBy }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<string | null>(null)
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)

  const key = text?.trim().toLowerCase() ?? ''
  const found = markets
    .filter(({ listing: l }) => !key || [l.symbol, l.name, l.mint].some((t) => t.toLowerCase().includes(key)))
    .sort((a, b) => Number(!!a.listing.refused) - Number(!!b.listing.refused) || Number(b.listing.symbol.toLowerCase() === key) - Number(a.listing.symbol.toLowerCase() === key) || Math.abs(b.day) - Math.abs(a.day))
  const chosen = markets.find((m) => m.listing.symbol === value)

  const show = () => {
    setOpen(true)
    setText(null)
    setAt(Math.max(0, found.findIndex((m) => m.listing.symbol === value)))
    requestAnimationFrame(() => input.current?.select())
  }
  const close = () => {
    setOpen(false)
    setText(null)
  }
  const choose = (symbol: string) => {
    onChange(symbol)
    close()
  }
  const move = (to: number) => {
    const next = Math.min(found.length - 1, Math.max(0, to))
    setAt(next)
    list.current?.children[next]?.scrollIntoView({ block: 'nearest' })
  }
  const press = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        e.preventDefault()
        if (!open) show()
        else move(at + (e.key === 'ArrowDown' ? 1 : -1))
        return
      case 'Enter':
        if (!open || !found[at]) return
        e.preventDefault()
        choose(found[at].listing.symbol)
        return
      case 'Escape':
        if (!open) return
        e.preventDefault()
        close()
    }
  }

  return (
    <div className="token">
      <label className="l-label" htmlFor={id}>
        {label}
      </label>
      <div className="token-box">
        <input
          ref={input}
          id={id}
          className="field"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && found[at] ? `${id}-${at}` : undefined}
          aria-describedby={describedBy}
          data-chosen={(!open && value !== null) || undefined}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="Ticker, name or mint address"
          value={text ?? value ?? ''}
          onFocus={show}
          onClick={() => !open && show()}
          onChange={(e) => {
            setText(e.target.value)
            setAt(0)
            setOpen(true)
          }}
          onKeyDown={press}
          onBlur={() => {
            // Whoever types a whole ticker and moves on has chosen it.
            if (key && found[0]?.listing.symbol.toLowerCase() === key) onChange(found[0].listing.symbol)
            close()
          }}
        />
        {!open && chosen && <span className="token-price">{price(chosen.price)}</span>}
        {open && (
          // A list that scrolls would take the focus on the way to the next field, and close itself by that.
          <ul ref={list} id={`${id}-list`} className="token-list" role="listbox" aria-label={label} tabIndex={-1}>
            {found.map((m, i) => {
              const { symbol, name, kind, refused } = m.listing
              return (
                <li
                  key={symbol}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={i === at}
                  data-refused={refused ? true : undefined}
                  onPointerMove={() => setAt(i)}
                  // The field keeps the focus, so that its blur does not close the list first.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(symbol)}
                >
                  <b className="label">{symbol}</b>
                  <span>{refused ? 'can’t sail' : kind === 'stock' ? `${name}, US stock` : name}</span>
                  <span>{price(m.price)}</span>
                </li>
              )
            })}
            {found.length === 0 && (
              <li className="token-none">{MINT.test(text?.trim() ?? '') ? 'We don’t know this mint. In the demo only the tokens of this list can sail.' : `Nothing here is called “${text?.trim()}”.`}</li>
            )}
          </ul>
        )}
      </div>
    </div>
  )
}
