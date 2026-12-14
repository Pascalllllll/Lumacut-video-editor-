import { ExportPanel } from '../panels/export/ExportPanel'
import { ExportQueue } from '../panels/export/ExportQueue'
import { Splitter } from '../components/Splitter'

/** The viewer and the export queue on the left, presets and settings on the right. */
export function ExportWorkspace() {
  return (
    <>
      <ExportQueue />
      <ExportPanel />
      <Splitter workspace="export" handle="right" />
      <Splitter workspace="export" handle="top" />
    </>
  )
}
