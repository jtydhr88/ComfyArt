import { createElement, Fragment, type ReactNode } from 'react'

import type { CustomGroup } from '../customMarkers'
import type { CustomFile } from '../customWorkflows'

export type Tab = CustomGroup | 'help'
export type Issue = 'error' | 'warning'

export const GROUPS: CustomGroup[] = ['image', 'edit', 'tools', 'video', 'model', 'audio']

export const defaultTab = (filesOf: (group: CustomGroup) => CustomFile[]): Tab => GROUPS.find((g) => filesOf(g).length) ?? 'help'

export const issueOf = (files: CustomFile[]): Issue | undefined =>
  files.some((f) => f.errors.length) ? 'error' : files.some((f) => f.warnings.length) ? 'warning' : undefined

export function withCode(text: string, code: string): ReactNode {
  const i = text.indexOf('{0}')
  if (i < 0) return text
  return createElement(Fragment, null, text.slice(0, i), createElement('code', { className: 'ca-wf__path' }, code), text.slice(i + 3))
}
