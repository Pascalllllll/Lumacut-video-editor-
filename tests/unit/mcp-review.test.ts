import { expect, it, vi } from 'vitest'
import { createId, createProject } from '@engine/model'
import type { IpcEventPayload } from '@shared/ipc'
import { defaultSettings } from '@shared/settings'
import { answerReview, startMcpBridge, useReview } from '../../src/renderer/src/lib/mcp-bridge'
import { selectSequence, useProject } from '../../src/renderer/src/state/project'
import { useSettings } from '../../src/renderer/src/state/settings'

it('revokes stale and cancelled MCP proposals and never applies them to another project', () => {
  type Request = IpcEventPayload<'mcp:request'>
  const invoke = vi.fn()
  const on = vi.fn()
  vi.stubGlobal('window', { lumacut: { invoke, on } })
  try {
    useSettings.setState({
      settings: {
        ...defaultSettings,
        ai: { ...defaultSettings.ai, mcp: true, applyMode: 'auto' },
      },
    })
    startMcpBridge()
    const emit = on.mock.calls[0]![1] as (req: Request) => void
    const propose = (id: string): Request => {
      emit({ kind: 'snapshot', id })
      const { sequenceId, revision } = invoke.mock.lastCall![1]
      return {
        kind: 'apply',
        id,
        revision,
        commands: [
          {
            type: 'marker.add',
            sequenceId,
            marker: { id: createId('mrk'), name: 'Review', note: '', frame: 0, color: 'blue' },
          },
        ],
      }
    }
    emit(propose('cancelled'))
    expect(useReview.getState().review?.id).toBe('cancelled')
    emit({ kind: 'cancel', id: 'cancelled' })
    answerReview(true)
    expect(selectSequence(useProject.getState()).markers).toEqual({})

    const stale = propose('stale')
    emit(propose('pending'))
    useProject.getState().replace(createProject('Another project'), null)
    expect(useReview.getState().review).toBeNull()
    expect(invoke).toHaveBeenLastCalledWith('mcp:reply', { id: 'pending', applied: false })
    emit(stale)
    expect(useReview.getState().review).toBeNull()
    expect(invoke).toHaveBeenLastCalledWith('mcp:reply', { id: 'stale', applied: false })
    expect(selectSequence(useProject.getState()).markers).toEqual({})

    emit(propose('approved'))
    answerReview(true)
    expect(Object.values(selectSequence(useProject.getState()).markers)).toHaveLength(1)
    useProject.getState().undo()
    expect(selectSequence(useProject.getState()).markers).toEqual({})
  } finally {
    vi.unstubAllGlobals()
  }
})
