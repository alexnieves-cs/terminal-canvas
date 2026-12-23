import { useCallback, useState, useEffect, useRef, type RefObject } from 'react'
import { usePalette } from '@renderer/palette/usePalette'
import { focusedDraft } from './draft-focus'
import type { InputMode } from '@renderer/palette/Palette'
import type { JumpDirection } from './attention'
// M129. Composed into shouldIgnoreKeys; see skills/editor-focus.ts.
import { skillEditorFocused } from '@renderer/skills/editor-focus'
import { checklistFocused } from '@renderer/file/checklist-controllers'
import { pillFocused } from './command-pill'
import { noteEditorFocused } from '@renderer/file/rich-note-focus'
import { focusLocked } from '@shared/shortcuts'
import type { PaletteActions } from '@renderer/palette/commands'
import type { createRegistry } from '@renderer/session/session-registry'

/**
 * The palette, the input it may ask for, and the one rule for whether a key
 * belongs to the canvas or to whatever is being typed into.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseKeyboardOwnerDeps {
  canvasCoveredRef: RefObject<boolean>
  chromeTransientRef: RefObject<boolean>
  focusedIdRef: RefObject<string | null>
  navGridIsOpenRef: RefObject<() => boolean>
  paletteActionsRef: RefObject<PaletteActions | null>
  registry: ReturnType<typeof createRegistry>
}

export function useKeyboardOwner(deps: UseKeyboardOwnerDeps) {
  const {
    canvasCoveredRef, chromeTransientRef, focusedIdRef, navGridIsOpenRef, paletteActionsRef, registry
  } = deps
  // The palette owns the keyboard while it is open; see usePalette's four
  // rules. restoreFocus is SessionHandle.focus() on the panel that was focused
  // when it opened — the registry lookup lives here because the palette layer
  // deliberately knows nothing about the registry.
  const restoreFocus = useCallback((id: string) => {
    registry.get(id)?.handle.focus()
  }, [])
  // M409 (the critic): the draft is read as the palette OPENS — a moment later
  // the palette's own input has the keyboard.
  const palette = usePalette({ focusedIdRef, restoreFocus, draftHeld: () => focusedDraft() !== null })
  // null is command mode. Set by beginRenamePreset and beginSavePrompt.
  const [inputMode, setInputMode] = useState<InputMode | null>(null)
  // The palette always OPENS in command mode. Both ends of a rename leave the
  // mode set otherwise: a completed one resolves after Palette has already
  // closed itself (it closes before calling submit, so nothing on screen is
  // left to clear it), and a cancelled one never reaches submit at all. Either
  // way the next Cmd+K would greet the user with a stale text field, no list,
  // and no explanation.
  useEffect(() => {
    if (!palette.open) setInputMode(null)
  }, [palette.open])

  // Cmd+J needs `centreOn` (returned BY this very useViewport call) and
  // `selectAndRaise` (defined further below, near goToPanel) as closures, but
  // must ALSO be passed INTO this call as its seventh argument — a genuine
  // circular dependency, not just an ordering inconvenience: the value this
  // callback needs does not exist until after the call it is an argument to
  // returns. jumpAttentionImplRef is the indirection every other "must be
  // stable but needs current data" case in this file already uses (see
  // panelsRef/focusedIdRef above) — the OUTER callback below has a fixed,
  // empty-deps identity for useViewport's dep array, while the actual jump
  // logic is assigned into the ref once centreOn and selectAndRaise exist and
  // is refreshed every render so it never runs against a stale closure.
  const jumpAttentionImplRef = useRef<(direction: JumpDirection) => void>(() => {})
  // The panel an ATTENTION jump is flying to, until the camera settles. Only
  // attention navigation arms it — a bookmark, the trail or fit-all lands on
  // a place, not on a panel that asked for you, and lighting whatever sits
  // there would teach the eye that the glow means nothing.
  const landingTargetRef = useRef<string | null>(null)
  // M279. The top bar's needs-you pill: forward, always — the same queue ⌘J walks.
  const jumpToWaiting = useCallback(() => { jumpAttentionImplRef.current(1) }, [])
  const onJumpAttention = useCallback((direction: JumpDirection) => {
    jumpAttentionImplRef.current(direction)
  }, [])

  // The same indirection, for the same reason, for M14's two workspace
  // chords: stepWorkspace needs `workspaceRows`, which is state declared
  // hundreds of lines below this call, and toggleMerged needs the merged
  // state — referencing either here would be a TDZ error rather than a stale
  // closure. The OUTER callbacks have a fixed, empty-deps identity so
  // useViewport's keydown effect is installed once (a fresh identity there
  // would tear the window listener down and reinstall it on every mousemove
  // over the canvas), while the implementations are assigned into the refs
  // once they exist and refreshed every render.
  const stepWorkspaceImplRef = useRef<(delta: 1 | -1) => void>(() => {})
  const onStepWorkspace = useCallback((delta: 1 | -1) => {
    stepWorkspaceImplRef.current(delta)
  }, [])
  const toggleMergedImplRef = useRef<() => void>(() => {})
  const onToggleMerged = useCallback(() => {
    toggleMergedImplRef.current()
  }, [])
  // Every canvas keyboard shortcut stands down while EITHER overlay owns the
  // keyboard, and so do the four menu accelerators below (see the edit:*
  // subscriptions). ONE predicate rather than three copies of "who owns the
  // keyboard", which is what this file already does for the wheel.
  //
  // Composed here rather than passing palette.isOpen straight through,
  // because the nav grid's own capture listener cannot be relied on to stop
  // useViewport's. Both are bound on `window`, and a SAME-TARGET dispatch —
  // which is exactly what verify:panels' window.dispatchEvent produces, and
  // never what a real keypress produces — invokes every listener on that
  // target regardless of phase, so the shared predicate is the only thing
  // that covers it. (For a real keypress the grid's capture-phase
  // stopPropagation at `window` DOES suppress bubble-phase listeners on
  // `window`, so it is belt-and-braces there — but it is not useless and
  // must not be removed: it is what stops a bare arrow reaching xterm's own
  // target-phase handler further down the tree.)
  //
  // Stable identity, reading a stable callback and a ref, because it sits in
  // useViewport's keydown effect dep array — a fresh arrow per render would
  // tear that listener down and reinstall it on every mousemove over the
  // canvas (Canvas re-rendered on every mousemove until backlog #87, and any
  // other state change still re-renders it).
  // The UX pass (ux-proposals 2.5, overriding D4 for two chords at the
  // owner's word): the same predicate WITHOUT the focus lock. ⌘J and ⌘Y are
  // the two chords a person needs most while a locked agent works — "who
  // needs me" and "allow it" — and neither means anything to a terminal, so
  // the lock lets those two through and keeps every other key.
  const shouldIgnoreKeysButLock = useCallback(
    () => canvasCoveredRef.current || palette.isOpen() || navGridIsOpenRef.current() || chromeTransientRef.current || skillEditorFocused() || checklistFocused() || pillFocused() || noteEditorFocused(),
    [palette.isOpen]
  )
  const shouldIgnoreKeys = useCallback(
    // M129. A skill-editor field having the keyboard is the same situation as
    // an open palette: the user is looking at a text field, `focusedId` still
    // names a terminal (rule 2 keeps it), and a Cmd+V routed below would put
    // the clipboard into a running agent the user is not looking at.
    // M249. The command pill's input is the same situation again (pill.paste.1).
    // M250. A rich note editor is a text surface too; its own edit:* subscriptions act on it.
    // M283. The Orchestrate page covering the canvas is the same situation at page scale:
    // `focusedId` still names a terminal the user cannot see, and the four edit:* chords
    // are MENU IPC — `inert` on the host stops keydown, never them (orch-page.3).
    // D4 (R-008). A focus-locked panel owns the canvas chords. useViewport bails
    // before preventDefault only when this predicate is true, so ⌘N reaches
    // the terminal (⌘J and ⌘Y are the UX pass's exception, above). focusLocked() is a module read, so the callback
    // stays stable and that listener is not torn down on every mousemove.
    () => shouldIgnoreKeysButLock() || focusLocked(),
    [shouldIgnoreKeysButLock]
  )

  // ⌘N (the UX pass): the New task sheet. Read through the ref at press time
  // — the palette's actions are assigned further down — so this stays stable.
  const openNewTask = useCallback(() => { paletteActionsRef.current?.beginStartWork() }, [])

  return { restoreFocus, palette, inputMode, setInputMode, jumpAttentionImplRef, landingTargetRef, jumpToWaiting, onJumpAttention, stepWorkspaceImplRef, onStepWorkspace, toggleMergedImplRef, onToggleMerged, shouldIgnoreKeysButLock, shouldIgnoreKeys, openNewTask }
}
