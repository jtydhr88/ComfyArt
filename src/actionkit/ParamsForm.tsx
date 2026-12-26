import type { ComponentType } from 'react'
import { isMediaKind } from './io'
import type { ActionInput, ActionIo, ActionValues, Translate } from './types'
import { isRandom, randomKey, valueFor } from './values'

export interface SliderProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}

export interface NumberFieldProps {
  label: string
  value: number | null
  min?: number
  max?: number
  step: number
  integer: boolean
  onChange: (value: number | null) => void
}

export interface ToggleProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export interface SelectProps {
  label: string
  value: string
  options: Array<{ value: string; label: string }>
  onChange: (value: string) => void
}

export interface TextFieldProps {
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}

export interface ColorProps {
  label: string
  value: string
  onChange: (value: string) => void
}

export type CheckboxProps = ToggleProps

export interface IconButtonProps {
  icon: 'up' | 'down' | 'remove' | 'batch'
  label: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
}

export interface ActionUi {
  Slider: ComponentType<SliderProps>
  NumberField: ComponentType<NumberFieldProps>
  Toggle: ComponentType<ToggleProps>
  Select: ComponentType<SelectProps>
  TextField: ComponentType<TextFieldProps>
  TextArea: ComponentType<TextFieldProps>
  Color: ComponentType<ColorProps>
  Checkbox: ComponentType<CheckboxProps>
  IconButton: ComponentType<IconButtonProps>
}

export type ParamsUi = Pick<ActionUi, 'Slider' | 'NumberField' | 'Toggle' | 'Select' | 'TextField' | 'TextArea' | 'Color'>

export interface ParamsFormProps {
  io: ActionIo
  values: ActionValues
  onChange: (values: ActionValues) => void
  t: Translate
  ui: ParamsUi
}

export const isFormInput = (it: ActionInput): boolean => !isMediaKind(it.kind) && !(it.kind === 'text' && it.prompt)

const SLIDER_STEPS = 200

function asNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : value === '' || value == null ? NaN : Number(value)
  return Number.isFinite(n) ? n : null
}

interface ControlProps {
  input: ActionInput
  values: ActionValues
  set: (key: string, value: unknown) => void
  t: Translate
  ui: ParamsUi
}

function NumberControl({ input, values, set, ui }: ControlProps) {
  const { min, max } = input.props ?? {}
  const integer = input.ptype === 'INT'
  const step = input.props?.step ?? (integer ? 1 : 0.01)
  const value = asNumber(valueFor(input, values))
  const field = (
    <ui.NumberField label={input.label} value={value} min={min} max={max} step={step} integer={integer}
      onChange={(v) => set(input.key, v === null ? undefined : v)} />
  )
  if (min === undefined || max === undefined || !(step > 0) || (!input.props?.slider && (max - min) / step > SLIDER_STEPS)) return field
  return (
    <>
      <ui.Slider label={input.label} value={value ?? min} min={min} max={max} step={step} onChange={(v) => set(input.key, v)} />
      {field}
    </>
  )
}

function ValueControl(props: ControlProps) {
  const { input, values, set, ui } = props
  const value = valueFor(input, values)
  const text = value == null ? '' : String(value)
  if (input.kind === 'text') {
    const Field = input.props?.multiline ? ui.TextArea : ui.TextField
    return <Field label={input.label} value={text} onChange={(v) => set(input.key, v)} />
  }
  switch (input.ptype) {
    case 'BOOLEAN':
      return <ui.Toggle label={input.label} checked={Boolean(value)} onChange={(v) => set(input.key, v)} />
    case 'COMBO': {
      const choices = input.props?.values ?? []
      const options = choices.map((c) => ({ value: String(c), label: String(c) }))
      return <ui.Select label={input.label} value={text} options={options} onChange={(v) => set(input.key, choices.find((c) => String(c) === v) ?? v)} />
    }
    case 'COLOR':
      return <ui.Color label={input.label} value={text} onChange={(v) => set(input.key, v)} />
    case 'INT':
    case 'FLOAT':
      return <NumberControl {...props} />
    default:
      return <ui.TextField label={input.label} value={text} onChange={(v) => set(input.key, v)} />
  }
}

function ParamControl(props: ControlProps) {
  const { input, values, set, t, ui } = props
  if (!input.random) return <ValueControl {...props} />
  const on = isRandom(input, values)
  return (
    <>
      <ui.Toggle label={t('actionkit.params.random')} checked={on} onChange={(v) => set(randomKey(input.key), v)} />
      {on ? null : <ValueControl {...props} />}
    </>
  )
}

export function ParamsForm({ io, values, onChange, t, ui }: ParamsFormProps) {
  const rows = io.inputs.filter(isFormInput)
  if (!rows.length) return null
  const set = (key: string, value: unknown) => onChange({ ...values, [key]: value })
  const row = (input: ActionInput) => (
    <div key={input.key} className="ak-param" data-key={input.key} data-kind={input.kind} data-ptype={input.ptype}>
      <span className="ak-param-label">{input.label}</span>
      <div className="ak-param-control">
        <ParamControl input={input} values={values} set={set} t={t} ui={ui} />
      </div>
    </div>
  )
  const parts = [...new Set(rows.flatMap((it) => it.part ?? []))]
  return (
    <div className="ak-params">
      {rows.filter((it) => !it.part).map(row)}
      {parts.map((part) => (
        <section key={part} className="ak-part" aria-label={part}>
          <h4 className="ak-part-name">{part}</h4>
          {rows.filter((it) => it.part === part).map(row)}
        </section>
      ))}
    </div>
  )
}
