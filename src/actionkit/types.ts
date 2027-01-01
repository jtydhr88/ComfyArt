export type MediaKind = 'image' | 'video' | 'audio' | 'model'
export type InputKind = MediaKind | 'text' | 'param'
export type OutputKind = 'image' | 'images' | 'video' | 'audio' | 'text' | 'model'
export type ParamType = 'INT' | 'FLOAT' | 'BOOLEAN' | 'STRING' | 'COMBO' | 'COLOR'
export type Surface = 'model' | 'tool' | 'node'

export interface InputProps {
  min?: number
  max?: number
  step?: number
  values?: Array<string | number>
  multiline?: boolean
  round?: number | boolean
  slider?: boolean
}

export interface ActionInput {
  node: string
  input: string
  kind: InputKind
  label: string
  key: string
  slot?: number
  required?: boolean
  role?: 'mask'
  ptype?: ParamType
  props?: InputProps
  default?: unknown
  prompt?: boolean
  random?: boolean
  part?: string
}

export interface ActionOutput {
  node: string
  kind: OutputKind
  label: string
}

export interface ActionIo {
  inputs: ActionInput[]
  outputs: ActionOutput[]
}

export interface PromptNode {
  class_type: string
  inputs: Record<string, unknown>
  _meta?: { title?: string }
}

export type PromptGraph = Record<string, PromptNode>

export interface NodeFingerprint {
  class_type: string
  title: string
}

export interface ActionSource {
  path: string
  hash: string
}

export interface ActionDef {
  version: 1
  id: string
  name: string
  description?: string
  icon?: string
  io: ActionIo
  workflow: PromptGraph
  nodes: Record<string, NodeFingerprint>
  keepSeeds?: boolean
  source?: ActionSource
}

export type InputSpec = readonly unknown[]

export interface NodeInfo {
  input?: {
    required?: Record<string, InputSpec>
    optional?: Record<string, InputSpec>
    hidden?: Record<string, unknown>
  }
  input_order?: { required?: string[]; optional?: string[] }
  output?: string[]
  output_node?: boolean
  name?: string
  display_name?: string
}

export type ObjectInfo = Record<string, NodeInfo>

export type ActionValues = Record<string, unknown>

export interface Widget {
  node: string
  input: string
  classType: string
  title: string
  customTitle: string
  kind: InputKind
  ptype: ParamType
  props: InputProps
  value: unknown
}

export interface OutputNode {
  node: string
  classType: string
  title: string
  customTitle: string
  kind: OutputKind
}

export type ProblemCode =
  | 'notJson'
  | 'uiFormat'
  | 'notApiFormat'
  | 'noOutputs'
  | 'missingNode'
  | 'missingInput'
  | 'linkedInput'
  | 'unknownClass'
  | 'notOutputNode'
  | 'wrongKind'
  | 'emptyLabel'
  | 'severalPrompts'
  | 'unknownName'
  | 'missingValue'
  | 'badValue'
  | 'noPrompt'
  | 'maskWithoutImage'

export interface Problem {
  code: ProblemCode
  params: Array<string | number>
  text: string
  level: 'error' | 'warning'
}

export type Translate = (key: string, ...args: Array<string | number>) => string
