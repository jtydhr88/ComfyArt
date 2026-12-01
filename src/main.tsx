import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { initLocale } from './i18n'
import './styles/base.css'
import './styles/canvas.css'
import './styles/shell.css'
import './styles/overlays.css'
import './styles/actions.css'

await initLocale()
await (await import('./theme')).initTheme()
const params = new URL(location.href).searchParams
const project = params.get('project')
const root = createRoot(document.getElementById('root')!)
const { NEW_PARAM, projectExists } = await import('./projects')

if (project && (params.has(NEW_PARAM) || await projectExists(project))) {
  const { App } = await import('./App')
  await (await import('./comfy')).loadMaxUploadSize()
  root.render(<StrictMode><App id={project} /></StrictMode>)
} else {
  const { HomeApp } = await import('./home/HomeApp')
  root.render(<StrictMode><HomeApp view={project ? { missing: project } : params.get('view') === 'projects' ? 'projects' : 'home'} /></StrictMode>)
}
