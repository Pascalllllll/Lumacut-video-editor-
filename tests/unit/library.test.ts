import { expect, it } from 'vitest'
import { commandSchema } from '@engine/commands'
import { libraryPlacement, motionAsset } from '@engine/library'
import { execute, undo } from '@engine/history'
import { activeSequence, createProject, generatorAsset, type MediaAsset } from '@engine/model'
import { motions } from '@engine/motion'
import { buildScene, needsCompositor } from '@engine/scene'
import { migrateProject } from '@engine/migrations'

it('preserves omitted fields on MCP edits, including audio, links, mute, solo and track effects', () => {
  for (const change of [
    { type: 'track.update', sequenceId: 's', trackId: 'a', patch: { role: 'music' } },
    { type: 'clip.look', sequenceId: 's', clipIds: ['c'], patch: { effects: [] } },
    { type: 'clip.update', sequenceId: 's', clipIds: ['c'], patch: { angle: 1 } },
    { type: 'media.update', mediaId: 'm', patch: { name: 'Edited' } },
  ])
    expect(commandSchema.parse(change)).toStrictEqual(change)
})

it('does not replace or silence neighbouring audio, and undoes the new track with its clip', () => {
  const project = createProject('Library')
  const seq = activeSequence(project)
  const original = seq.tracks.find((t) => t.kind === 'audio')!
  original.solo = true
  const sound: MediaAsset = {
    ...generatorAsset('color', 'Music'),
    generator: null,
    kind: 'audio',
    tags: ['music'],
    hasVideo: false,
    hasAudio: true,
    path: '/track.wav',
    duration: 30,
  }
  const first = libraryPlacement(project, sound, 0)
  const before = execute({ project, past: [], future: [] }, commandSchema.parse(first.command))
  const second = libraryPlacement(before.project, sound, 40)
  expect(second.silenced).toBe(true)
  const after = execute(before, second.command)
  const updated = activeSequence(after.project)
  expect(updated.tracks.find((t) => t.id === original.id)).toMatchObject({
    solo: true,
    role: 'music',
  })
  expect(updated.clips[first.clip.id]).toEqual(first.clip)
  expect(updated.clips[second.clip.id]?.mediaId).toBe(first.clip.mediaId)
  expect(undo(after).project).toEqual(before.project)
})

it('all motion assets round trip and render at sequence resolution with no external file', () => {
  expect(new Set(motions.map((m) => m.id)).size).toBe(24)
  for (const m of motions) {
    const project = createProject('Motion')
    const { command } = libraryPlacement(project, motionAsset(m), 15)
    const state = execute({ project, past: [], future: [] }, commandSchema.parse(command))
    const next = migrateProject(JSON.parse(JSON.stringify(state.project)))
    const seq = activeSequence(next)
    expect(needsCompositor(next, seq)).toBe(true)
    expect(buildScene(next, seq, 45).items[0]).toMatchObject({
      width: seq.width,
      height: seq.height,
      source: { kind: 'motion', motion: m, seconds: 1 },
    })
  }
})

it('keeps overlays above overlapping content and backgrounds below it', () => {
  const project = createProject('Layers')
  const bg = motionAsset(motions.find((m) => !m.overlay)!)
  const overlay = motionAsset(motions.find((m) => m.overlay)!)
  let history = execute({ project, past: [], future: [] }, libraryPlacement(project, bg, 0).command)
  const original = activeSequence(history.project).tracks[0]!
  const lower = libraryPlacement(history.project, bg, 0)
  history = execute(history, lower.command)
  const upper = libraryPlacement(history.project, overlay, 0)
  history = execute(history, upper.command)
  expect(
    activeSequence(history.project)
      .tracks.filter((t) => t.kind === 'video')
      .map((t) => t.id),
  ).toEqual([lower.track.id, original.id, upper.track.id])
})

it('saves older compatible projects in version 7 and identifies motion projects as version 8', async () => {
  const { mkdtemp, readFile, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { unzipSync, strFromU8 } = await import('fflate')
  const { saveProjectFile, loadProjectFile } = await import('../../src/main/project-file')
  const dir = await mkdtemp(join(tmpdir(), 'lumacut-format-'))
  try {
    const path = join(dir, 'file.lumacut')
    const project = createProject('Compatibility')
    const edited = execute(
      { project, past: [], future: [] },
      libraryPlacement(project, motionAsset(motions[0]!), 0).command,
    )
    for (const [p, version] of [
      [project, 7],
      [edited.project, 8],
    ] as const) {
      await saveProjectFile(path, p, '1.1.0')
      const files = unzipSync(await readFile(path))
      for (const key of ['meta.json', 'project.json'])
        expect(JSON.parse(strFromU8(files[key]!)).schemaVersion).toBe(version)
      expect(await loadProjectFile(path)).toEqual(p)
    }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
