import { Captions } from '../panels/captions/Captions'
import { Timeline } from '../panels/timeline/Timeline'
import { Splitter } from '../components/Splitter'

/** Viewer and timeline on the left; captions, transcript and their style on the right. */
export function CaptionsWorkspace() {
  return (
    <>
      <Captions />
      <Timeline />
      <Splitter workspace="captions" handle="right" />
      <Splitter workspace="captions" handle="top" />
    </>
  )
}
