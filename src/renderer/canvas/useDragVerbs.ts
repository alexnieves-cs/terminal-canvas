import { useCallback, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { usePanelDrag } from './usePanelDrag'
import type { WorldRect, Viewport } from './viewport'
import { type DragState, movesOrigin } from './panel-interaction'
import { setPanelRect, type Panel, workCardItemId } from '@renderer/panels/panels'
import { carryWorkItem, type PersistedWorkItem } from '@shared/work-items'
import type { SnapGuide } from './placement'
import type { SpacingGuide } from './arrange'
import type { SharedCanvas } from '@renderer/shared-canvas/useSharedCanvas'
import type { createRegistry } from '@renderer/session/session-registry'

/**
 * One gesture at a time, moved and resized on document listeners installed once.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseDragVerbsDeps {
  commitHistory: (next: Panel[]) => void
  hostRef: RefObject<HTMLDivElement | null>
  panelsRef: RefObject<Panel[]>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  setSnapGuides: (guides: readonly SnapGuide[], spacing?: readonly SpacingGuide[]) => void
  setWorkItems: Dispatch<SetStateAction<PersistedWorkItem[]>>
  shared: SharedCanvas
  sharedRef: RefObject<SharedCanvas>
  snapNow: (rect: WorldRect, exclude: ReadonlySet<string>, resize?: { growsX: boolean; growsY: boolean; } | undefined, min?: { w: number; h: number; } | undefined) => WorldRect
  viewportRef: RefObject<Viewport>
  registry: ReturnType<typeof createRegistry>
}

export function useDragVerbs(deps: UseDragVerbsDeps) {
  const {
    commitHistory, hostRef, panelsRef, setPanels, setSnapGuides, setWorkItems, shared, sharedRef, snapNow, viewportRef, registry
  } = deps
  const beginDrag = usePanelDrag({
    hostRef,
    viewportRef,
    writeThroughRef: shared.writeThroughRef,
    snapMany: useCallback((rects: readonly WorldRect[], ids: ReadonlySet<string>) => {
      const bounds = {
        id: 'selection',
        x: Math.min(...rects.map((r) => r.x)), y: Math.min(...rects.map((r) => r.y)),
        w: Math.max(...rects.map((r) => r.x + r.w)) - Math.min(...rects.map((r) => r.x)),
        h: Math.max(...rects.map((r) => r.y + r.h)) - Math.min(...rects.map((r) => r.y))
      }
      const snapped = snapNow(bounds, ids)
      return { dx: snapped.x - bounds.x, dy: snapped.y - bounds.y }
    }, [snapNow]),
    onDrag: useCallback(
      (id: string, rect: WorldRect, state: DragState, alreadySnapped?: boolean, free?: boolean) => {
        const resize = state.mode.kind === 'resize'
          ? { growsX: state.mode.edge === 'e' || state.mode.edge === 'se', growsY: state.mode.edge === 's' || state.mode.edge === 'se' }
          : undefined
        // M395. ⌘ held: this frame does not snap, and a guide a snapping
        // frame drew a moment ago goes with it — a guide beside an object
        // that did not stop on it would explain a snap that is not happening.
        if (free === true) setSnapGuides([])
        // M388. A west/north resize (a shape's) moves the origin; snapping
        // covers growing right/bottom edges only, so those frames do not snap
        // rather than snapping the wrong edge.
        const snapped = alreadySnapped === true || (state.mode.kind === 'resize' && movesOrigin(state.mode.edge)) ? rect : snapNow(rect, new Set([id]), resize, state.min)
        // A teammate's placeholder is not in `panels`: it moves in the shared
        // layer, and the drag's write-through carries it to the doc.
        if (sharedRef.current.isPlaceholder(id)) { sharedRef.current.movePlaceholder(id, snapped); return snapped }
        // M92. The first move or resize clears the maximised mark: its
        // restore rect would lie once the user has placed the panel by hand.
        setPanels((current) => setPanelRect(current, id, snapped).map((p) => (p.rect.id === id && p.maximised !== undefined ? (({ maximised: _m, ...rest }) => rest as Panel)(p) : p)))
        return snapped
      },
      [snapNow, setSnapGuides]
    ),
    onCommit: useCallback((states: readonly DragState[]) => {
      setSnapGuides([])
      // A placeholder-only gesture changed nothing of ours: no history entry,
      // or Cmd+Z would spend a press undoing nothing.
      if (states.every((state) => sharedRef.current.isPlaceholder(state.panelId))) return
      // One history entry per gesture. onDrag (above) called setPanels ~60
      // times during the drag; pushing there would make a single drag take
      // sixty Cmd+Z presses to undo. This runs exactly once, on mouseup,
      // reading the settled array back out of setPanels's updater rather than
      // closing over a stale `panels` from render.
      setPanels((current) => {
        commitHistory(current)
        return current
      })
      // M114. A card the user MOVED chose its own place: its anchor to the
      // lane is dropped, or the next render would snap it back beside the chat.
      const movedCards = states.filter((state) => state.mode.kind === 'move').map((state) => workCardItemId(panelsRef.current.find((p) => p.rect.id === state.panelId) ?? ({ kind: 'terminal' } as unknown as Panel))).filter((id): id is string => id !== undefined)
      if (movedCards.length > 0) setWorkItems((current) => current.map((i) => (movedCards.includes(i.id) && i.anchor !== undefined ? carryWorkItem({ ...i, anchor: undefined }) : i)))
      // A move changes no terminal dimension, so it has nothing to commit.
      const resized = states.filter((state) => state.mode.kind === 'resize')
      if (resized.length === 0) return
      // One commit per gesture, never one per frame: a full-screen agent TUI
      // repaints its whole frame on every SIGWINCH, and resizing live would
      // mean sixty of those a second at sizes the user never meant to keep.
      // refit sends at most one pty:resize, and none if the grid is unchanged.
      for (const state of resized) registry.refit(state.panelId)
    }, [commitHistory])
  })

  return { beginDrag }
}
