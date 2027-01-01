import { useRef, useState, useCallback, type Dispatch, type SetStateAction } from 'react'
import { seedAfter } from '@renderer/panels/recover'
import { type History, createHistory, joinHistory, joinedState, pushHistory } from '@renderer/panels/history'
import type { Panel } from '@renderer/panels/panels'
import type { Annotation } from '@shared/annotations'

/**
 * The panel id counter and the undo stack, with the caption stacks that travel
 * beside it.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseCanvasHistoryDeps {
  allPanelIds: readonly string[]
  panels: Panel[]
}

export function useCanvasHistory(deps: UseCanvasHistoryDeps) {
  const {
    allPanelIds, panels
  } = deps
  // Declared before useViewport (which takes it as an argument) rather than
  // grouped with the other callbacks below: a const used before its
  // declaration is a TDZ error, not just a style preference.
  //
  // The id is a monotonic sequence, NOT the array's length. Length-derived ids
  // were sound while the array only grew; removePanel breaks that — spawn n13, close any
  // panel, spawn again, and the second panel is n13 too. Every consequence is
  // silent: registry.ensure returns the EXISTING session, so the new panel
  // renders the old one's handle.host (which can only live in one slot), and
  // setPanelRect/removePanel then act on both entries at once. The counter is a
  // ref rather than state because nothing renders it. `n` keeps it clear of the
  // seed panels' `s` ids.
  //
  // Seeded from the RESTORED ids, never from a constant. `1` on every run was
  // sound while the array always started empty; persistence breaks that.
  // Restore a canvas holding n5, press Cmd+N five times, and the fifth panel is
  // n5 too — the same duplicate-id defect the comment above describes,
  // resurrected through a different door.
  //
  // M7: seeded from `allPanelIds` — EVERY workspace's ids, not just this
  // one's (`initial.panels`) — for the same persistence reason, arriving
  // through a different door. PanelId doubles as the tmux session name, so
  // Cmd+N in workspace B minting an id workspace A already uses is two panels
  // naming one session; the second to go live attaches to the first one's
  // process, with nothing visibly wrong on either panel. `switchWorkspace`
  // re-seeds this same ref from ActivateResult.allPanelIds on every switch,
  // for the identical reason.
  // ONE seeding rule for all five prefixes, shared with switchWorkspace and
  // with M55's recovery: seedAfter (panels/recover.ts). The character class
  // used to live inline here and in useWorkspaceVerbs, each warning that
  // missing the other reopened the duplicate-id defect; a third copy for
  // recovery would have been a third door.
  const nextIdRef = useRef(seedAfter(allPanelIds, 1))
  // The undo stack holds Panel[] — the same array persistence already
  // serialises. Camera moves are deliberately absent: pan and zoom are
  // continuous and self-evidently reversible by doing the opposite, and
  // putting them here would make Cmd+Z usually rewind a scroll instead of the
  // edit the user meant.
  //
  // The `present` half of History is read only through the updater callbacks
  // below (setHistory((h) => ...)), never off a `history` local — every read
  // site needs the LATEST past/future, and closing over a render's snapshot
  // would undo/redo against a stale stack the moment two edits landed in the
  // same tick. Destructuring only the setter also keeps `noUnusedLocals`
  // honest instead of manufacturing a read nothing else needs.
  // M409: `history` is also read for whether ⌘K's Undo/Redo rows can run
  // (two booleans, below). Never undo against it, for the reason above.
  const [history, setHistoryState] = useState<History<Panel[]>>(() => createHistory(panels))
  // M407. The history as the LAST updater left it — read by the test hook's
  // depth and nothing that decides an undo (those decide inside the updater).
  // M407 follow-up: assigned inside the updater, never from the render's
  // `history` (which lags every update still queued in this tick).
  const historyRef = useRef(history)
  /**
   * M407. A RETIRED CAPTION COMES BACK ON ⌘Z. The panel history holds panels,
   * not annotations, so a retirement is its own entry here, pinned to the
   * history's `present` as it stood right after the press that retired it
   * (the press may also have raised the panel — one history push). ⌘Z takes
   * the retirement back while that is still the present, i.e. while it is the
   * newest thing that happened; once a later edit moved the panels, ⌘Z walks
   * the panel history back to that present first, and the caption returns on
   * the press after. `present: null` until the press's render commits.
   */
  const captionUndoRef = useRef<Array<{ present: Panel[] | null; captions: Annotation[] }>>([])
  const captionRedoRef = useRef<Array<{ present: Panel[]; captions: Annotation[] }>>([])
  /**
   * M407 follow-up. Every history write goes through here. An UPDATER (commit,
   * undo, redo) records what it returns in `historyRef`; a plain VALUE is a
   * reset (`createHistory` — reset, a workspace switch, a move out), and a
   * reset drops the caption entries with the panels' past: they were pinned
   * to a `present` that no longer exists, and after a switch they would put
   * one workspace's captions back on another's canvas.
   */
  const setHistory = useCallback<Dispatch<SetStateAction<History<Panel[]>>>>((update) => {
    if (typeof update !== 'function') { captionUndoRef.current = []; captionRedoRef.current = [] }
    setHistoryState((h) => {
      const next = typeof update === 'function' ? update(h) : update
      historyRef.current = next
      return next
    })
  }, [])

  // Declared before onSpawn (which uses it) rather than grouped with the
  // other undo plumbing below applyHistory needs: applyHistory itself needs
  // setSelectedIds/setFocusedId/setDormantIds, which are not declared until
  // further down, so it is defined after them. commitHistory has no such
  // dependency and can be pushed up here instead of forward-declaring onSpawn.
  //
  // A note on a pattern used throughout this file's history plumbing: onSpawn,
  // onClosePanel, and onSelectPanel below all call commitHistory (which itself
  // calls setHistory) from INSIDE a setPanels(current => ...) updater, and the
  // undo/redo paths (the effect above and __m4bUndo) call applyHistory (which
  // calls four more setters) from inside a setHistory updater. React's
  // documented contract is that updater functions are pure — no side effects.
  // This is safe ONLY because this app deliberately runs without StrictMode
  // (see src/renderer/main.tsx and CLAUDE.md's "No StrictMode" note): under
  // StrictMode, React double-invokes updaters in development to surface
  // exactly this kind of impurity, and every operation here (pushHistory,
  // registry.dispose, the setState calls in applyHistory) is idempotent under
  // a second invocation with the same arguments, but the DOUBLE-INVOCATION
  // itself — two dispose() calls, two history pushes — is not something this
  // code has been proven against. If StrictMode is ever turned back on, this
  // whole call chain needs re-auditing before trusting it again.
  const commitHistory = useCallback((next: Panel[]) => {
    // M407. A new edit drops a caption's redo, as it drops the panels' future.
    captionRedoRef.current = []
    setHistory((h) => pushHistory(h, next))
  }, [])

  /** M1408. Not an edit of the person's: every state they can go back to has it too (history.ts). */
  const joinPanels = useCallback((change: (panels: Panel[]) => Panel[]) => {
    setHistory((h) => {
      const next = joinHistory(h, change)
      for (const entry of [...captionUndoRef.current, ...captionRedoRef.current]) if (entry.present !== null) entry.present = joinedState(h, next, entry.present)
      return next
    })
  }, [])

  return { nextIdRef, history, historyRef, captionUndoRef, captionRedoRef, setHistory, commitHistory, joinPanels }
}
