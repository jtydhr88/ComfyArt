export interface AudioProbe {
  webkitAudioDecodedByteCount?: number
  mozHasAudio?: boolean
  audioTracks?: { length: number }
}

export const hasAudio = (video: AudioProbe) => !!(video.webkitAudioDecodedByteCount || video.mozHasAudio || video.audioTracks?.length)

export function soundingAfter<T>(current: T | null, id: T, on: boolean): T | null {
  if (on) return id
  return current === id ? null : current
}
