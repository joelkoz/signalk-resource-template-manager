// A number input that shows a stored value through a unit converter and
// commits the stored (base-unit) value while the text parses.

import { useEffect, useState } from 'react'
import { Converter, displayNumber, formatForDisplay } from '../lib/unitDisplay'

interface Props {
  id: string
  label: string
  value: number | undefined
  converter?: Converter
  onChange: (stored: number | undefined) => void
}

const show = (v: number | undefined, c?: Converter) =>
  v === undefined ? '' : String(formatForDisplay(c ? c.toDisplay(v) : v))

export function NumberInput({ id, label, value, converter, onChange }: Props) {
  const [text, setText] = useState(show(value, converter))
  const [focused, setFocused] = useState(false)
  useEffect(() => {
    if (!focused) setText(show(value, converter))
  }, [value, converter, focused])

  return (
    <label className="field" htmlFor={id}>
      <span className="label">{label}</span>
      <span className="with-unit">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          value={text}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const t = e.target.value
            setText(t)
            if (t.trim() === '') return onChange(undefined)
            const n = Number(t)
            if (!Number.isFinite(n)) return
            const stored = converter ? displayNumber(converter.fromDisplay(n)) : n
            onChange(stored)
          }}
        />
        {converter?.symbol ? <span className="unit">{converter.symbol}</span> : null}
      </span>
    </label>
  )
}
