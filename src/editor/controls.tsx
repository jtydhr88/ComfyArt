import type { ReactNode } from 'react'

import type { ExposeUi } from '../actionkit/ExposePanel'
import type { CheckboxProps, IconButtonProps, SelectProps, TextFieldProps, ToggleProps } from '../actionkit/ParamsForm'
import { Icons } from '../ui/icons'

function TextField({ label, value, placeholder, onChange }: TextFieldProps) {
  return <input className="cae-input" type="text" aria-label={label} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
}

function Checkbox({ label, checked, onChange }: CheckboxProps) {
  return <label className="cae-check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
}

const Toggle = ({ label, checked, onChange }: ToggleProps) => <Checkbox label={label} checked={checked} onChange={onChange} />

function Select({ label, value, options, onChange }: SelectProps) {
  return (
    <select className="cae-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

const ICONS: Record<IconButtonProps['icon'], ReactNode> = { up: Icons.chevron, down: Icons.chevron, remove: Icons.trash, batch: Icons.layers }

function IconButton({ icon, label, active, disabled, onClick }: IconButtonProps) {
  return (
    <button type="button" className={`cae-icon${active ? ' is-active' : ''}`} data-icon={icon} title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick}>
      {ICONS[icon]}
    </button>
  )
}

export const EDITOR_UI: ExposeUi = { TextField, Toggle, Checkbox, Select, IconButton }
