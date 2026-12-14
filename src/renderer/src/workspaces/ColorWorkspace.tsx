import { ClipStrip } from '../panels/color/ClipStrip'
import { GradePanel } from '../panels/color/GradePanel'
import { Scopes } from '../panels/color/Scopes'
import { Splitter } from '../components/Splitter'

/** Viewer and scopes on top, the clips to grade in a strip, and the grade controls below. */
export function ColorWorkspace() {
  return (
    <>
      <Scopes />
      <ClipStrip />
      <GradePanel />
      <Splitter workspace="color" handle="right" span="top" />
      <Splitter workspace="color" handle="top" />
    </>
  )
}
