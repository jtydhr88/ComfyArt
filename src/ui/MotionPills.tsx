import { useEffect, useState } from 'react'

import { FILM_NODE } from '../film'
import { instancesWithout } from '../instances'
import { RunOnPill } from './GenSettings'

export function FilmRunOn({ runOn, onPick }: { runOn: string | null; onPick: (runOn: string | null) => void }) {
  const [without, setWithout] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    instancesWithout(FILM_NODE).then((ids) => alive && setWithout(ids), () => undefined)
    return () => { alive = false }
  }, [])
  return <RunOnPill runOn={runOn} without={without} onPick={onPick} />
}
