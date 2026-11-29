import { useEditor } from 'tldraw'

import { isMediaKind, promptInput } from '../actionkit/io'
import { ParamsForm } from '../actionkit/ParamsForm'
import type { ActionDef } from '../actionkit/types'
import { actionStateOf } from '../actionRun'
import type { GeneratorShape } from '../shapes/GeneratorShape'
import { t } from '../i18n'
import { ACTION_UI } from './ActionControls'
import { MediaPick } from './ActionPick'
import { isEnter } from './keys'

export function actionReady(shape: GeneratorShape, def: ActionDef): boolean {
  const { sources } = actionStateOf(shape)
  const prompt = promptInput(def.io)
  return (!prompt?.required || !!shape.props.prompt.trim()) && def.io.inputs.every((it) => !isMediaKind(it.kind) || !it.required || !!sources[it.key])
}

export function ActionGenFields({ shape, def, onSubmit, onError }: { shape: GeneratorShape; def: ActionDef; onSubmit: () => void; onError: (msg: string) => void }) {
  const editor = useEditor()
  const state = actionStateOf(shape)
  const prompt = promptInput(def.io)
  const media = def.io.inputs.filter((it) => isMediaKind(it.kind))
  const setValues = (values: typeof state.values) => editor.updateShape<GeneratorShape>({ id: shape.id, type: shape.type, meta: { ...shape.meta, action: { ...state, values } as any } })
  return (
    <>
      {def.description && <div className="ca-chat__hint">{def.description}</div>}
      {media.length > 0 && (
        <div className="ca-gen__refs">
          {media.map((it) => <MediaPick key={it.key} host={shape.id} input={it} src={state.sources[it.key]} onError={onError} />)}
        </div>
      )}
      {prompt && (
        <textarea
          autoFocus
          className="ca-gen__prompt"
          value={shape.props.prompt}
          placeholder={prompt.label || t('genPanel.whatDoYouWantTo')}
          onChange={(e) => editor.updateShape<GeneratorShape>({ id: shape.id, type: shape.type, props: { prompt: e.target.value } })}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (isEnter(e) && !e.shiftKey) {
              e.preventDefault()
              onSubmit()
            }
          }}
        />
      )}
      <div className="ca-action__form">
        <ParamsForm io={def.io} values={state.values} onChange={setValues} t={t} ui={ACTION_UI} />
      </div>
    </>
  )
}
