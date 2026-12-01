import { atom } from 'tldraw'

const STALE = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i

export const staleBuildAtom = atom('stale build', false)

const markStale = () => staleBuildAtom.set(true)

export function watchStaleBuild() {
  addEventListener('vite:preloadError', markStale)
  addEventListener('unhandledrejection', (e) => {
    if (!STALE.test(e.reason instanceof Error ? e.reason.message : String(e.reason))) return
    markStale()
    e.preventDefault()
  })
}
