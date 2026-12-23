import { useRef, useCallback, type MouseEvent, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { Connectors } from './useConnectors'
import { useLinkDraw } from './useLinkDraw'
import { isShapePanel, addLink, type Panel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { openConnectedSpawn } from '@renderer/panels/spawn-cursor'
import type { WorldRect, Viewport } from './viewport'

/**
 * A line drawn from a port: a link between two live objects, a connector where
 * it touches a shape, a new object where it is let go on empty ground.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseLinkDoorsDeps {
  commitHistory: (next: Panel[]) => void
  hitOrderRef: RefObject<WorldRect[]>
  hostRef: RefObject<HTMLDivElement | null>
  mergedRef: RefObject<boolean>
  panelsRef: RefObject<Panel[]>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  viewportRef: RefObject<Viewport>
}

export function useLinkDoors(deps: UseLinkDoorsDeps) {
  const {
    commitHistory, hitOrderRef, hostRef, mergedRef, panelsRef, setPanels, viewportRef
  } = deps
  // M35. The drag half of link creation. linkMode (declared above, the armed
  // click-then-click path the palette and inspector use) is UNCHANGED and
  // stays: it is the keyboard-reachable route, verify:palette 76/77 pin it,
  // and ports are an additional entry point rather than a replacement.
  //
  // Declared HERE — after viewportRef, not beside linkMode further up —
  // because it reads viewportRef synchronously in the object literal below;
  // a `const` read before its own declaration is a TDZ error, the identical
  // constraint linkMode's own comment states for its position relative to
  // useViewport. hitOrderRef is declared earlier for the same reason and
  // was already in scope.
  // M389. The connectors hook sits far below (it needs the flowchart's
  // addShape); the link draw reaches it through this ref, created here and
  // assigned where the hook runs — the create-above/assign-below pattern.
  const connectorsRef = useRef<Connectors | null>(null)
  const linkDraw = useLinkDraw({
    hostRef,
    viewportRef,
    rectsRef: hitOrderRef,
    // M389. Quick-connect from ANY object: a panel's port released on empty
    // ground makes a connected process step there — "this agent does this".
    // Before, the release cancelled silently.
    onDropEmpty: (from, cursor) => {
      if (mergedRef.current) return
      // A shape still quick-connects a process step (flowchart.app.1's door
      // is the double-click; this one is the port). A panel opens the
      // connected-object menu instead of minting a shape.
      const source = panelsRef.current.find((panel) => panel.rect.id === from)
      if (source !== undefined && isShapePanel(source)) {
        connectorsRef.current?.extend(from, null, cursor)
        return
      }
      const name = source === undefined ? from : panelName(source)
      openConnectedSpawn(from, cursor, name)
    },
    onCommit: (from, to) => {
      // The VERB refuses, not only the affordance. This repo's standing rule,
      // stated for the move verb: it "refuses on `mergedRef` too rather than
      // only its palette rows going disabled — a disabled row is an
      // affordance, and the verb has to be the authority."
      //
      // Here the affordance is `readOnly`, which suppresses the ports — and
      // `readOnly` is OPTIONAL WITH A DEFAULT on all four non-terminal kinds,
      // so a missed or dropped `readOnly={merged}` at any of the five call
      // sites compiles clean and renders ports in the merged view with
      // nothing red anywhere.
      //
      // Corrected in the M35 final review: an earlier draft of this comment
      // claimed that drag would addLink a FOREIGN panel id into the active
      // workspace's record, persisted and then silently pruned by
      // buildLinkSegments. That path is not reachable — addLink (panels.ts,
      // frozen) refuses unless BOTH ids are already in the array it is
      // handed, and that array is always `current` from this component's own
      // `panels` state (the active workspace's own array), never
      // `displayPanels` (the merged, lane-translated one the ports would
      // actually render against). A foreign endpoint on either side returns
      // the SAME array: nothing written, no history entry, nothing persisted.
      //
      // What a dropped readOnly DOES reach is a drag between two panels both
      // already in the active workspace, while the merged view happens to be
      // showing them in a foreign lane — a real write of an ordinary, valid
      // link, which is a "the merged view is read-only" violation rather than
      // a corrupted record.
      //
      // linkDraw.end() at toggleMerged stands down an in-flight draw; this
      // stands down a commit that reaches here by any other route.
      //
      // NO CHECK EXERCISES THIS. It is structural defence: ports do not render
      // while merged, so the gesture cannot be driven through the UI there,
      // and a check that reached past the UI to call onCommit directly would
      // be asserting against a fixture rather than against the feature. See
      // the M35 task-8 report for the declined check 180.
      if (mergedRef.current) return
      // M389. A line that touches a SHAPE is a connector, never a link: a link
      // means something (task membership, handoff) and a diagram's arrow must
      // not (ledger D2). Between two live objects it is the link it always was.
      const ends = panelsRef.current.filter((p) => p.rect.id === from || p.rect.id === to)
      if (ends.some(isShapePanel)) { connectorsRef.current?.connect(from, to); return }
      setPanels((current) => {
        const next = addLink(current, from, to)
        // addLink returns the SAME array when it refuses (a self-link, a
        // duplicate), and committing unconditionally would push a history
        // entry for a gesture that changed nothing — one wasted Cmd+Z. The
        // rule is one entry per COMMITTED gesture, never one per attempt.
        if (next !== current) commitHistory(next)
        return next
      })
    }
  })
  // Ruling P3: a STABLE identity, never an inline arrow at the TerminalPanel
  // call site. Canvas re-renders on many state changes (and until backlog #87
  // on every mousemove), so a fresh arrow per render would be a changed prop
  // on every memoized panel on every one of them — the exact hazard resetViewport's own comment
  // records for the palette's dependency arrays. `linkDraw.begin` is itself
  // stable (a useCallback with an empty dep array inside useLinkDraw), so
  // depending on it alone keeps this callback's identity fixed too.
  const onBeginLink = useCallback(
    (id: string, event: MouseEvent) => linkDraw.begin(id, event),
    [linkDraw.begin]
  )

  return { connectorsRef, linkDraw, onBeginLink }
}
