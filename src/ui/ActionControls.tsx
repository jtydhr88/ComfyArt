import { useEffect, useState, type KeyboardEvent } from 'react'

import type { ActionUi, CheckboxProps, IconButtonProps, NumberFieldProps, SelectProps, SliderProps, TextFieldProps, ToggleProps } from '../actionkit/ParamsForm'
import { Icons } from './icons'

const keep = (e: KeyboardEvent) => e.stopPropagation()

function Slider({ label, value, min, max, step, onChange }: SliderProps) {
  return <input className="ca-action__range" type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
}

function NumberField({ label, value, min, max, step, integer, onChange }: NumberFieldProps) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => setText(value === null ? '' : String(value)), [value])
  const commit = (raw: string) => {
    setText(raw)
    if (!raw.trim()) return onChange(null)
    const n = Number(raw)
    if (Number.isFinite(n)) onChange(integer ? Math.round(n) : n)
  }
  return <input className="ca-panel__input ca-action__number" type="number" aria-label={label} min={min} max={max} step={step} value={text} onChange={(e) => commit(e.target.value)} onKeyDown={keep} />
}

function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <label className="ca-action__toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  )
}

function Select({ label, value, options, onChange }: SelectProps) {
  const known = options.some((o) => o.value === value)
  return (
    <select className="ca-panel__input" aria-label={label} title={options.find((o) => o.value === value)?.label ?? value} value={value} onChange={(e) => onChange(e.target.value)}>
      {!known && <option value={value}>{value}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

function TextField({ label, value, placeholder, onChange }: TextFieldProps) {
  return <input className="ca-panel__input" aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={keep} />
}

function TextArea({ label, value, placeholder, onChange }: TextFieldProps) {
  return <textarea className="ca-panel__prompt ca-panel__prompt--boxed" aria-label={label} placeholder={placeholder ?? label} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={keep} />
}

function Checkbox(props: CheckboxProps) {
  return <Toggle {...props} />
}

const ICONS: Record<IconButtonProps['icon'], keyof typeof Icons> = { up: 'chevron', down: 'chevron', remove: 'close', batch: 'layers' }

function IconButton({ icon, label, active, disabled, onClick }: IconButtonProps) {
  return (
    <button type="button" className="ca-panel__icon ca-action__iconbtn" data-icon={icon} data-on={active || undefined} title={label} aria-label={label} disabled={disabled} onClick={onClick}>
      {Icons[ICONS[icon]]}
    </button>
  )
}

export const ACTION_UI: ActionUi = { Slider, NumberField, Toggle, Select, TextField, TextArea, Checkbox, IconButton }
