import type { PromptGraph } from '../actionkit/types'

export interface EditorWorkflow { path: string; filename: string; isPersisted: boolean }

interface ActionCall {
  name: string
  args: unknown[]
  after: (done: (result: unknown) => void) => void
}

export interface WorkflowStore {
  activeWorkflow: EditorWorkflow | null
  $onAction: (watch: (call: ActionCall) => void) => void
}

interface SidebarTab {
  id: string
  title: string
  label: string
  icon: string
  tooltip: string
  type: 'custom'
  iconBadge?: string
  render: (el: HTMLElement) => void
  destroy: () => void
}

interface ActionBarButton { icon: string; label: string; tooltip: string; onClick: () => void }

interface Extension {
  name: string
  actionBarButtons: ActionBarButton[]
  setup: () => void
}

export interface LiveNode { title: string; type: string; constructor: { title?: string }; subgraph?: LiveGraph }

export interface LiveGraph { getNodeById: (id: string) => LiveNode | null }

export interface ComfyApp {
  rootGraph: LiveGraph
  registerExtension: (extension: Extension) => void
  graphToPrompt: () => Promise<{ output: PromptGraph }>
  extensionManager?: {
    workflow: WorkflowStore
    command: { execute: (id: string) => Promise<void> }
    setting: { get: (id: string) => string | undefined }
    registerSidebarTab: (tab: SidebarTab) => void
    getSidebarTabs: () => SidebarTab[]
  }
  ui: { settings: EventTarget }
}

export interface ComfyApi {
  fetchApi: (route: string, init?: RequestInit) => Promise<Response>
  addEventListener: (type: string, handler: () => void) => void
}
