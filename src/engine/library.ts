import type { Command } from './commands'
import { assetFrames } from './media'
import {
  activeSequence,
  createClip,
  createTrack,
  generatorAsset,
  type MediaAsset,
  type Project,
} from './model'
import { motionName, type Motion } from './motion'
import { secondsToWholeFrames } from './time'
import { clipEnd } from './timeline'

export function motionAsset(motion: Motion): MediaAsset {
  return {
    ...generatorAsset('motion', motionName(motion)),
    motionId: motion.id,
    alpha: motion.overlay,
  }
}

/** Never overwrite existing clips or change a user's mute/solo settings. One undo removes
 * the clip, any new track, and the media item if this was its first use. */
export function libraryPlacement(
  project: Project,
  asset: MediaAsset,
  start: number,
  trimMusic = false,
  preferredTrackId?: string,
) {
  const seq = activeSequence(project)
  const audio = asset.kind === 'audio'
  const existing = Object.values(project.media).find((m) =>
    audio
      ? m.kind === 'audio' && m.path === asset.path
      : m.generator === 'motion' && m.motionId === asset.motionId,
  )
  const commands: Command[] = []
  if (!existing) commands.push({ type: 'media.add', assets: [asset] })
  const clips = Object.values(seq.clips)
  const length = assetFrames(project, asset, seq.fps) ?? secondsToWholeFrames(5, seq.fps)
  const kind = audio ? 'audio' : 'video'
  const tracks = seq.tracks.filter((t) => t.kind === kind)
  const role = asset.tags.includes('music') ? 'music' : 'effects'
  const solo = audio && tracks.some((t) => t.solo)
  let duration = length
  if (trimMusic && audio) {
    const visible = new Set(
      seq.tracks.filter((t) => t.kind === 'video' && !t.hidden).map((t) => t.id),
    )
    const end = clips.reduce(
      (last, c) => (visible.has(c.trackId) ? Math.max(last, clipEnd(c)) : last),
      0,
    )
    if (end > start) duration = Math.min(length, end - start)
  }
  const occupied = new Set(
    clips.filter((c) => c.start < start + duration && clipEnd(c) > start).map((c) => c.trackId),
  )
  const used = new Set(clips.map((c) => c.trackId))
  // An overlay below existing footage is invisible. Keep backgrounds below titles,
  // without changing which track owns the magnetic storyline.
  const top = tracks.findLastIndex((t) => !t.hidden && occupied.has(t.id))
  const free = tracks.filter((track, i) => {
    if (track.locked || track.hidden || track.muted || occupied.has(track.id)) return false
    if (audio)
      return (!solo || track.solo) && (track.role === role || (!track.role && !used.has(track.id)))
    if (seq.magnetic && i === 0) return false
    if (track.id === preferredTrackId) return true
    return asset.alpha ? i > Math.max(top, 0) : i === (seq.magnetic ? 1 : 0)
  })
  const preferred = free.find((t) => t.id === preferredTrackId)
  let track =
    preferred ??
    (audio
      ? (free.find((t) => t.role === role) ??
        free.find((t) => t.id === seq.targets.audio) ??
        free[0])
      : free[0])
  if (!track) {
    const underlay = !audio && !asset.alpha && !seq.magnetic
    track = createTrack(kind, (audio ? 'A' : underlay ? 'Background ' : 'V') + (tracks.length + 1))
    if (audio) track.role = role
    commands.push({
      type: 'track.add',
      sequenceId: seq.id,
      track,
      ...(underlay ? { index: 0 } : {}),
    })
  } else if (audio && !track.role) {
    commands.push({ type: 'track.update', sequenceId: seq.id, trackId: track.id, patch: { role } })
  }
  const clip = createClip({
    mediaId: existing?.id ?? asset.id,
    trackId: track.id,
    start,
    duration,
    sourceIn: 0,
  })
  if (duration < length)
    clip.sound.fadeOut = Math.min(Math.floor(duration / 2), secondsToWholeFrames(1, seq.fps))
  commands.push({ type: 'clip.add', sequenceId: seq.id, clips: [clip] })
  const command: Command = { type: 'batch', label: 'Add ' + asset.name, commands }
  return { command, clip, track, silenced: solo && !track.solo }
}
