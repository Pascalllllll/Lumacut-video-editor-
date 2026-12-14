import type { Workspace } from '@shared/settings'
import { t } from '../i18n'
import { isWorkspaceAvailable, isWorkspaceBuilt } from '../lib/features'
import { EmptyState } from '../components/EmptyState'
import { useLayout } from '../components/Splitter'
import { Viewer } from '../panels/Viewer'
import { EditWorkspace } from './EditWorkspace'
import { AudioWorkspace } from './AudioWorkspace'
import { CaptionsWorkspace } from './CaptionsWorkspace'
import { ExportWorkspace } from './ExportWorkspace'
import { ColorWorkspace } from './ColorWorkspace'
import styles from './Workspace.module.css'

export function WorkspaceView({ workspace }: { workspace: Workspace }) {
  const active = isWorkspaceAvailable(workspace) ? workspace : 'edit'
  const layout = useLayout(active)

  if (!isWorkspaceBuilt(active)) {
    return (
      <div className={styles.unbuilt}>
        <EmptyState
          title={t('empty.unbuilt.title', { workspace: t(`workspace.${active}`) })}
          body={t('empty.unbuilt.body')}
        />
      </div>
    )
  }
  // Keep the player, decoders and mixer alive while the surrounding panels change.
  return (
    <div className={styles[active]} style={layout}>
      <Viewer />
      {active === 'edit' && <EditWorkspace />}
      {active === 'color' && <ColorWorkspace />}
      {active === 'audio' && <AudioWorkspace />}
      {active === 'captions' && <CaptionsWorkspace />}
      {active === 'export' && <ExportWorkspace />}
    </div>
  )
}
