import { useState, useRef, useCallback, useMemo, useEffect, type RefObject } from 'react'
import type { PanelSearchResult } from '@shared/ipc-contract'
import { type WorkEvidenceRow, searchWork } from '@shared/work-search'
import { type CapabilityAnswer, normalizeCapability, capabilityAcross } from '@shared/toolbox-query'
import { inspectionDirectory } from './inspection-directory'
import { panelName } from '@renderer/palette/panel-name'
import { isWorkPanel, type Panel } from '@renderer/panels/panels'
import type { PaletteController } from '@renderer/palette/usePalette'
import type { RetainedOutcome } from '@shared/retained-outcomes'
import type { PersistedWorkItem } from '@shared/work-items'

/**
 * The palette's three searches: what panels printed, what tasks hold, and which
 * panel can use a tool.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseWorkSearchDeps {
  palette: PaletteController
  panels: Panel[]
  panelsRef: RefObject<Panel[]>
  retainedOutcomes: RetainedOutcome[]
  workItems: PersistedWorkItem[]
}

export function useWorkSearch(deps: UseWorkSearchDeps) {
  const {
    palette, panels, panelsRef, retainedOutcomes, workItems
  } = deps
  // M42 — search across every panel, over the durable log. The palette owns
  // the query (its input box IS the term) and reports it here while its scope
  // is `search`; Canvas debounces 120ms, asks main, and holds the answer.
  // Both are CLEARED when the scope leaves search, so a reopened palette
  // starts from no answer (null), not stale hits.
  const [searchResults, setSearchResults] = useState<PanelSearchResult | null>(null)
  const searchQueryRef = useRef('')
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // D13. The query as STATE too, for the renderer-side half (tasks and
  // retained outcomes) — the ref stays the stale-reply guard for main's half.
  const [workSearchQuery, setWorkSearchQuery] = useState('')
  const [workEvidence, setWorkEvidence] = useState<readonly WorkEvidenceRow[]>([])
  const onSearchQuery = useCallback((query: string) => {
    searchQueryRef.current = query
    setWorkSearchQuery(query)
    if (searchTimerRef.current !== null) clearTimeout(searchTimerRef.current)
    if (query.trim() === '') {
      // An empty box is "no answer yet" (null), NOT "no matches" ([]): the
      // three empty states depend on that distinction.
      setSearchResults(null)
      return
    }
    searchTimerRef.current = setTimeout(() => {
      const q = query
      void window.canvas.scrollback.search(q).then((hits) => {
        // Ignore an answer that arrived after the user typed on — only the
        // latest query's result may land.
        if (searchQueryRef.current === q) setSearchResults(hits)
      }, (err: unknown) => {
        // D13. The invoke ITSELF failing is a failure, never "no matches":
        // the row names it, and the tasks half still answers beneath it.
        if (searchQueryRef.current !== q) return
        // Electron's own rejection text, never pane content — main already scrubbed any reader's reason.
        const reason = err instanceof Error ? err.message : 'the search did not answer'
        setSearchResults({ hits: [], capped: false, cap: 0, redacted: 0, failures: [{ source: 'terminal and chat logs', reason }] })
      })
    }, 120)
  }, [])
  // M365. The capability query: while the palette's `capability` scope is
  // open, every panel with a toolbox directory (the inspector's own rule,
  // `inspectionDirectory(…, 'tools')`, asked rather than copied — M194) is
  // answered from main's toolbox read, one read per distinct directory. The
  // reads are main's cached ones (ToolboxCache), and only the LATEST query's
  // answers land. '' clears them, so a reopened scope starts from none.
  const [capability, setCapability] = useState<{ panelId: string; label: string; answer: CapabilityAnswer }[] | null>(null)
  const capabilityQueryRef = useRef('')
  const onCapabilityQuery = useCallback((query: string) => {
    capabilityQueryRef.current = query
    if (normalizeCapability(query) === '') { setCapability(null); return }
    const asked = panelsRef.current.flatMap((p) => {
      const d = inspectionDirectory(p, 'tools')
      return d.kind === 'known' ? [{ panelId: p.rect.id, label: panelName(p), cwd: d.cwd }] : []
    })
    void capabilityAcross(query, asked, (panelId, cwd) => window.canvas.toolbox.read({ panelId, cwd })).then((rows) => {
      if (capabilityQueryRef.current !== query) return
      setCapability(rows)
    })
  }, [])
  const workSearch = useMemo(() => {
    if (workSearchQuery.trim() === '') return null
    const cards = new Map<string, string>()
    for (const p of panels) if (isWorkPanel(p)) cards.set(p.work.itemId, p.rect.id)
    return searchWork(workSearchQuery, workItems, retainedOutcomes, (itemId) => cards.get(itemId), undefined, workEvidence)
  }, [workSearchQuery, workItems, retainedOutcomes, panels, workEvidence])
  // M320. The record's per-task index (check runs, reviewed paths, captures),
  // read once each time the search scope opens — a reference list, not content.
  useEffect(() => {
    if (palette.scope !== 'search' || typeof window.canvas?.tasks?.index !== 'function') return
    let live = true
    void window.canvas.tasks.index().then((rows) => { if (live) setWorkEvidence(rows) }, () => undefined)
    return () => { live = false }
  }, [palette.scope])
  // Leaving the search scope drops the answer, so the next open starts clean.
  useEffect(() => {
    if (palette.scope !== 'search') {
      if (searchTimerRef.current !== null) clearTimeout(searchTimerRef.current)
      searchQueryRef.current = ''
      setWorkSearchQuery('')
      setSearchResults(null)
    }
  }, [palette.scope])

  return { searchResults, onSearchQuery, capability, onCapabilityQuery, workSearch }
}
