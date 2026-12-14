import { create } from 'zustand'
import type { Command } from '@engine/commands'
import { selectProject, selectSequence, useProject } from '../state/project'
import { useSettings } from '../state/settings'
import { previewCommands, type SequenceDiff } from './diff'

/** An edit from another AI tool, waiting for the user. */
type Review = { id: string; label: string; commands: Command[]; diff: SequenceDiff }

export const useReview = create<{ review: Review | null }>(() => ({ review: null }))

function apply(commands: Command[], label: string): boolean {
  return useProject.getState().dispatch({ type: 'batch', label, commands })
}

let started = false

function editsAllowed() {
  const { mcp, mcpReadOnly } = useSettings.getState().settings.ai
  return mcp && !mcpReadOnly
}

/** Answers the MCP server: the open project, and edits applied or held for review. */
export function startMcpBridge() {
  if (started) return
  started = true
  // A tool may spend minutes processing the snapshot. Never apply its result to
  // a different project, a different open sequence or a newer timeline.
  let revision = crypto.randomUUID()
  useProject.subscribe((state, previous) => {
    if (selectProject(state) === selectProject(previous)) return
    revision = crypto.randomUUID()
    answerReview(false)
  })
  useSettings.subscribe(() => {
    if (!editsAllowed()) answerReview(false)
  })
  window.lumacut.on('mcp:request', (req) => {
    const state = useProject.getState()
    if (req.kind === 'cancel') {
      if (useReview.getState().review?.id === req.id) useReview.setState({ review: null })
      return
    }
    if (req.kind === 'snapshot') {
      if (!useSettings.getState().settings.ai.mcp) {
        void window.lumacut.invoke('mcp:reply', { id: req.id })
        return
      }
      void window.lumacut.invoke('mcp:reply', {
        id: req.id,
        revision,
        project: selectProject(state),
        sequenceId: selectSequence(state).id,
      })
      return
    }
    const commands = req.commands ?? []
    const label = req.label ?? 'MCP edit'
    // An external client cannot bypass review via the built-in copilot's
    // auto-apply setting, or replace a pending edit just before confirmation.
    if (!editsAllowed() || req.revision !== revision || useReview.getState().review) {
      void window.lumacut.invoke('mcp:reply', { id: req.id, applied: false })
      return
    }
    let diff: SequenceDiff
    try {
      diff = previewCommands(selectProject(state), selectSequence(state).id, commands)
    } catch {
      void window.lumacut.invoke('mcp:reply', { id: req.id, applied: false })
      return
    }
    useReview.setState({ review: { id: req.id, label, commands, diff } })
  })
}

export function answerReview(accept: boolean) {
  const review = useReview.getState().review
  if (!review) return
  useReview.setState({ review: null })
  const applied = accept && editsAllowed() && apply(review.commands, review.label)
  void window.lumacut.invoke('mcp:reply', { id: review.id, applied })
}
