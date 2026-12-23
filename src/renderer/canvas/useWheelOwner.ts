import { useRef, useCallback, type RefObject } from 'react'

/**
 * Who owns a wheel event: the canvas, or the panel under the pointer.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseWheelOwnerDeps {
  focusedIdRef: RefObject<string | null>
}

export function useWheelOwner(deps: UseWheelOwnerDeps) {
  const {
    focusedIdRef
  } = deps
  // Same ordering problem, same fix as reloadWorkspacesRef below: the nav grid
  // (M11) needs `switchWorkspace` for its commit, and that is declared several
  // hundred lines further down — so useNavGrid cannot exist here, while both
  // consumers of "is the grid open" DO: shouldYieldWheel's rule 0 immediately
  // below, and the shouldIgnoreKeys passed into useViewport. It holds the
  // PREDICATE rather than a mirrored boolean so both read the hook's own ref
  // with no one-render lag, and both stay referentially stable — each sits in
  // an effect dep array that must never be torn down and reinstalled.
  // Populated by an effect right after useNavGrid is declared; read only from
  // event handlers, long after mount.
  const navGridIsOpenRef = useRef<() => boolean>(() => false)

  // The one place that decides who owns a wheel gesture. Four rules, and the
  // ORDER is the load-bearing part: the nav grid outranks everything, the
  // palette outranks zoom, and zoom outranks the focused panel.
  const shouldYieldWheel = useCallback((event: WheelEvent): boolean => {
    const target = event.target as HTMLElement | null

    // 0. While the nav grid is open every canvas gesture stands down. It has
    // already swallowed the keyboard; it would be strange for a pinch to zoom
    // the world behind it. Unlike rule 1 this is NOT a containment test: the
    // grid covers the whole canvas and yields the gesture by standing the
    // camera down rather than by handing it to a scroll host, so there is
    // nothing under the cursor for a target test to find.
    if (navGridIsOpenRef.current()) return true

    // 1. The palette owns EVERY wheel over itself, zoom gestures included. It
    // is a screen-space overlay mounted INSIDE .canvas, so useViewport's
    // capture-phase listener sees the event before the overlay does; without
    // this rule its preventDefault() suppresses the native scrolling of
    // .palette__list (max-height: 46vh, overflow-y: auto) and pans the camera
    // instead — the list simply never gets to move. The containment test is
    // explicit for the same reason onMouseDownCapture's is: .palette's own
    // bubble-phase stopPropagation cannot stop a capture listener on an
    // ancestor that has already run. Outranking rule 2 is deliberate and is
    // rule 3 of "who owns the keyboard" applied to the pointer: while the
    // palette is open, every other canvas gesture stands down.
    if (target?.closest?.('.palette')) return true

    // 1b. M46. The HUD's zoom cluster is the ONE pointer surface in the HUD:
    // a wheel over the buttons a user is about to press must not pan the
    // world underneath them. The rest of the HUD is pointer-events: none and
    // never becomes a target, so this rule fires only over the cluster.
    if (target?.closest?.('.canvas-hud')) return true

    // M69. The minimap takes the pointer (its own mousedown says so); a wheel
    // over it must not zoom the world under a thumb of the world.
    if (target?.closest?.('.minimap')) return true

    // M249. The command pill, rule 1's reason again: it is a screen-space
    // overlay inside .canvas, so its own onWheel stopPropagation runs AFTER
    // useViewport's capture listener has already panned the camera — a wheel
    // over the running-agents list would move the world instead of the list.
    if (target?.closest?.('.command-pill')) return true

    // 2. A zoom gesture is otherwise always the camera's, never a terminal
    // scroll, regardless of what is under the cursor. Both spellings are
    // claimed because canvas-input.ts treats both as a zoom intent: a trackpad
    // pinch arrives as a wheel with ctrlKey true, and Cmd+wheel is the mouse
    // equivalent. Claiming only ctrlKey would leave a mouse user who has
    // clicked into a panel unable to zoom the canvas while the cursor is over
    // it — and would make Cmd, the modifier every other canvas shortcut
    // requires, the one thing the canvas ignores here.
    if (event.ctrlKey || event.metaKey) return false

    // M399 (A5). The first-run launcher card, rule 1's reason once more: a
    // screen-space card inside .canvas with its own scroller (`.launcher`,
    // max-height and overflow-y: auto). At 1200×800 and below its lower
    // doors — the Starter canvas line the amber tip points at among them —
    // sit under the fold, and without this rule the wheel panned the empty
    // canvas behind the card instead, so nothing below the fold could be
    // reached with a wheel at all. Only while the card HAS something to
    // scroll, and after rule 2: a card that fits leaves the wheel to the
    // camera as before (verify:canvas 2 pans over it), and a pinch still
    // zooms.
    const card = target?.closest?.('.launcher')
    if (card && card.scrollHeight > card.clientHeight) return true

    // 3. A wheel belongs to a PANEL only when it is over the FOCUSED one AND
    // that panel owns internal scroll. Which panels do is answered by the
    // KIND, through what it renders: a live terminal's slot and a review
    // node's diff body both carry data-scroll-host, and a card carries
    // nothing. Deliberately NOT an `if (panel.kind === …)` here — this
    // predicate is the sole authority on wheel ownership, and every future
    // kind that scrolls would otherwise mean editing it again, in a function
    // whose whole recorded history is about how easily it can be narrowed
    // by accident.
    //
    // The old test was `.panel__slot`, which was this same question asked in
    // terminal-only vocabulary: a restored focusedId can name a panel lod.ts
    // still refuses to promote (dormancy beats focus), and a card has no
    // xterm to hand the event to — yielding there means the wheel reaches
    // nothing at all and the app reads as frozen.
    const id = focusedIdRef.current
    if (!id) return false
    const panel = target?.closest?.('.panel')
    if (panel?.getAttribute('data-panel-id') !== id) return false
    return panel.querySelector('[data-scroll-host]') !== null
  }, [])

  return { navGridIsOpenRef, shouldYieldWheel }
}
