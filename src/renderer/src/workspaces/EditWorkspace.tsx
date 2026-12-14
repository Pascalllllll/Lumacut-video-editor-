import { Inspector } from '../panels/Inspector'
import { MediaBin } from '../panels/MediaBin'
import { Timeline } from '../panels/timeline/Timeline'
import { Copilot } from '../panels/copilot/Copilot'
import { useCopilot } from '../state/copilot'
import { useEditor } from '../state/editor'
import { Splitter } from '../components/Splitter'

export function EditWorkspace() {
  const copilot = useCopilot((s) => s.open)
  return (
    <>
      <MediaBin />
      {copilot ? (
        <Copilot onOpenSettings={() => useEditor.setState({ settingsOpen: true })} />
      ) : (
        <Inspector />
      )}
      <Timeline />
      <Splitter workspace="edit" handle="left" />
      <Splitter workspace="edit" handle="right" span="top" />
      <Splitter workspace="edit" handle="top" />
    </>
  )
}
