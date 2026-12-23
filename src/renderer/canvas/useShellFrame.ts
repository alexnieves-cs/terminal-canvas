import { useRef, useLayoutEffect, useEffect, type RefObject } from 'react'
import { useShellBreakpoint } from '@renderer/shell/useShellBreakpoint'
import { useShellChrome, type ShellChrome } from '@renderer/shell/useShellChrome'
import { useDockExpanded } from '@renderer/shell/useDockExpanded'
import { useHeldScale } from './held-scale'
import { isTurned } from '@renderer/movement/turn-toggle'
import type { PaletteController } from '@renderer/palette/usePalette'
import type { Panel } from '@renderer/panels/panels'
import type { Viewport } from './viewport'
import type { SettingRow } from '@shared/ipc-contract'
import type { SplashMode } from './splash'
import type { PersistedWorkItem } from '@shared/work-items'

/**
 * What stands around the canvas: the breakpoint, the columns and drawers, the
 * view held still when one opens, and where focus goes when a page covers it.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseShellFrameDeps {
  canvasCoveredRef: RefObject<boolean>
  chromeRef: RefObject<ShellChrome>
  chromeTransientRef: RefObject<boolean>
  hostRef: RefObject<HTMLDivElement | null>
  inspectorPinned: boolean
  inspectorWidth: number
  merged: boolean
  navWidth: number
  palette: PaletteController
  panels: Panel[]
  restoreCamera: (camera: Viewport) => void
  selectedConnectorId: string | null
  selectedIds: ReadonlySet<string>
  settingRows: SettingRow[]
  shellRef: RefObject<HTMLDivElement | null>
  splash: SplashMode
  viewport: Viewport
  workItems: PersistedWorkItem[]
}

export function useShellFrame(deps: UseShellFrameDeps) {
  const {
    canvasCoveredRef, chromeRef, chromeTransientRef, hostRef, inspectorPinned, inspectorWidth, merged, navWidth, palette, panels, restoreCamera, selectedConnectorId, selectedIds, settingRows, shellRef, splash, viewport, workItems
  } = deps
  // Rail and inspector visibility, persisted through main's settings store and
  // chorded on Cmd+\ / ⇧Cmd+\. Sits beside glowEnabled and pipsEnabled above
  // because it is the same kind of state and reads exactly the way they do:
  // its own settings:list call (settingRows is empty until the palette has
  // been opened, and the frame must be right on the first paint), re-run
  // whenever settingRows changes identity. That last half is not optional —
  // both settings are ordinary booleans, so main auto-generates a palette row
  // for each, and without the dependency a palette toggle would persist while
  // the rail never moved. See useShellChrome's own doc comment and
  // verify:panels 78.
  // M46. The shell measures ITSELF for its breakpoint (never the window —
  // useShellBreakpoint's own comment), and the chrome hook turns the
  // persisted booleans into what they mean at this width.
  const shellBp = useShellBreakpoint(shellRef)
  const chrome = useShellChrome({
    paletteIsOpen: palette.isOpen,
    settingsSignal: settingRows,
    bp: shellBp,
    // The splash is a canvas affordance; a persisted centerView of
    // 'orchestration' would restore straight over it with nothing shown.
    suppressOrchestrationOnBoot: splash !== 'none',
    // The launcher's own key, so the quiet shell and the launcher can never
    // disagree about whether this is a first workspace.
    firstWorkspace: panels.length === 0 && !merged,
    tasks: workItems.length
  })
  // Backlog #13. The dock's labelled mode: remembered, else Wide's default.
  const dock = useDockExpanded(shellBp)
  // The quiet shell ending opens the rail (and at Wide the inspector) in the
  // SAME commit that adds the first object — which was
  // placed in the wider, rail-less host. Without this the object jumps
  // sideways by half a column the moment the normal layout returns (and the
  // next spawn lands on top of it: verify:panels:shell 107 found it as a
  // click on the wrong panel). Only the flip is compensated; a ⌘\ toggle
  // keeps its old behaviour. The columns have no transition, so the widths
  // are exact, and restoreCamera is a set, not a flight.
  const firstWorkspaceNow = panels.length === 0 && !merged
  // M303 (Quiet instrument). Outside Compact, an UNPINNED inspector floats
  // over the canvas and only while something is selected: it answers "what
  // is this", and with nothing selected there is no this. It never takes a
  // column in that mode — a column that opened on the click that selected a
  // panel would narrow the host mid-gesture and slide the panel out from
  // under the cursor. Pinned keeps M46's resident column at every width.
  const ctxFloat = false && chrome.bp !== 'compact' && chrome.ctxVisible && !inspectorPinned
  const ctxResident = chrome.ctxVisible && !ctxFloat
  // `shell--inspector-collapsed` keeps its M46 meaning — the region is not on
  // screen — so a floating sheet that IS showing drops it; the float class
  // zeroes the column itself.
  // M389. A selected connector floats the inspector too: its route, arrows and label are configuration.
  const ctxFloatShown = ctxFloat && (selectedIds.size > 0 || selectedConnectorId !== null)
  const quietShellRef = useRef({ first: firstWorkspaceNow, nav: chrome.navVisible, ctx: ctxResident })
  useLayoutEffect(() => {
    const prev = quietShellRef.current
    quietShellRef.current = { first: firstWorkspaceNow, nav: chrome.navVisible, ctx: ctxResident }
    // BOTH ways, so the pair cancels: in (a reset, a last close) pans by +half,
    // out pans back. Compensating only the way out left every later object
    // half a column away in WORLD space from where it lands without the
    // quiet shell — verify:panels:shell 107 again. So on an empty canvas the
    // camera reads INITIAL plus that half (verify:panels:core 23 says so),
    // which is INITIAL's picture in the wider host.
    if (prev.first === firstWorkspaceNow || chrome.bp === 'compact') return
    // Positive = the host got narrower; a column opening on either side
    // moves the host's centre by half its width, towards the other side.
    const narrowed = (Number(chrome.navVisible) - Number(prev.nav)) * navWidth
      + (Number(ctxResident) - Number(prev.ctx)) * inspectorWidth
    if (narrowed === 0) return
    restoreCamera({ ...viewport, x: viewport.x - narrowed / 2 })
    // viewport is read at the flip, deliberately not a dependency: keyed on
    // it this would re-run on every pan.
  }, [firstWorkspaceNow, chrome.navVisible, ctxResident, chrome.bp, navWidth, inspectorWidth, restoreCamera])
  // A transient surface (a Compact drawer, the Attention popover) stands the
  // canvas's shortcuts down exactly as the palette does — ONE predicate,
  // composed below, never a copy (spec §7.6). Read through a ref so
  // shouldIgnoreKeys keeps its identity.
  chromeTransientRef.current = chrome.navDrawer || chrome.ctxDrawer || chrome.attentionOpen
  chromeRef.current = chrome
  // M283. Orchestrate is a separate PAGE over a canvas that stays mounted (M268): its
  // sessions keep running, but nothing typed there may reach them. A ref of its own, not
  // folded into chromeTransientRef — that one also arms the outside-click dismissal of
  // the drawers, and every mousedown on Orchestrate would trip it. Read by
  // shouldIgnoreKeys, declared above, only from handlers long after this assignment.
  const heldScale = useHeldScale(viewport.scale)
  // M920. `useTurned` is a hook below the tail, so this READS the bit; that hook is what re-renders Canvas when it changes.
  const canvasCovered = chrome.centerView !== 'canvas' || isTurned()
  canvasCoveredRef.current = canvasCovered
  // M283. The element that last had focus INSIDE the canvas host, kept so a return from
  // Orchestrate hands the keyboard back — without it the user's next keystroke after the
  // round trip goes nowhere. Cleared when focus moves deliberately to something OUTSIDE
  // the host (a rail field), so a return never steals it back from there.
  const lastHostFocusRef = useRef<HTMLElement | null>(null)
  // NATIVE focusin/focusout on the DOCUMENT, tested against the host read at event time.
  // Not React's onFocusCapture (xterm builds its textarea imperatively, outside React's
  // tree), and not a listener on the host node itself — that node is re-created during
  // the app's life while Canvas stays mounted, so a listener bound once stayed on a node
  // no longer in the page (orch-page.4 read the record as null, terminal focused, twice).
  useEffect(() => {
    const onIn = (event: FocusEvent): void => {
      const host = hostRef.current
      if (host !== null && event.target instanceof HTMLElement && host.contains(event.target)) lastHostFocusRef.current = event.target
    }
    const onOut = (event: FocusEvent): void => {
      const host = hostRef.current
      // Focus going to NOTHING (our own blur below, a window switch) keeps the record;
      // focus moving deliberately from the host to something OUTSIDE it drops it.
      const from = event.target
      const next = event.relatedTarget
      if (host === null || !(from instanceof Node) || !host.contains(from)) return
      if (next instanceof Node && !host.contains(next)) lastHostFocusRef.current = null
    }
    document.addEventListener('focusin', onIn)
    document.addEventListener('focusout', onOut)
    return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut) }
  }, [])
  useLayoutEffect(() => {
    const host = hostRef.current
    const active = document.activeElement
    // The canvas page's side regions (navigator, file tree, inspector) collapse to
    // ZERO-WIDTH columns under Orchestrate, never display:none (the shell's load-bearing
    // rule), so their controls stayed in the tab order: Tab on Orchestrate walked into the
    // hidden inspector, whose primary action is a terminal's Restart (orch-page.4 found it).
    // Set here because those components own their roots and forward no attributes.
    for (const region of shellRef.current?.querySelectorAll<HTMLElement>('.shell__rail, .shell__tree, .shell__inspector') ?? []) {
      region.inert = chrome.centerView !== 'canvas'
    }
    if (canvasCovered) {
      // Blurred HERE, explicitly, rather than trusting `inert` to do it: Chromium's
      // focus fixup for an inert subtree runs lazily at a later style pass, and until it
      // does the terminal's textarea still takes a real keystroke (orch-page.3).
      // The side regions only count under Orchestrate: under the world they stay usable.
      if (active instanceof HTMLElement && (host?.contains(active) === true || (chrome.centerView !== 'canvas' && active.closest('.shell__rail, .shell__tree, .shell__inspector') !== null))) active.blur()
      return
    }
    // A task LATER, not here (a timeout, not a frame — a hidden window throttles frames): a Radix focus scope on the Orchestrate page hands focus
    // back to a body-level focus guard in its UNMOUNT cleanup, a passive effect that runs
    // after this layout effect — restored here, the keyboard was taken straight back
    // (orch-page.4 measured it on `span[data-radix-focus-guard]`).
    const later = window.setTimeout(() => {
      const el = lastHostFocusRef.current
      if (el === null || !el.isConnected) return
      // Yield only to a place the user is TYPING — a rail field, the command box. A
      // Dock or tab button that Tab or a click left focused on the way back is not
      // somewhere keystrokes are meant to go, and leaving it would strand them.
      const now = document.activeElement
      if (now instanceof HTMLElement && now !== document.body && now.closest('input, textarea, select, [contenteditable="true"]') !== null) return
      el.focus({ preventScroll: true })
    }, 0)
    return () => window.clearTimeout(later)
  }, [chrome.centerView, canvasCovered])

  return { chrome, dock, ctxResident, ctxFloatShown, heldScale, canvasCovered, lastHostFocusRef }
}
