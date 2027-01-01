import { api } from 'comfyui/api'
import { app } from 'comfyui/app'
import { createRoot, type Root } from 'react-dom/client'

import { lang, t } from '../i18n'
import css from './editor.css?inline'
import { createLinks, staleCount } from './links'
import { LinkTab } from './LinkTab'
import { setEditorLocale } from './locale'

const TAB = 'comfyart'
const ICON = 'icon-[lucide--palette]'

const links = createLinks(app, api)
let mounted: { el: HTMLElement; root: Root } | null = null

const readLocale = () => setEditorLocale(app.extensionManager?.setting.get('Comfy.Locale') || navigator.language)

function draw() {
  readLocale()
  mounted?.root.render(<LinkTab key={lang} links={links} />)
}

function unmount() {
  mounted?.root.unmount()
  mounted = null
}

app.registerExtension({
  name: 'ComfyArt.TopBar',
  get actionBarButtons() {
    readLocale()
    return [{ icon: ICON, label: 'ComfyArt', tooltip: t('links.open'), onClick: () => location.assign('/comfyart/') }]
  },
  setup() {
    const { workflow, registerSidebarTab, getSidebarTabs } = app.extensionManager!
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    registerSidebarTab({
      id: TAB,
      title: 'ComfyArt',
      label: 'Art',
      icon: ICON,
      tooltip: 'ComfyArt',
      type: 'custom',
      render(el) {
        if (mounted?.el === el) return
        unmount()
        el.classList.add('cae-root')
        mounted = { el, root: createRoot(el) }
        draw()
      },
      destroy: unmount,
    })
    links.store.subscribe(() => {
      const count = staleCount(links.store.get())
      getSidebarTabs().find((tab) => tab.id === TAB)!.iconBadge = count ? String(count) : undefined
    })
    app.ui.settings.addEventListener('Comfy.Locale.change', draw)
    links.watch(workflow)
    links.load().catch((e: unknown) => console.error('ComfyArt:', e))
  },
})
