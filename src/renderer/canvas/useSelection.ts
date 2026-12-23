import { useState, useCallback, useEffect, useMemo, useRef, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { EMPTY_SELECTION } from './canvas-constants'
import { isStarterCaption } from '@shared/starter'
import type { Panel } from '@renderer/panels/panels'
import { ANNOTATIONS_MAX, type Annotation } from '@shared/annotations'
import type { MarqueeScreenRect } from './MarqueeLayer'
import type { Point } from './viewport'
import type { History } from '@renderer/panels/history'
import type { CanvasState } from '@shared/layout-schema/types'

/**
 * What is selected (panels, a link, a connector), what is focused, and the
 * marquee being drawn.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseSelectionDeps {
  annotations: Annotation[]
  annotationsRef: RefObject<Annotation[]>
  captionRedoRef: RefObject<{ present: Panel[]; captions: Annotation[]; }[]>
  captionUndoRef: RefObject<{ present: Panel[] | null; captions: Annotation[]; }[]>
  history: History<Panel[]>
  initial: CanvasState
  mergedRef: RefObject<boolean>
  selectedIdsRef: RefObject<ReadonlySet<string>>
  setAnnotations: Dispatch<SetStateAction<Annotation[]>>
  setDemotingPanelIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  setEnteringPanelIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  setWakingPanelIds: Dispatch<SetStateAction<ReadonlySet<string>>>
}

export function useSelection(deps: UseSelectionDeps) {
  const {
    annotations, annotationsRef, captionRedoRef, captionUndoRef, history, initial, mergedRef, selectedIdsRef, setAnnotations, setDemotingPanelIds, setEnteringPanelIds, setWakingPanelIds
  } = deps
  // The selection is a SET: M18's marquee and M26's additive click build a
  // multi-selection without renaming the older single-selection call sites.
  //
  // focusedId is deliberately NOT widened alongside it. assignTiers pins the
  // focused panel live unconditionally, so focus is a budget-and-WebGL-context
  // claim rather than a highlight — a set of them would hold LIVE_BUDGET slots
  // for the rest of the run, with nothing on screen saying so.
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() =>
    initial.selectedId === null ? EMPTY_SELECTION : new Set([initial.selectedId])
  )
  // A visible, intentionally temporary keyboard route. It is not persisted:
  // a relaunch must never resume sending a user's next keystroke to several
  // agents just because that happened to be useful before the window closed.
  const [broadcastInput, setBroadcastInput] = useState(false)
  // A chrome press selects and begins its drag in the same synchronous event.
  // React has not re-rendered between those two calls, so group drag reads this
  // mirror rather than a selection closure from the previous render.
  selectedIdsRef.current = selectedIds
  // M405 (D3). A starter caption RETIRES once its object is taken up: selecting
  // the example is following the caption ("Click it to start a shell here"),
  // the same rule the launcher's starter tip follows when its door is used. A
  // person's own notes never retire; the merged view changes nothing.
  // M407: only a DIRECT, single selection of that object retires it — a press
  // on it, or Go to it — never a marquee that happens to sweep it up or a
  // selection a workspace switch restores (an effect on `selectedIds` took all
  // three); `selectAndRaise` calls this. And it is undoable (captionUndoRef).
  const retireCaptionsOf = useCallback((id: string): void => {
    if (mergedRef.current) return
    const retired = annotationsRef.current.filter((a) => isStarterCaption(a) && a.anchor.kind === 'panel' && a.anchor.panelId === id)
    if (retired.length === 0) return
    captionUndoRef.current = [...captionUndoRef.current, { present: null, captions: retired }]
    captionRedoRef.current = []
    const gone = new Set(retired.map((a) => a.id))
    setAnnotations((current) => current.filter((a) => !gone.has(a.id)))
  }, [])
  // The press's raise (if any) pushed its history entry in the same event, so
  // by this commit `history.present` is what "right after the retirement" is.
  useEffect(() => {
    for (const entry of captionUndoRef.current) if (entry.present === null) entry.present = history.present
  }, [annotations, history])
  /**
   * M407. ⌘Z / ⌘⇧Z for a retirement; true when the press was spent on one.
   * M407 follow-up: `present` is the history the press's own updater was
   * handed. Read from a ref, two presses in one tick both saw the history
   * before the first one's undo, so the second walked the panels back again
   * instead of bringing the caption back.
   */
  const stepCaptionHistory = useCallback((direction: 'undo' | 'redo', present: Panel[]): boolean => {
    if (direction === 'undo') {
      const top = captionUndoRef.current[captionUndoRef.current.length - 1]
      if (top === undefined || top.present !== present) return false
      captionUndoRef.current = captionUndoRef.current.slice(0, -1)
      captionRedoRef.current = [...captionRedoRef.current, { present, captions: top.captions }]
      setAnnotations((current) => { const have = new Set(current.map((a) => a.id)); return [...current, ...top.captions.filter((a) => !have.has(a.id))].slice(-ANNOTATIONS_MAX) })
      return true
    }
    const top = captionRedoRef.current[captionRedoRef.current.length - 1]
    if (top === undefined || top.present !== present) return false
    captionRedoRef.current = captionRedoRef.current.slice(0, -1)
    captionUndoRef.current = [...captionUndoRef.current, { present, captions: top.captions }]
    const gone = new Set(top.captions.map((a) => a.id))
    setAnnotations((current) => current.filter((a) => !gone.has(a.id)))
    return true
  }, [])
  /**
   * The one selected panel, or null when zero OR MANY are selected. Every
   * existing reader of the selection — the inspector, the review query, the
   * rail, the HUD, the CanvasState written to disk — is asking "which single
   * panel is this about", and a multi-selection correctly reads as none: the
   * inspector's empty state is already a first-class state (verify:rail 27b),
   * not an error path that needs a new case adding to it.
   */
  const selectedId = selectedIds.size === 1 ? [...selectedIds][0] : null
  /**
   * Replace the whole selection with one panel, or clear it. The verb every
   * pre-existing `setSelectedId(x)` call site wanted; the set-shaped setter
   * stays private to this component so a caller cannot grow the selection by
   * accident before the gesture that is supposed to exists.
   */
  /**
   * The selection as an ARRAY, memoised on the Set's identity.
   *
   * Not `[...selectedIds]` inline at the JSX: this flows into Palette's
   * `commands` memo, whose [rows] effect re-seats the selected row, so a fresh
   * array on every render would re-seat the palette's selection on every
   * mousemove over the canvas — the silent-selection-move defect
   * "resetViewport must stay a useCallback" documents. `selectedIds` keeps its
   * identity across renders that do not change the selection (EMPTY_SELECTION
   * and retainSelection both preserve it), which is what makes this stable.
   */
  const selectedPanelIds = useMemo(() => [...selectedIds], [selectedIds])

  // M78. The selected EDGE, exclusive with the panel selection: selecting a
  // panel or clicking the background clears it; selecting it clears them.
  const [selectedLink, setSelectedLink] = useState<{ from: string; to: string } | null>(null)
  // M389. The selected CONNECTOR, exclusive with both the panel selection and
  // the selected link — the same rule, one more kind of line.
  const [selectedConnectorId, setSelectedConnectorId] = useState<string | null>(null)
  const selectOnly = useCallback((id: string | null): void => {
    const next = id === null ? EMPTY_SELECTION : new Set([id])
    selectedIdsRef.current = next
    setSelectedIds(next)
    setSelectedLink(null)
    setSelectedConnectorId(null)
  }, [])
  /** Additive selection is deliberately add-only: background click clears. */
  const addToSelection = useCallback((id: string): void => {
    // A merged selection could contain ids owned by several workspaces. The
    // marquee already refuses to construct one there; shift-click must uphold
    // the same boundary rather than reopening that path through panel chrome.
    if (mergedRef.current || selectedIdsRef.current.has(id)) return
    const next = new Set(selectedIdsRef.current)
    next.add(id)
    selectedIdsRef.current = next
    setSelectedIds(next)
    setSelectedLink(null)
    setSelectedConnectorId(null)
  }, [])
  // M13/motion: an entry animation ends and the id leaves the set. Kept
  // beside the selection helpers rather than folded into them — it is a
  // render-cost concern, not a selection one.
  const onPanelEntryEnd = useCallback((id: string) => {
    setEnteringPanelIds((current) => {
      if (!current.has(id)) return current
      const next = new Set(current)
      next.delete(id)
      return next
    })
    setDemotingPanelIds((current) => {
      if (!current.has(id)) return current
      const next = new Set(current)
      next.delete(id)
      return next
    })
    setWakingPanelIds((current) => {
      if (!current.has(id)) return current
      const next = new Set(current)
      next.delete(id)
      return next
    })
  }, [])
  const [focusedId, setFocusedId] = useState<string | null>(initial.focusedId)
  /**
   * The rubber band, in SCREEN pixels, or null when no marquee is in
   * progress. Screen rather than world because that is what the band is
   * PAINTED in — see Marquee.tsx — while the selection it drives is computed
   * in world units from the same two points; the two spaces are derived from
   * one gesture rather than kept in step by hand.
   */
  const [marquee, setMarquee] = useState<MarqueeScreenRect | null>(null)
  /** The gesture's origin in WORLD units, or null between gestures. */
  const marqueeFromRef = useRef<Point | null>(null)
  /**
   * The in-progress gesture's own teardown, or null when none is running.
   *
   * beginMarquee's `endMarquee` closes over the listeners it must remove, so
   * it cannot be lifted out of that closure — and something OUTSIDE the
   * gesture (entering the merged view) has to be able to end it. A ref is the
   * narrowest way to publish exactly that one verb.
   */
  const marqueeEndRef = useRef<(() => void) | null>(null)

  return { selectedIds, setSelectedIds, broadcastInput, setBroadcastInput, retireCaptionsOf, stepCaptionHistory, selectedId, selectedPanelIds, selectedLink, setSelectedLink, selectedConnectorId, setSelectedConnectorId, selectOnly, addToSelection, onPanelEntryEnd, focusedId, setFocusedId, marquee, setMarquee, marqueeFromRef, marqueeEndRef }
}
