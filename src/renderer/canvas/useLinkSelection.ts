import { useMemo, useCallback, useEffect, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { linksOf, isTerminalPanel, isChatPanel, type Panel } from '@renderer/panels/panels'
import { EMPTY_SELECTION } from './canvas-constants'
import { railLabel } from '@renderer/shell/rail-rows'
import { isSettledHandoff, recordOrchEvent, adoptedRunId } from '@renderer/orchestration/orch-record'
import { isRestartable } from '@renderer/shell/inspector-fields'
import type { LinkAutomation } from '@shared/handoff'
import { TRIGGER_WORDS } from './trigger-words'
import type { AutomationRow } from '@renderer/shell/Inspector'
import type { PaletteActions } from '@renderer/palette/commands'
import type { PanelSpecTemplate } from '@renderer/session/panel-session'
import type { createRegistry } from '@renderer/session/session-registry'

// THERE IS DELIBERATELY NO `beforeunload` TEARDOWN HERE, and adding one back
// silently deletes M4c's headline feature.
//
// Until M4c this file called registry.disposeAll() on beforeunload, because
// "the renderer is going away" and "these processes should die" were the same
// statement. M4c split them: a teardown detaches the tmux CLIENT while the
// SESSION keeps running, so the next page's pty:create lands back in the same
// process. disposeAll() sends pty:kill for every panel, and pty:kill means
// `tmux kill-session` — the opposite of a detach.
//
// It also WINS the race. beforeunload runs before the navigation starts, so on
// Cmd+R main receives every pty:kill first and window-lifecycle.ts's
// did-start-navigation detachAll() then walks an already-empty map. Measured
// under this repo's own Electron: pty:kill(n1) arrived first, detachAll second.
//
// Renderer teardown is main's job in all three of its shapes
// (did-start-navigation, render-process-gone, closed) and quitting is
// before-quit's (killAll + backend.shutdown()), so nothing here is left
// unhandled. What this loses is freeing xterm/WebGL from the renderer side on
// an orderly reload — which costs nothing, since the page is being destroyed
// and the browser reclaims both anyway.
//
// verify:panels check 26 reloads a real renderer against a real PtyManager on
// a tmux backend and asserts the session survives; that is what fails if this
// listener comes back.

/** M78. The word an edge carries on the canvas for its rule. */
function edgeWord(automation: LinkAutomation): string {
  // One phrasing, verbatim, on the line and in the pane's select (M78's critic).
  if (automation.kind === 'restart-on-exit') return 'restart on exit'
  return TRIGGER_WORDS[automation.trigger]
}

/**
 * What each link says on the canvas, which one is selected, and the outcome a
 * handoff leaves on it.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseLinkSelectionDeps {
  automationResult: Map<string, string>
  automationRowsBuilt: AutomationRow[]
  automationRowsSignature: string
  merged: boolean
  paletteActionsRef: RefObject<PaletteActions | null>
  panels: Panel[]
  panelsRef: RefObject<Panel[]>
  restartWithSpec: (id: string, nextSpec: PanelSpecTemplate) => void
  scrollbackPersistRef: RefObject<boolean>
  selectedIdsRef: RefObject<ReadonlySet<string>>
  selectedLink: { from: string; to: string; } | null
  setAutomationResult: Dispatch<SetStateAction<Map<string, string>>>
  setSelectedConnectorId: Dispatch<SetStateAction<string | null>>
  setSelectedIds: Dispatch<SetStateAction<ReadonlySet<string>>>
  setSelectedLink: Dispatch<SetStateAction<{ from: string; to: string; } | null>>
  shouldIgnoreKeys: () => boolean
  registry: ReturnType<typeof createRegistry>
}

export function useLinkSelection(deps: UseLinkSelectionDeps) {
  const {
    automationResult, automationRowsBuilt, automationRowsSignature, merged, paletteActionsRef, panels, panelsRef, restartWithSpec, scrollbackPersistRef, selectedIdsRef, selectedLink, setAutomationResult, setSelectedConnectorId, setSelectedIds, setSelectedLink, shouldIgnoreKeys, registry
  } = deps
  // M78. What every edge with a rule SAYS on the canvas (principle 13): the
  // trigger in the vocabulary's words, and `⋈ waiting` while a join is owed.
  const edgeLabels = useMemo(() => {
    const out = new Map<string, string>()
    for (const row of automationRowsBuilt) {
      if (!row.enabled) continue
      const key = `${row.from}:${row.to}`
      const result = automationResult.get(key)
      const userLabel = linksOf(panels.find((p) => p.rect.id === row.from) ?? panels[0]!).find((l) => l.to === row.to)?.label
      out.set(key, `${userLabel === undefined ? '' : `${userLabel} · `}${edgeWord(row.automation)}${result !== undefined && result.startsWith('waiting for') ? ' · waiting' : ''}`)
    }
    return out
  }, [automationRowsSignature, automationResult])
  const selectLink = useCallback((from: string, to: string) => {
    selectedIdsRef.current = EMPTY_SELECTION
    setSelectedIds(EMPTY_SELECTION)
    setSelectedConnectorId(null)
    setSelectedLink({ from, to })
  }, [])
  // M78. Delete/Backspace removes the selected edge (one history entry, the
  // palette row's own verb); Escape deselects. Gated like every canvas key.
  useEffect(() => {
    if (selectedLink === null) return
    const onKey = (event: KeyboardEvent): void => {
      if (shouldIgnoreKeys()) return
      // A text field owns its own Backspace — a composer, a file editor, and
      // xterm's helper textarea alike (the M24 lesson). With focus in one of
      // them the edge is removed from the pane or the badge instead.
      const active = document.activeElement
      if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement || active instanceof HTMLSelectElement || (active instanceof HTMLElement && active.isContentEditable)) return
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        paletteActionsRef.current?.removeLink(selectedLink.from, selectedLink.to)
        setSelectedLink(null)
      } else if (event.key === 'Escape') {
        event.preventDefault()
        setSelectedLink(null)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [selectedLink, shouldIgnoreKeys])
  // The merged view has no edge verbs; a workspace switch replaces the panels
  // under a selection. Both clear it rather than leaving a stale key.
  useEffect(() => { if (merged) setSelectedLink(null) }, [merged])
  useEffect(() => {
    if (selectedLink === null) return
    const source = panelsRef.current.find((p) => p.rect.id === selectedLink.from)
    if (source === undefined || !linksOf(source).some((l) => l.to === selectedLink.to)) setSelectedLink(null)
  }, [selectedLink, panels])
  const selectedEdge = useMemo(() => {
    if (selectedLink === null) return null
    const source = panels.find((p) => p.rect.id === selectedLink.from)
    const target = panels.find((p) => p.rect.id === selectedLink.to)
    if (source === undefined || target === undefined) return null
    const link = linksOf(source).find((l) => l.to === selectedLink.to)
    if (link === undefined) return null
    return {
      from: selectedLink.from, to: selectedLink.to,
      source: railLabel(source, undefined), target: railLabel(target, undefined),
      ...(link.label === undefined ? {} : { label: link.label }),
      ...(link.automation === undefined ? {} : { automation: link.automation }),
      canHandoff: (isTerminalPanel(source) || isChatPanel(source)) && (isTerminalPanel(target) || isChatPanel(target)),
      canRestart: isTerminalPanel(source) && isTerminalPanel(target),
      sourceIsChat: isChatPanel(source),
      result: automationResult.get(`${selectedLink.from}:${selectedLink.to}`)
    }
  }, [selectedLink, panels, automationResult])
  // M41: the handoff kind, in its own hook beside the restart effect below —
  // it reacts to the SAME registry.onExit plus busy->idle transitions, reads
  // main's scrollback tail as the payload, and pastes it (never writes). A
  // stable setter so the hook's effect does not re-subscribe every render.
  const setHandoffResult = useCallback((key: string, sentence: string) => {
    setAutomationResult((current) => new Map(current).set(key, sentence))
    // M300. The same funnel, recorded. This map is IN MEMORY — Phase C's
    // deferred item is exactly that after a relaunch a handoff that fired
    // reads `unknown`, because the only record of it was this Map. The
    // durable row is what survives; the lens reads it back in M301.
    // `app` is the honest source: this app ran the automation, and the
    // sentence is its own vocabulary, not an agent's claim.
    //
    // M301 (the critic): only a SETTLED outcome is written. `queued — …` and
    // `waiting for …` describe an in-memory queue and join set that a
    // relaunch empties, so restoring one would draw a `· waiting` edge for a
    // join that can never complete.
    if (!isSettledHandoff(sentence)) return
    const [from, to] = key.split(':')
    void recordOrchEvent({
      runId: adoptedRunId(from ?? key), panelId: from, event: 'handoff', source: 'app',
      title: `Handoff ${from} → ${to}`, detail: sentence,
      // The link's own key, so the lens can match a row to an edge without
      // parsing the title — the title is prose and is allowed to change.
      key
    })
  }, [])
  useEffect(() => registry.onExit((info) => {
    const source = panelsRef.current.find((panel) => panel.rect.id === info.panelId)
    if (!source || !isTerminalPanel(source)) return
    for (const link of linksOf(source)) {
      if (link.automation?.kind !== 'restart-on-exit' || !link.automation.enabled) continue
      const key = `${source.rect.id}:${link.to}`
      const target = panelsRef.current.find((panel) => panel.rect.id === link.to)
      const session = target && isTerminalPanel(target) ? registry.get(target.rect.id) : undefined
      /*
       * M301 (the critic): these three went STRAIGHT to the map and so were
       * never recorded — the lens came back from a relaunch showing remembered
       * handoffs beside forgotten restarts, with nothing saying why. They take
       * the same funnel as every other outcome now.
       */
      if (!target || !isTerminalPanel(target) || !session || session.dormant) {
        setHandoffResult(key, 'skipped: target is dormant')
        continue
      }
      if (!isRestartable(session.status)) {
        setHandoffResult(key, 'skipped: target has not started')
        continue
      }
      setHandoffResult(key, `ran after exit ${info.exitCode}`)
      restartWithSpec(target.rect.id, target.spec)
    }
  }), [registry, restartWithSpec])

  const scrollbackEnabled = useCallback(() => scrollbackPersistRef.current, [])

  return { edgeLabels, selectLink, selectedEdge, setHandoffResult, scrollbackEnabled }
}
