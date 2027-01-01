import { getAssetUrlsByImport } from '@tldraw/assets/imports.vite'
import { useCallback, useEffect, useRef, useState } from 'react'
import { atom, loadSnapshot, Tldraw, useValue, type Editor, type TLAssetStore, type TLComponents, type TLShape } from 'tldraw'
import 'tldraw/tldraw.css'

import { isViewUrl, maxUploadSize, thumbSize, thumbUrl, uploadImage, viewUrl } from './comfy'
import { svgRaster } from './vectorize'
import { errorText, resumeJobs } from './jobs'
import { trackMentions } from './generate'
import './layers'
import { defaultKitId, loadLibrary } from './library'
import { loadMemory } from './memory'
import { loadInstances } from './instances'
import { loadFilms } from './film'
import { trackCanvasUse } from './follow'
import { loadModels } from './models'
import { loadCustomWorkflows } from './customWorkflows'
import { loadActions } from './customActions'
import { loadSources } from './sources'
import { watchSources } from './watchSources'
import { loadProject, NEW_PARAM } from './projects'
import { startAutosave } from './autosave'
import { staleBuildAtom, watchStaleBuild } from './stale'
import { hasHandoff, takeHandoff } from './home/handoff'
import { restorePanel, restoreView, savedSession, trackSession } from './session'
import { markDark, themeAtom } from './theme'
import { registerGestures } from './gestures'
import { registerClipboard } from './canvasClipboard'
import { GestureSelectTool } from './gestureSelect'
import { overrides } from './overrides'
import { CommentShapeUtil, CommentTool } from './shapes/CommentShape'
import { AudioShapeUtil, HtmlShapeUtil, LottieShapeUtil, ModelShapeUtil } from './shapes/EmbedShapes'
import { DoodleShapeUtil, DoodleTool } from './shapes/DoodleShape'
import { GenBlockShapeUtil, QrShapeUtil } from './shapes/ComposeShapes'
import { TextShapeUtil, TextTool } from './shapes/TextShape'
import { PenTool } from './shapes/PenTool'
import { VectorShapeUtil, VectorTool } from './shapes/VectorShape'
import { ArtboardShapeUtil } from './shapes/ArtboardShape'
import { GeneratorShapeUtil } from './shapes/GeneratorShape'
import { MockupShapeUtil } from './shapes/MockupShape'
import { HoverVideoShapeUtil } from './shapes/VideoShape'
import { SourceImageShapeUtil } from './shapes/ImageShape'
import { ActionPanel } from './ui/ActionPanel'
import { ActionPick } from './ui/ActionPick'
import { ActionsDialog } from './ui/ActionsDialog'
import { AdjustPanel } from './ui/AdjustPanel'
import { AgentPanel, chatViewAtom, type ChatView } from './ui/AgentPanel'
import { dockAtom } from './ui/chatDock'
import { BatchRename } from './ui/BatchRename'
import { CanvasMenu } from './ui/CanvasMenu'
import { CanvasTools } from './ui/CanvasTools'
import { CommentPanel } from './ui/CommentPanel'
import { Confirm } from './ui/Confirm'
import { Dock } from './ui/Dock'
import { DropHandlers } from './ui/DropHandlers'
import { ErrorToasts, reportError } from './ui/ErrorToasts'
import { EmbedToolbar, HtmlPreview } from './ui/EmbedToolbar'
import { Effects } from './ui/Effects'
import { FilmPanel } from './ui/FilmPanel'
import { HistoryDialog } from './ui/HistoryDialog'
import { AudioDialog } from './ui/AudioDialog'
import { ExportDialog } from './ui/ExportDialog'
import { MockupPanel } from './ui/MockupPanel'
import { PathEditor } from './ui/PathEditor'
import { FrameToolbar, registerFrameRules } from './ui/FrameToolbar'
import { EditLayers } from './ui/EditLayers'
import { GenPanel } from './ui/GenPanel'
import { CanvasPick } from './ui/CanvasPick'
import { CanvasChat } from './ui/CanvasChat'
import { CropBar } from './ui/CropBar'
import { ImageToolbar, registerCropRule } from './ui/ImageToolbar'
import { InfoDialog } from './ui/InfoDialog'
import { KitEditor } from './ui/KitEditor'
import { NoticeCenter } from './ui/NoticeCenter'
import { loadNotices } from './notices'
import { startScheduler } from './schedules'
import { startProactive } from './proactive'
import { startChatFrames } from './chatFrame'
import { ScheduleDialog } from './ui/ScheduleDialog'
import { startBot } from './bot'
import { watchWake } from './ws'
import { registerCommandBus } from './botCommands'
import { BotSettings } from './ui/BotSettings'
import { TaskDetails } from './ui/TaskDetails'
import { InpaintPanel } from './ui/InpaintPanel'
import { SkillsDialog } from './ui/SkillsDialog'
import { Slideshow } from './ui/Slideshow'
import { SmudgePanel } from './ui/SmudgePanel'
import { Lightbox } from './ui/Lightbox'
import { Icons } from './ui/icons'
import { MemoryDialog } from './ui/MemoryDialog'
import { WorkflowsDialog } from './ui/WorkflowsDialog'
import { ModePanel } from './ui/ModePanel'
import { MultiToolbar } from './ui/MultiToolbar'
import { ProjectHeader } from './ui/ProjectHeader'
import { SelectionLabel } from './ui/SelectionLabel'
import { Shortcuts } from './ui/Shortcuts'
import { StylePanel } from './ui/StylePanel'
import { SidePanel } from './ui/SidePanel'
import { ShapeToolbar, TextToolbar } from './ui/StyleToolbars'
import { TopBar } from './ui/TopBar'
import { VideoEditor } from './ui/VideoEditor'
import { VideoToolbar } from './ui/VideoToolbar'
import { Zoom } from './ui/Zoom'
import { lang, t } from './i18n'
import { uuid } from './id'

const CHANNEL = 'comfyart-projects'
const TAB = uuid()
const assetUrls = getAssetUrlsByImport()

watchStaleBuild()
watchWake()
const shapeUtils = [ArtboardShapeUtil, GeneratorShapeUtil, CommentShapeUtil, DoodleShapeUtil, TextShapeUtil, VectorShapeUtil, LottieShapeUtil, ModelShapeUtil, HtmlShapeUtil, AudioShapeUtil, MockupShapeUtil, GenBlockShapeUtil, QrShapeUtil, HoverVideoShapeUtil, SourceImageShapeUtil]
const tools = [GestureSelectTool, CommentTool, DoodleTool, TextTool, VectorTool, PenTool]
const getShapeVisibility = (shape: TLShape) => (shape.meta.hidden ? 'hidden' as const : 'inherit' as const)

const components: TLComponents = {
  ContextMenu: CanvasMenu,
  Toolbar: null,
  StylePanel: null,
  MainMenu: null,
  PageMenu: null,
  NavigationPanel: null,
  HelpMenu: null,
  ActionsMenu: null,
  QuickActions: null,
  ImageToolbar: null,
  VideoToolbar: null,
  MenuPanel: null,
  TopPanel: null,
  SharePanel: null,
  HelperButtons: null,
  DebugPanel: null,
  DebugMenu: null,
  Minimap: null,
}

const assets: TLAssetStore = {
  async upload(_asset, file) {
    const ref = await uploadImage(file, file.name || 'image.png')
    return { src: viewUrl(ref) }
  },
  resolve(asset, ctx) {
    const src = asset.props.src
    if (!src || ctx.shouldResolveToOriginal || asset.type !== 'image') return src
    if (asset.props.mimeType === 'image/svg+xml') return svgRaster(src, asset.props.w, asset.props.h, ctx.steppedScreenScale * ctx.dpr)
    const size = thumbSize(Math.max(asset.props.w, asset.props.h) * ctx.steppedScreenScale * ctx.dpr)
    return size && isViewUrl(src) && !asset.props.isAnimated ? thumbUrl(src, size) : src
  },
}

export function App({ id }: { id: string }) {
  const [editor, setEditor] = useState<Editor | null>(null)
  const setError = reportError
  const chat = useValue(chatViewAtom)
  const setChat = (view: ChatView) => chatViewAtom.set(view)
  const [stale, setStale] = useState(false)
  const staleRef = useRef(false)
  const staleBuild = useValue(staleBuildAtom)
  const dock = useValue(dockAtom)
  const dark = useValue('dark mode', () => editor?.user.getIsDarkMode() ?? false, [editor])

  useEffect(() => {
    if (editor) markDark(dark)
  }, [editor, dark])

  useEffect(() => {
    void Promise.all([loadMemory(), loadCustomWorkflows(), loadActions(), loadSources(), loadModels(), loadNotices(), loadInstances(), loadFilms()]).catch((e) => setError(String(e)))
  }, [])
  useEffect(watchSources, [])

  const onMount = useCallback((ed: Editor) => {
    ed.user.updateUserPreferences({ colorScheme: themeAtom.get(), locale: lang === 'zh' ? 'zh-cn' : 'en' })
    setEditor(ed)
    const stopFrames = registerFrameRules(ed)
    const stopCrop = registerCropRule(ed)
    const stopGestures = registerGestures(ed)
    const stopClipboard = registerClipboard(ed)
    const stopUse = trackCanvasUse(ed)
    return () => { stopFrames(); stopCrop(); stopGestures(); stopUse(); stopClipboard() }
  }, [])

  useEffect(() => {
    if (!editor) return
    let alive = true
    let stopJobs = () => { }
    let stopMentions = () => { }
    let stopScheduler = () => { }
    let stopProactive = () => { }
    let stopChatFrames = () => { }
    let stopCommands = () => { }
    let stopAutosave = () => { }
    const saved = savedSession(id)
    if (!hasHandoff()) restorePanel(saved)
    const viewReady = atom('view ready', false)
    const stopSession = trackSession(editor, id, saved, () => viewReady.get(), () => staleRef.current)
    const stopBot = startBot(id, () => staleRef.current)
    Promise.all([loadProject(id), loadLibrary()])
      .then(([snap]) => {
        if (!alive) return
        if (snap) loadSnapshot(editor.store, snap)
        const doc = editor.getDocumentSettings()
        const kit = new URL(location.href).searchParams.get('kit')
        if (!snap && !('brandKit' in doc.meta)) editor.updateDocumentSettings({ meta: { ...doc.meta, brandKit: kit ?? defaultKitId() } })
        if (kit) {
          const url = new URL(location.href)
          url.searchParams.delete('kit')
          history.replaceState(null, '', url)
        }
        for (const page of editor.getPages()) {
          if (/^Page \d+$/.test(page.name)) editor.renamePage(page.id, page.name.replace('Page', t('app.page')))
        }
        const restored = restoreView(editor, saved)
        const content = editor.getCurrentPageBounds()
        if (!restored && content) editor.zoomToBounds(content, { targetZoom: 1 })
        editor.clearHistory()
        viewReady.set(true)
        stopJobs = resumeJobs(editor, setError)
        stopMentions = trackMentions(editor)
        stopScheduler = startScheduler(editor, setError)
        stopProactive = startProactive(editor, setError)
        stopChatFrames = startChatFrames(editor)
        stopCommands = registerCommandBus(editor, id, () => staleRef.current, setError)
        const autosave = startAutosave(editor, id, () => !staleRef.current, () => channel.postMessage({ project: id, tab: TAB }))
        stopAutosave = autosave.stop
        const url = new URL(location.href)
        if (url.searchParams.has(NEW_PARAM)) {
          void autosave.save()
          url.searchParams.delete(NEW_PARAM)
          history.replaceState(null, '', url)
        }
        takeHandoff(editor, setError).catch((e) => setError(errorText(e)))
      })
      .catch((e) => setError(String(e)))
    const channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = (e: MessageEvent<{ project: string; tab: string }>) => {
      if (e.data.project !== id || e.data.tab === TAB) return
      staleRef.current = true
      setStale(true)
    }
    return () => {
      alive = false
      stopJobs()
      stopMentions()
      stopScheduler()
      stopProactive()
      stopChatFrames()
      stopCommands()
      stopBot()
      channel.close()
      stopAutosave()
      stopSession()
    }
  }, [editor, id])

  return (
    <div className="ca-root" data-chat={chat} data-dock={dock}>
      {editor && chat !== 'closed' && (
        <AgentPanel
          editor={editor}
          projectId={id}
          max={chat === 'max'}
          onMax={() => setChat(chat === 'max' ? 'open' : 'max')}
          onCollapse={() => setChat('closed')}
          onError={setError}
        />
      )}
      <div className="ca-main">
        {editor && (
          <TopBar
            editor={editor}
            left={chat === 'closed' && (
              <ProjectHeader editor={editor} projectId={id}>
                <NoticeCenter editor={editor} />
                <button type="button" className="ca-bar__btn ca-bar__btn--icon" title={t('app.expandChat')} onClick={() => setChat('open')}>
                  <span className="ca-icon">{dock === 'left' ? Icons.panel : Icons.panelRight}</span>
                </button>
              </ProjectHeader>
            )}
          />
        )}
        <div className="ca-body">
          {editor && <SidePanel editor={editor} left onError={setError} />}
          <div className="ca-canvas">
            <Tldraw
              assets={assets}
              assetUrls={assetUrls}
              maxAssetSize={maxUploadSize()}
              shapeUtils={shapeUtils}
              tools={tools}
              components={components}
              overrides={overrides}
              getShapeVisibility={getShapeVisibility}
              onMount={onMount}
            >
              <ErrorToasts />
              <DropHandlers onError={setError} />
              <SelectionLabel />
              <EditLayers />
              <ImageToolbar onError={setError} />
              <CropBar />
              <MockupPanel onError={setError} />
              <PathEditor />
              <ModePanel onError={setError} />
              <AdjustPanel onError={setError} />
              <InpaintPanel onError={setError} />
              <SmudgePanel onError={setError} />
              <StylePanel onError={setError} />
              <ActionPanel onError={setError} />
              <ActionPick onError={setError} />
              <FilmPanel onError={setError} />
              <Effects />
              <VideoToolbar onError={setError} />
              <GenPanel onError={setError} />
              <CanvasPick onError={setError} />
              <CanvasChat onError={setError} />
              <CommentPanel onError={setError} />
              <MultiToolbar onError={setError} />
              <TextToolbar onError={setError} />
              <ShapeToolbar />
              <FrameToolbar onError={setError} />
              <EmbedToolbar onError={setError} />
              <Dock onError={setError} />
              <CanvasTools zoom={<Zoom />} />
            </Tldraw>
          </div>
          {editor && <SidePanel editor={editor} onError={setError} />}
        </div>
      </div>
      <Shortcuts />
      <KitEditor onError={setError} />
      <ActionsDialog onError={setError} />
      <Confirm />
      {editor && <BatchRename editor={editor} />}
      {editor && <Lightbox editor={editor} />}
      {editor && <Slideshow editor={editor} />}
      {editor && <HtmlPreview editor={editor} />}
      {editor && <InfoDialog editor={editor} onError={setError} />}
      {editor && <TaskDetails editor={editor} />}
      {editor && <ScheduleDialog editor={editor} onError={setError} />}
      <BotSettings onError={setError} />
      {editor && <VideoEditor editor={editor} onError={setError} />}
      <MemoryDialog onError={setError} />
      <WorkflowsDialog onError={setError} />
      <SkillsDialog onError={setError} />
      {editor && <HistoryDialog editor={editor} projectId={id} onError={setError} />}
      {editor && <ExportDialog editor={editor} onError={setError} />}
      {editor && <AudioDialog editor={editor} onError={setError} />}
      {(stale || staleBuild) && (
        <div className="ca-stale">
          <span>{t(stale ? 'app.yourFileVersionIsOut' : 'app.newVersion')}</span>
          <button type="button" className="ca-panel__primary" onClick={() => location.reload()}>{t('app.refresh')}</button>
        </div>
      )}
    </div>
  )
}
