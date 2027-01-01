import { useId, type CSSProperties } from 'react'

interface Props {
  label: string
  /** 0 to 1. */
  value: number
  onChange: (value: number) => void
  /** The value in words, shown and read aloud. */
  says: string
}

export function Dial({ label, value, onChange, says }: Props) {
  const id = useId()
  return (
    <div className="dial" style={{ '--at': value } as CSSProperties}>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <output htmlFor={id} className="small">
        {says}
      </output>
      <input
        id={id}
        type="range"
        min={0}
        max={1}
        step={0.005}
        value={value}
        aria-valuetext={says}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  )
}
