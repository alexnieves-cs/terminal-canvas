import { useRef, useEffect, type Dispatch, type SetStateAction } from 'react'
import { pruneGroups } from '@renderer/groups/groups'
import type { Viewport } from './viewport'
import type { Panel } from '@renderer/panels/panels'
import type { PersistedGroup } from '@shared/groups'
import type { createRegistry } from '@renderer/session/session-registry'

/**
 * The refs a listener that installs once reads the current focus, selection and
 * screen through, and the one effect that keeps a group's membership honest.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseCanvasMirrorsDeps {
  displayPanels: Panel[]
  focusedId: string | null
  panels: Panel[]
  selectedId: string | null
  setGroups: Dispatch<SetStateAction<PersistedGroup[]>>
  registry: ReturnType<typeof createRegistry>
}

export function useCanvasMirrors(deps: UseCanvasMirrorsDeps) {
  const {
    displayPanels, focusedId, panels, selectedId, setGroups, registry
  } = deps
  // Mirrors focusedId into a ref so shouldYieldWheel (below) can read the
  // current focus without being redefined on every focus change — it must
  // stay referentially stable (useCallback with an empty dep list) so
  // useViewport's effect installs the wheel listener exactly once.
  const focusedIdRef = useRef(focusedId)
  focusedIdRef.current = focusedId
  // M44. Mirrors for the keyboard-nav listener, which installs once and reads
  // the current values through refs (the useViewport pattern).
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const lastFocusedAtRef = useRef<Record<string, number>>({})
  lastFocusedAtRef.current = registry.lastFocusedAt()


  // M27. The same pattern again, for a value declared in the OTHER direction:
  // `noteRoot` depends on the selection and the live-session store and is
  // computed far below, while `beginNewNote` sits in the palette-actions memo
  // far above. Assigned where noteRoot is defined; read at CALL time, which is
  // also what makes the row act on the panel selected NOW rather than the one
  // selected when the palette opened.
  const noteRootRef = useRef<string | null>(null)
  // Panels can disappear through close, undo, reset, or a workspace move.
  // Repair membership in one place so none of those paths leave a group
  // pointing at a vanished rect.
  useEffect(() => {
    const ids = new Set(panels.map((panel) => panel.rect.id))
    setGroups((current) => pruneGroups(current, ids))
  }, [panels])

  /**
   * The same mirror for the merged view's two facts, and the split between
   * them matters at every read site.
   *
   * `mergedRef` gates the MUTATING gestures (drag, resize, close, marquee).
   * Those handlers must keep a stable identity — onBeginDrag and onClosePanel
   * both go into TerminalPanel's memo'd props, and a fresh arrow per toggle
   * would re-render every panel — so they read the flag rather than close
   * over it.
   *
   * `displayPanelsRef` is what anything acting on WHAT IS ON SCREEN reads:
   * goToPanel and the attention jump both frame a rect, and while merged the
   * only rects that exist on screen are lane-offset ones. Reading `panels`
   * there would leave the rail listing a foreign panel whose row navigates
   * nowhere. Everything that acts on what is SAVED keeps reading panelsRef —
   * that is the read-only split, restated as two refs.
   */
  /**
   * What the canvas looked like the instant before the merged view opened:
   * the camera, the selection and the focus.
   *
   * The merged view's whole design claim is that it writes nothing, and until
   * this ref existed that claim was false for three of the four fields
   * layout.save persists. Panning while merged wrote a LANE-SPACE camera into
   * the active workspace's record — coordinates that mean nothing outside the
   * lane arrangement they came from — and selecting a foreign panel wrote its
   * id there too. Neither is recoverable by leaving, because the damage is
   * already on disk: quit while merged and the next launch opens onto empty
   * space with a selectedId naming a panel this workspace has never held.
   *
   * A ref rather than state because nothing renders from it and it must not
   * re-run the save effect on its own; null exactly when `merged` is false.
   */
  const preMergeRef = useRef<{
    camera: Viewport
    selectedId: string | null
    focusedId: string | null
  } | null>(null)
  const displayPanelsRef = useRef(displayPanels)
  displayPanelsRef.current = displayPanels

  /**
   * ONE in-flight flag covering BOTH async workspace transitions —
   * `switchWorkspace` and `toggleMerged` — because either one starting while
   * the other (or itself) is mid-flight corrupts a workspace RECORD, and the
   * two ways it does so are different enough that a per-function guard would
   * close only half of it.
   *
   * A switch's window is two IPC round trips (activate, then pty:list),
   * widened arbitrarily by whatever main is doing — pollLive's execFileSync
   * blocks main's event loop for the duration of a tmux subprocess every two
   * seconds. Inside that window:
   *
   *   Two Cmd+Shift+] presses. The second reads `workspaceRows.active`, which
   *   the first switch has not refreshed yet (reloadWorkspaces runs at the
   *   very END of the async block), re-targets the SAME id, and captures a
   *   second `outgoing` from `panelsRef` — still workspace A's panels,
   *   because setPanels has not landed either. Both activates write A's panel
   *   array, the second into B's record: A's panel ids listed in TWO
   *   workspaces, which is the one-tmux-session-two-panels hazard global
   *   panel ids exist to make impossible.
   *
   *   Cmd+Shift+A then Cmd+Shift+]. toggleMerged commits `preMergeRef` AFTER
   *   its two awaits, so the merge entry lands after the switch has already
   *   happened — and that ref then describes the OUTGOING workspace while
   *   `merged` is true, which is exactly what the layout.save effect reads.
   *   Every save for as long as the view stays open writes the previous
   *   workspace's camera, selection and focus into the INCOMING workspace's
   *   record, and leaving restores that camera over the switch's own. It is
   *   the corruption switchWorkspace's own merged-leave guard exists to
   *   prevent, reached from the other side.
   *
   * A second transition requested while one is in flight is REFUSED, never
   * queued: a queued switch lands on a canvas the user has since left, and
   * the rule this file already applies to an uncarried undo stack holds here
   * too — doing nothing is the honest failure, doing something is the
   * dangerous one. It is set SYNCHRONOUSLY at entry (both bodies run to their
   * first await synchronously, so nothing can interleave before it is set)
   * and cleared in a `finally`, so a throw or a rejection cannot wedge the
   * two chords dead for the rest of the run.
   */
  const transitionRef = useRef(false)
  /** M1408. Counts as a switch of workspace begins and again as it ends, so that one that came between two moments can be told (same-workspace.ts). */
  const switchesRef = useRef(0)

  return { focusedIdRef, selectedIdRef, lastFocusedAtRef, noteRootRef, preMergeRef, displayPanelsRef, transitionRef, switchesRef }
}
