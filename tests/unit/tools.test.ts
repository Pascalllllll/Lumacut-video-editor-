import { describe, expect, it, vi } from 'vitest'
import { execute, undo, type HistoryState } from '@engine/history'
import {
  activeSequence,
  createClip,
  createProject,
  createSequence,
  generatorAsset,
  type MediaAsset,
} from '@engine/model'
import { soundLibrary } from '@shared/soundLibrary'
import { sequenceDuration } from '@engine/timeline'
import { runTool, toolSpecs, TOOLS, type ToolServices, type ToolSession } from '../../src/ai/tools'

function project() {
  const p = createProject('t')
  const seq = activeSequence(p)
  seq.fps = { num: 25, den: 1 }
  const a1 = seq.tracks.find((t) => t.kind === 'audio')!
  const asset = {
    id: 'voice',
    name: 'voice.wav',
    kind: 'audio',
    hasAudio: true,
    hasVideo: false,
    path: '/voice.wav',
    duration: 10,
  } as MediaAsset
  p.media = { voice: asset }
  const clip = createClip({
    mediaId: 'voice',
    trackId: a1.id,
    start: 0,
    duration: 250,
    sourceIn: 0,
  })
  seq.clips = { [clip.id]: clip }
  return p
}

const services: ToolServices = {
  prepareSound: async (id) => ({
    ...generatorAsset('color', id),
    generator: null,
    path: '/private/' + id + '.wav',
    tags: ['music'],
    kind: 'audio',
    hasAudio: true,
    hasVideo: false,
    duration: 40,
  }),
  // Speech from 0 to 3 s and from 6 to 10 s; silence between.
  transcribe: async () => [
    { text: 'Hello', start: 0.5, end: 1 },
    { text: 'there.', start: 1, end: 1.6 },
    { text: 'Back', start: 6.5, end: 7 },
    { text: 'again.', start: 7, end: 7.6 },
  ],
  silences: async () => [[3, 6]],
  frame: async () => '',
  stats: async () => ({ mean: [0.5, 0.5, 0.5], std: [0.2, 0.2, 0.2], low: 0, high: 1 }),
  waveform: async () => ({ rate: 100, peaks: new Uint8Array(1000) }),
}

describe('copilot tools', () => {
  it('finds assets, places music and motion in the requested sequence and undoes the batch', async () => {
    const p = project()
    const target = createSequence('Second', { fps: { num: 30, den: 1 } })
    p.sequences[target.id] = target
    const s: ToolSession = {
      project: p,
      sequenceId: target.id,
      commands: [],
      services,
      exportAfterApply: false,
    }
    const search = await runTool(s, 'search_assets', { query: 'dusk orbit', kind: 'motion' })
    expect(JSON.parse(search.text)).toEqual([expect.objectContaining({ id: 'dusk-orbit' })])
    const sounds = await runTool(s, 'search_assets', { kind: 'music' })
    expect(JSON.parse(sounds.text)).toContainEqual(
      expect.objectContaining({ id: soundLibrary()[0]!.id }),
    )
    expect(sounds.text).not.toContain('path')
    const visual = await runTool(s, 'add_asset', { asset_id: 'dusk-orbit', at: 1 })
    expect(JSON.parse(visual.text)).toMatchObject({ start: 1, duration: 5 })
    const music = await runTool(s, 'add_asset', {
      asset_id: 'amber-window',
      at: 2,
      trim_music: true,
    })
    expect(music.text).not.toContain('/private/')
    expect(JSON.parse(music.text)).toMatchObject({ start: 2, duration: 4 })
    const clip = s.project.sequences[target.id]!.clips[JSON.parse(music.text).clip_id]!
    expect(clip.sound.fadeOut).toBe(30)
    expect(s.project.sequences[target.id]!.tracks.find((t) => t.id === clip.trackId)?.role).toBe(
      'music',
    )
    expect(activeSequence(s.project)).toEqual(activeSequence(p))
    const applied = execute(
      { project: p, past: [], future: [] },
      { type: 'batch', label: 'Assets', commands: s.commands },
    )
    expect(undo(applied).project).toEqual(p)
  })

  it('rejects paths, old weekly IDs and invalid times before generation, hiding service paths on failure', async () => {
    const p = project()
    const prepareSound = vi.fn().mockRejectedValue(new Error('Failed reading /private/Sounds'))
    const s: ToolSession = {
      project: p,
      sequenceId: p.activeSequenceId,
      commands: [],
      services: { ...services, prepareSound },
      exportAfterApply: false,
    }
    for (const args of [
      { asset_id: '../key-tap', at: 0 },
      { asset_id: 'weekly-2000-01-03', at: 0 },
      { asset_id: 'key-tap', at: -1 },
      { asset_id: 'key-tap', at: 1e80 },
      { asset_id: 'key-tap', at: 0, path: '/private' },
    ])
      expect((await runTool(s, 'add_asset', args)).error).toBe(true)
    expect(prepareSound).not.toHaveBeenCalled()
    const failed = await runTool(s, 'add_asset', { asset_id: 'key-tap', at: 0 })
    expect(failed.error).toBe(true)
    expect(failed.text).not.toContain('/private')
    expect(s.commands).toHaveLength(0)
  })

  it('every tool has a JSON Schema object for its parameters', () => {
    const specs = toolSpecs()
    expect(specs).toHaveLength(TOOLS.length)
    for (const s of specs) expect(s.parameters['type']).toBe('object')
    expect(specs.map((s) => s.name)).toEqual(
      expect.arrayContaining(['get_timeline', 'remove_silences', 'generate_captions', 'export']),
    )
  })

  it('"remove silences longer than 0.7 s and add captions" lands as one undo step', async () => {
    const p = project()
    const s: ToolSession = {
      project: p,
      sequenceId: activeSequence(p).id,
      commands: [],
      services,
      exportAfterApply: false,
    }
    expect((await runTool(s, 'remove_silences', { min_seconds: 0.7 })).text).toMatch(
      /^Silences removed: 1,/,
    )
    expect((await runTool(s, 'generate_captions', {})).text).toBe('Made 2 captions.')
    const after = activeSequence(s.project)
    expect(sequenceDuration(after)).toBe(
      250 - Math.round((6 - 0.12) * 25) + Math.round((3 + 0.12) * 25),
    )
    // The second caption moved back with the cut.
    expect(after.captions.cues[1]!.start).toBeLessThan(6.5 * 25)

    let state: HistoryState = { project: p, past: [], future: [] }
    state = execute(state, { type: 'batch', label: 'Copilot', commands: s.commands })
    expect(activeSequence(state.project).captions.cues).toHaveLength(2)
    state = undo(state)
    expect(state.project).toEqual(p)
  })

  it('bad arguments come back as readable errors, not exceptions', async () => {
    const p = project()
    const s: ToolSession = {
      project: p,
      sequenceId: activeSequence(p).id,
      commands: [],
      services,
      exportAfterApply: false,
    }
    const r = await runTool(s, 'trim_clip', { clip_id: 'nope', edge: 'middle', to: -1 })
    expect(r.error).toBe(true)
    expect(r.text).toContain('arguments were not valid')
    expect((await runTool(s, 'get_clip', { clip_id: 'nope' })).text).toContain('Call get_timeline')
  })

  it('read tools describe the timeline in seconds', async () => {
    const p = project()
    const s: ToolSession = {
      project: p,
      sequenceId: activeSequence(p).id,
      commands: [],
      services,
      exportAfterApply: false,
    }
    const timeline = JSON.parse((await runTool(s, 'get_timeline', {})).text) as {
      tracks: { name: string; clips: { end: number }[] }[]
    }
    expect(timeline.tracks.find((t) => t.name === 'A1')!.clips[0]!.end).toBe(10)
  })
})
