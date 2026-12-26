import { useRef, useState } from 'react'
import { useEditor, useValue } from 'tldraw'

import { cloudMode, refKind, thumbUrl, uploadImage, validTarget, viewUrl } from '../comfy'
import { planStoryboard } from '../agent'
import { baseOf, colorsOf, durationRangeOf, firstFrameOf, generate, isMediaRefs, lastFrameOf, motionOf, refSlotsOf, refsOf, refTag, runOnOf, scenesOf, speechOf, targetSize, videoModeOf, videoModesOf, type VideoMode } from '../generate'
import { canvasPickAtom, fillTarget, maxRefsOf, type Target } from '../genInputs'
import { KIND_COLORS } from '../mentions'
import { itemImages, libraryAtom } from '../library'
import { DEFAULT_STRENGTH, modeOf, modesFor, refControlsOf, refModeFor, refModesOf, refStrengthsOf, usableRefs } from '../refModes'
import { RefControls } from './RefControls'
import { errorText, jobOf } from '../jobs'
import { askedChat } from '../bot'
import type { GeneratorShape } from '../shapes/GeneratorShape'
import { generatorModels, isVideo, modelOf, MOTION } from '../models'
import { actionStateOf } from '../actionRun'
import { actionOfModel, lastValues, rememberValues } from '../customActions'
import { ActionGenFields, actionReady } from './ActionGenFields'
import { actionPickAtom } from './actionState'
import { instancesAtom } from '../instances'
import { AssetGrid } from './AssetPicker'
import { ColorPicker } from './ColorPicker'
import { AdvancedPill } from './GenAdvanced'
import { ModelPill, RunOnPill, SettingsPill } from './GenSettings'
import { Icons } from './icons'
import { StoryboardEditor } from './StoryboardEditor'
import { Popover } from './Popover'
import { PromptEditor, RefMedia } from './PromptEditor'
import { useElementSize, useSelectedGenerator, useSelectionRect } from './selection'
import { t } from '../i18n'

const GAP = 12
const EDGE = 8

export function GenPanel({ onError }: { onError: (msg: string) => void }) {
  const editor = useEditor()
  const shape = useSelectedGenerator()
  const rect = useSelectionRect()
  const panel = useRef<HTMLDivElement>(null)
  const size = useElementSize(panel, { w: 540, h: 160 })
  const [pick, setPick] = useState<{ to: Target; view: 'menu' | 'assets' | 'library' } | null>(null)
  const [modeOpen, setModeOpen] = useState<string | null>(null)
  const [smart, setSmart] = useState(false)
  const dragFrom = useRef<{ src: string; x: number; y: number } | null>(null)
  const [drag, setDrag] = useState<{ src: string; over: string | null } | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const uploadTo = useRef<Target>('ref')
  const models = useValue('gen models', () => generatorModels(!!shape && isVideo(shape.props.workflow)), [shape?.props.workflow])
  const action = useValue('gen action', () => (shape ? actionOfModel(shape.props.workflow) : null), [shape?.props.workflow])
  const running = useValue('gen running', () => !!shape && !!(jobOf(editor.getShape(shape.id) ?? shape) || askedChat(shape)), [editor, shape])
  const canvasPick = useValue(canvasPickAtom)
  const actionPick = useValue(actionPickAtom)
  const lan = useValue('gen lan', () => !cloudMode() && instancesAtom.get().some((i) => i.enabled), [])
  const library = useValue('library images', () => libraryAtom.get().filter((x) => itemImages(x).length), [])

  if (!shape || !rect || running || canvasPick || actionPick) return null
  const p = shape.props
  const update = (patch: Partial<GeneratorShape['props']>) => {
    const next = { ...p, ...patch }
    if (patch.ratio || patch.cw || patch.ch || patch.resolution || patch.workflow) {
      const [w, h] = targetSize(next)
      Object.assign(next, { w, h })
    }
    editor.updateShape<GeneratorShape>({ id: shape.id, type: shape.type, props: next })
  }
  const motionFilm = p.workflow === MOTION
  const video = isVideo(p.workflow)
  const refs = refsOf(shape)
  const vmode = video ? videoModeOf(shape) : null
  const vmodes = video ? videoModesOf(p.workflow) : []
  const maxRefs = maxRefsOf(shape)
  const motion = motionOf(shape)
  const speech = speechOf(shape)
  const modes = refModesOf(shape)
  const strengths = refStrengthsOf(shape)
  const controls = refControlsOf(shape)
  const colors = colorsOf(shape)
  const setMeta = (patch: Record<string, unknown>) => editor.updateShape<GeneratorShape>({ id: shape.id, type: shape.type, meta: { ...shape.meta, ...patch } as GeneratorShape['meta'] })
  const setRefs = (next: string[]) => setMeta({ refs: next })
  const setColors = (next: string[]) => setMeta({ colors: next })
  const base = baseOf(shape)
  const last = lastFrameOf(shape)
  const first = firstFrameOf(shape)
  const media = isMediaRefs(shape)
  const showRefs = !video || media
  const slots = refSlotsOf(shape)
  const moveRef = (from: string, to: string) => {
    const next = refs.filter((x) => x !== from)
    next.splice(refs.indexOf(to) > refs.indexOf(from) ? next.indexOf(to) + 1 : next.indexOf(to), 0, from)
    setRefs(next)
  }
  const fill = (to: Target, srcs: string[]) => fillTarget(editor, shape.id, to, srcs)
  const upload = async (files: FileList | null) => {
    const to = uploadTo.current
    const srcs: string[] = []
    for (const f of Array.from(files ?? []).slice(0, to === 'ref' ? undefined : 1)) srcs.push(viewUrl(await uploadImage(f, f.name)))
    await fill(to, srcs)
  }
  const accepts: Partial<Record<Target, string>> = { motion: 'video/*', speech: 'audio/*', ...(media ? { ref: 'image/*,video/*,audio/*' } : {}) }
  const assetKind = (to: Target) => (to === 'motion' ? 'video' : to === 'speech' ? null : to === 'ref' && media ? 'all' : 'image')
  const pickFailed = (e: unknown) => onError(errorText(e))
  const imagePicker = (to: Target, label: string) => {
    const kind = assetKind(to)
    const icon = to === 'motion' ? Icons.video : to === 'speech' ? Icons.music : Icons.image
    return (
      <Popover
        open={pick?.to === to}
        onOpenChange={(o) => setPick(o ? { to, view: 'menu' } : null)}
        contentKey={pick?.to === to ? pick.view : 'menu'}
        trigger={({ toggle }) => (
          <button type="button" className="ca-gen__refadd" title={label} onClick={toggle}>
            <span className="ca-icon">{icon}</span><span>{label}</span>
          </button>
        )}
      >
        {pick?.view === 'assets' && kind ? (
          <div className="ca-menu ca-assets-pop"><AssetGrid only={kind === 'all' ? undefined : kind} onPick={(item) => { setPick(null); fill(to, [item.src]).catch(pickFailed) }} /></div>
        ) : pick?.view === 'library' ? (
          <div className="ca-menu ca-assets-pop ca-libpick">
            {library.map((item) => (
              <div key={item.id}>
                <div className="ca-gen__label">{item.name}</div>
                <div className="ca-assets__grid">
                  {itemImages(item).map((src) => (
                    <button key={src} type="button" className="ca-side__cell" onClick={() => { setPick(null); fill(to, [src]).catch(pickFailed) }}><img src={thumbUrl(src)} alt="" loading="lazy" /></button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="ca-menu">
            <button type="button" className="ca-menu__item" onClick={() => { setPick(null); uploadTo.current = to; if (file.current) { file.current.multiple = to === 'ref'; file.current.accept = accepts[to] ?? 'image/*'; file.current.click() } }}>
              <span className="ca-icon">{Icons.upload}</span><span className="ca-menu__grow">{kind === 'image' ? t('genPanel.uploadImage') : t('genPanel.uploadFile')}</span>
            </button>
            {kind && (
              <button type="button" className="ca-menu__item" onClick={() => setPick({ to, view: 'assets' })}>
                <span className="ca-icon">{Icons.files}</span><span className="ca-menu__grow">{t('genPanel.chooseFromAssets')}</span><span className="ca-icon">{Icons.next}</span>
              </button>
            )}
            {(kind === 'image' || kind === 'all') && library.length > 0 && (
              <button type="button" className="ca-menu__item" onClick={() => setPick({ to, view: 'library' })}>
                <span className="ca-icon">{Icons.folder}</span><span className="ca-menu__grow">{t('genPanel.chooseFromLibrary')}</span><span className="ca-icon">{Icons.next}</span>
              </button>
            )}
            <button type="button" className="ca-menu__item" onClick={() => { setPick(null); canvasPickAtom.set({ id: shape.id, to }) }}>
              <span className="ca-icon">{Icons.select}</span><span className="ca-menu__grow">{t('genPanel.chooseFromCanvas')}</span>
            </button>
          </div>
        )}
      </Popover>
    )
  }
  const slot = (src: string, label: string, clear: () => void) => (
    <span className="ca-gen__ref"><RefMedia src={src} /><span className="ca-gen__refmode">{label}</span><button type="button" title={t('common.remove')} onClick={clear}>{Icons.close}</button></span>
  )

  const story = vmode === 'story'
  const durations = durationRangeOf(shape)
  const scenes = scenesOf(shape)
  const ready = action ? actionReady(shape, action) : story ? scenes.some((sc) => sc.prompt.trim())
    : vmode === 'motion' ? !!(first && motion)
      : vmode === 'lipsync' ? !!(first && speech)
        : !!p.prompt.trim()
  const setScenes = (next: typeof scenes) => setMeta({ scenes: next })
  const setMode = (videoMode: VideoMode) => setMeta({
    videoMode,
    firstFrame: first,
    ...(videoMode === 'story' && !scenes.length ? { scenes: [{ prompt: p.prompt, duration: p.duration }] } : {}),
  })
  const smartSplit = async () => {
    setSmart(true)
    try {
      const planned = await planStoryboard(scenes.map((sc) => sc.prompt).filter(Boolean).join('\n'), durations)
      if (planned.length) setScenes(planned)
    } catch (e) {
      onError(errorText(e))
    } finally {
      setSmart(false)
    }
  }
  const submit = () => {
    if (!ready) return
    if (action) rememberValues(action.id, actionStateOf(shape).values)
    generate(editor, shape, onError).catch((e) => onError(errorText(e)))
  }
  const pickModel = (id: string) => {
    const def = actionOfModel(id)
    if (def && def.id !== action?.id) setMeta({ action: { values: lastValues(def), sources: {} } })
    update({ workflow: id })
  }

  const host = editor.getContainer().getBoundingClientRect()
  const left = Math.min(Math.max((rect.l + rect.r) / 2 - size.w / 2, EDGE), host.width - size.w - EDGE)
  const floor = host.height - 72 - size.h
  const top = Math.max(EDGE, Math.min(rect.b + GAP, floor))
  const model = modelOf(p.workflow) ?? models[0]
  const available = modesFor(model)
  const modeFor = (src: string) => refModeFor(model, modes[src])?.id
  const used = usableRefs(model, refs, modes).map((r) => r.src)
  const unusedReason = (src: string) => available.length
    ? t('genPanel.refModeNotSupported', model.label, modeOf(modes[src]).label)
    : t('genPanel.refNotSupported', model.label)
  const send = (
    <button type="button" className="ca-gen__send" disabled={!ready} title={t('common.generate')} onClick={submit}>
      <span className="ca-icon">{Icons.send}</span>
    </button>
  )

  if (action) {
    return (
      <div ref={panel} className="ca-gen" data-lan={lan || undefined} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
        <ActionGenFields shape={shape} def={action} onSubmit={submit} onError={onError} />
        <div className="ca-gen__foot">
          <div className="ca-gen__spacer" />
          {lan && <RunOnPill runOn={validTarget(shape.meta.runOn)} onPick={(runOn) => setMeta({ runOn })} />}
          <ModelPill models={models} model={model} runOn={runOnOf(shape)} onPick={pickModel} />
          {send}
        </div>
      </div>
    )
  }

  return (
    <div ref={panel} className="ca-gen" data-lan={lan || undefined} style={{ left, top }} onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="ca-gen__refs">
        {showRefs && refs.map((src) => (
          <span
            key={src}
            className="ca-gen__ref"
            data-off={video || used.includes(src) ? undefined : true}
            title={video || used.includes(src) ? undefined : unusedReason(src)}
            data-src={src}
            data-drag={drag?.src === src || undefined}
            data-drop={(drag && drag.over === src && drag.src !== src) || undefined}
            onPointerDown={(e) => {
              if ((e.target as Element).closest('button, .ca-gen__refmode')) return
              dragFrom.current = { src, x: e.clientX, y: e.clientY }
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              const from = dragFrom.current
              if (!from || (!drag && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4)) return
              setDrag({ src: from.src, over: document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.ca-gen .ca-gen__ref')?.dataset.src ?? null })
            }}
            onPointerUp={() => {
              if (drag?.over && drag.over !== drag.src) moveRef(drag.src, drag.over)
              dragFrom.current = null
              setDrag(null)
            }}
            onPointerCancel={() => { dragFrom.current = null; setDrag(null) }}
          >
            <RefMedia src={src} />
            {slots?.[refKind(src)].includes(src) && (
              <span className="ca-gen__refnum" style={{ background: KIND_COLORS[refKind(src)] }}>{refTag(refKind(src), slots[refKind(src)].indexOf(src) + 1)}</span>
            )}
            <button type="button" title={t('common.remove')} onClick={() => setRefs(refs.filter((x) => x !== src))}>{Icons.close}</button>
            {!video && !available.length && <span className="ca-gen__refmode">{t('genPanel.refUnused')}</span>}
            {!video && available.length > 0 && (
              <Popover
                open={modeOpen === src}
                onOpenChange={(o) => setModeOpen(o ? src : null)}
                trigger={({ toggle }) => <span className="ca-gen__refmode" onClick={toggle}>{used.includes(src) ? modeOf(modeFor(src)).label : t('genPanel.refUnused')}</span>}
              >
                <div className="ca-menu ca-refmodes">
                  {[t('common.reference'), t('refModes.structure'), t('refModes.color')].map((group) => available.some((m) => m.group === group) && (
                    <div key={group}>
                      <div className="ca-gen__label">{group}</div>
                      {available.filter((m) => m.group === group).map((m) => (
                        <button key={m.id} type="button" className="ca-menu__item" onClick={() => setMeta({ refModes: { ...modes, [src]: m.id } })}>
                          <span className="ca-menu__grow">{m.label}{m.download && <span className="ca-model__tag">{t('genPanel.modelWillDownloadOnFirst')}</span>}</span>
                          {modeFor(src) === m.id && <span className="ca-icon">{Icons.check}</span>}
                        </button>
                      ))}
                    </div>
                  ))}
                  {model.control && modeOf(modeFor(src)).control && (
                    <>
                      <label className="ca-panel__row">
                        <span>{t('genPanel.referenceStrength')}</span>
                        <input type="range" min={10} max={150} value={strengths[src] ?? DEFAULT_STRENGTH} onChange={(e) => setMeta({ refStrengths: { ...strengths, [src]: Number(e.target.value) } })} />
                        <span className="ca-panel__val">{strengths[src] ?? DEFAULT_STRENGTH}</span>
                      </label>
                      <RefControls src={src} mode={modeOf(modeFor(src))} value={controls[src]} onChange={(c) => setMeta({ refControls: { ...controls, [src]: c } })} onError={onError} />
                    </>
                  )}
                </div>
              </Popover>
            )}
          </span>
        ))}
        {showRefs && refs.length < maxRefs && (video || available.length > 0) && imagePicker('ref', media ? t('genPanel.addReference') : t('genPanel.referenceImage'))}
        {video && !media && (() => {
          const label = vmode === 'motion' ? t('genPanel.character') : vmode === 'lipsync' ? t('genPanel.portrait') : t('genPanel.firstFrame')
          return first ? slot(first, label, () => setMeta({ firstFrame: null })) : imagePicker('first', label)
        })()}
        {!video && (
          <div className="ca-gen__colors">
            {colors.map((c, i) => (
              <span key={i} className="ca-gen__color">
                <ColorPicker value={c} title={t('genPanel.colorReference')} onChange={(v) => setColors(colors.map((x, j) => (j === i ? v : x)))} />
                <button type="button" title={t('common.remove')} onClick={() => setColors(colors.filter((_, j) => j !== i))}>{Icons.close}</button>
              </span>
            ))}
            <button type="button" className="ca-gen__refadd" title={t('genPanel.colorReference')} onClick={() => setColors([...colors, '#1E88E5'])}>
              <span className="ca-icon">{Icons.palette}</span><span>{t('genPanel.colorReference')}</span>
            </button>
          </div>
        )}
        {vmode === 'frames' && (last ? slot(last, t('genPanel.lastFrame'), () => setMeta({ lastFrame: null })) : imagePicker('last', t('genPanel.lastFrame')))}
        {vmode === 'motion' && (motion ? slot(motion, t('genPanel.motionVideo'), () => setMeta({ motion: null })) : imagePicker('motion', t('genPanel.motionVideo')))}
        {vmode === 'lipsync' && (speech ? slot(speech, t('genPanel.speechAudio'), () => setMeta({ speech: null })) : imagePicker('speech', t('genPanel.speechAudio')))}
        {!video && (base ? slot(base.src, t('genPanel.baseImage'), () => setMeta({ base: null })) : !model.noBase && imagePicker('base', t('genPanel.baseImage')))}
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void upload(e.target.files).catch((err) => onError(String(err))); e.target.value = '' }} />
      </div>
      {video && !motionFilm && (
        <div className="ca-panel__chips ca-gen__modes">
          {vmodes.includes('frames') && <button type="button" className="ca-panel__chip" data-on={vmode === 'frames' || undefined} onClick={() => setMode('frames')}>{t('genPanel.firstLastFrame')}</button>}
          {vmodes.includes('refs') && <button type="button" className="ca-panel__chip" data-on={media || undefined} onClick={() => setMode('refs')}>{t('genPanel.referenceToVideo')}</button>}
          {vmodes.includes('motion') && <button type="button" className="ca-panel__chip" data-on={vmode === 'motion' || undefined} onClick={() => setMode('motion')}>{t('genPanel.motionControl')}</button>}
          {vmodes.includes('lipsync') && <button type="button" className="ca-panel__chip" data-on={vmode === 'lipsync' || undefined} onClick={() => setMode('lipsync')}>{t('genPanel.lipSync')}</button>}
          {vmodes.includes('story') && <button type="button" className="ca-panel__chip" data-on={story || undefined} onClick={() => setMode('story')}>{t('genPanel.storyboard')}</button>}
        </div>
      )}
      {base && !video && (
        <label className="ca-panel__row"><span>{t('genPanel.strength')}</span><input type="range" min={10} max={100} value={base.strength} onChange={(e) => setMeta({ strength: Number(e.target.value) })} /><span className="ca-panel__val">{base.strength}</span></label>
      )}
      {story ? <StoryboardEditor scenes={scenes} durations={durations} onChange={setScenes} onSmart={() => void smartSplit()} smartBusy={smart} /> : <PromptEditor
        key={shape.id}
        value={p.prompt}
        slots={slots}
        placeholder={t(motionFilm ? 'motion.prompt' : 'genPanel.whatDoYouWantTo')}
        onChange={(prompt) => update({ prompt })}
        onSubmit={submit}
        onDelete={() => editor.deleteShape(shape.id)}
      />}
      <div className="ca-gen__foot">
        <SettingsPill p={p} video={video} quality={!!model.steps} durations={durations} update={update} />
        {!motionFilm && <AdvancedPill shape={shape} model={model} setMeta={setMeta} />}
        <div className="ca-gen__spacer" />
        {lan && !motionFilm && <RunOnPill runOn={validTarget(shape.meta.runOn)} onPick={(runOn) => setMeta({ runOn })} />}
        <ModelPill models={models} model={model} runOn={runOnOf(shape)} onPick={pickModel} />
        {send}
      </div>
    </div>
  )
}
