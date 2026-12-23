import { useEffect, useRef, type RefObject } from 'react'
import { fromPanels } from '@renderer/panels/layout-adapt'
import type { Annotation } from '@shared/annotations'
import type { PersistedBookmark } from '@shared/layout-schema/types'
import type { PersistedGroup } from '@shared/groups'
import type { PersistedOrchestrate } from '@shared/orchestrate-prefs'
import type { Panel } from '@renderer/panels/panels'
import { keepCamera, type Camera } from './camera'
import type { Viewport } from './viewport'
import type { RetainedOutcome } from '@shared/retained-outcomes'
import type { PersistedRun } from '@shared/runs'
import type { SharedCanvas } from '@renderer/shared-canvas/useSharedCanvas'
import type { PersistedStarter } from '@shared/starter'
import type { PersistedWorkItem } from '@shared/work-items'

/**
 * The one effect that hands the workspace's record to main.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UsePersistLayoutDeps {
  annotations: Annotation[]
  bookmarks: PersistedBookmark[]
  camera: Camera
  focusedId: string | null
  groups: PersistedGroup[]
  merged: boolean
  orchestrate: PersistedOrchestrate | undefined
  panels: Panel[]
  preMergeRef: RefObject<{ camera: Viewport; selectedId: string | null; focusedId: string | null; } | null>
  retainedOutcomes: RetainedOutcome[]
  runs: PersistedRun[]
  selectedId: string | null
  shared: SharedCanvas
  starter: PersistedStarter | undefined
  /** True while a workspace switch is under way (useWorkspaceVerbs). */
  transitionRef: RefObject<boolean>
  workItems: PersistedWorkItem[]
}

/** How often a moving camera is saved. Everything else is saved at once. */
const CAMERA_SAVE_MS = 150

export function usePersistLayout(deps: UsePersistLayoutDeps) {
  const {
    annotations, bookmarks, camera, focusedId, groups, merged, orchestrate, panels, preMergeRef, retainedOutcomes, runs, selectedId, shared, starter, transitionRef, workItems
  } = deps
  // Persist on every change of the record. Unthrottled on purpose, including the ~60/sec a
  // drag produces: main coalesces to one write per 500ms and keeps only the
  // newest, so one process owns the timing — and it is the one that has to
  // survive the other's death.
  //
  // This resembles the flood pty-manager.ts's 16ms batching exists to prevent,
  // and the difference is worth stating. That was THOUSANDS of messages a
  // second arriving continuously at the renderer's event loop; this is sixty
  // small JSON payloads a second reaching an otherwise-idle main process, and
  // only while a gesture is in progress.
  //
  // While merged, three of the four fields come from the PRE-MERGE snapshot
  // rather than from live state, and that is the whole of this effect's
  // special-casing — `panels` is untouched and stays the only array written,
  // which is the split displayPanels' own comment describes.
  //
  // Two ways to stop the merged view writing a lane-space camera were
  // available and only one of them is safe. Capture-on-enter plus
  // restore-on-leave ALONE lets the next save correct the record, which is
  // fine for a user who leaves the view — and wrong for the one who quits
  // inside it, because before-quit flushes whatever the last save left and
  // there is no "next save" to correct anything. So the snapshot is read
  // HERE too: every save issued while merged writes exactly what the save
  // issued one instant before the toggle would have written. `panels` is
  // still live, so a Cmd+N while merged is persisted normally.
  //
  // M1021. The camera moves without a render, so it is saved by the subscription
  // below: a moving camera at most every CAMERA_SAVE_MS, with the last position
  // always sent, and at once on a reload or a closed window (⌘Q can lose the
  // last CAMERA_SAVE_MS: main has written the file by then). Never while a workspace
  // switch is under way: main has already changed the active workspace and these
  // panels are still the old one's, so the save would write them into the new
  // record. It waits, and saves whatever is on screen once the switch is over.
  const saveRef = useRef<() => void>(() => {})
  saveRef.current = () => {
    // Read at call time rather than through a dep, because a ref cannot
    // trigger this effect and does not need to: it is written once, in the
    // same synchronous block that sets `merged`, so the render that flips the
    // flag already sees it.
    const before = preMergeRef.current
    void window.canvas.layout.save({
      panels: fromPanels(panels),
      groups,
      camera: merged && before ? before.camera : camera.view(),
      selectedId: merged && before ? before.selectedId : selectedId,
      focusedId: merged && before ? before.focusedId : focusedId,
      bookmarks,
      runs,
      ...(annotations.length === 0 ? {} : { annotations }),
      ...(workItems.length === 0 ? {} : { workItems }),
      ...(retainedOutcomes.length === 0 ? {} : { retainedOutcomes }),
      ...(starter === undefined ? {} : { starter }),
      ...(orchestrate === undefined ? {} : { orchestrate })
    }, shared.saveMeta)
  }
  useEffect(() => { saveRef.current() }, [panels, groups, selectedId, focusedId, merged, bookmarks, runs, annotations, workItems, retainedOutcomes, starter, orchestrate, shared.saveMeta])
  useEffect(() => keepCamera(camera, () => saveRef.current(), CAMERA_SAVE_MS, () => transitionRef.current), [camera, transitionRef])
}
