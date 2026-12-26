import type { TLShape } from 'tldraw'

import type { Film } from './actionkit/film'

type Card = Pick<TLShape, 'id' | 'type' | 'meta'>
interface Version<T> { shape: T; film: Film }

const placedFilm = (s: Card) => (s.type === 'video' ? s.meta.film as unknown as Film | undefined : undefined)

const renderingFilm = (s: Card) => {
  const job = s.meta.job as { placer?: string; extra?: { film?: Film } } | null | undefined
  return job?.placer === 'film' ? job.extra?.film : undefined
}

export function newestVersion<T extends Card>(shapes: T[], name: string): Version<T> | null {
  const versions = (filmOf: (s: T) => Film | undefined) => shapes.flatMap((shape) => {
    const film = filmOf(shape)
    return film?.film === name ? [{ shape, film }] : []
  })
  return versions(renderingFilm).at(-1)
    ?? versions(placedFilm).sort((a, b) => Number(a.shape.meta.filmAt) - Number(b.shape.meta.filmAt)).at(-1)
    ?? null
}
