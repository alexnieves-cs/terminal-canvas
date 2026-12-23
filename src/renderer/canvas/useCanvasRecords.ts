import { useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { type Panel, firstRunPanels, isTerminalPanel } from '@renderer/panels/panels'
import { toPanels } from '@renderer/panels/layout-adapt'
import { panelLabel } from './canvas-constants'
import type { CanvasGroup } from '@renderer/groups/groups'
import type { PersistedBookmark, PersistedRun } from '@shared/layout-schema'
import { sealAbandoned } from './run-model'
import type { Annotation } from '@shared/annotations'
import type { PersistedStarter } from '@shared/starter'
import type { PersistedOrchestrate } from '@shared/orchestrate-prefs'
import { type PersistedWorkItem, carryWorkItem, WORK_ITEM_STATES } from '@shared/work-items'
import { type RetainedOutcome, retainOutcome } from '@shared/retained-outcomes'
import type { ResumeSummary } from '@shared/resume-summary'
import type { BoardVerbs } from './useBoardVerbs'
import { onChatTurnStart } from '@renderer/chat/chat-store'
import { forgetAllEdges } from './useEdgeActivity'
import { forgetAllAgentLinks } from './agent-links-store'
import type { PersistedTemplate } from '@shared/templates'
import type { AgentPlanCaller } from '@shared/plan'
import type { SpawnResult } from '@shared/ipc-contract'
import type { CanvasState } from '@shared/layout-schema/types'

/**
 * The records a workspace is made of, as React state, and the mirror ref a
 * listener that installs once reads each of them through.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseCanvasRecordsDeps {
  initial: CanvasState
}

export function useCanvasRecords(deps: UseCanvasRecordsDeps) {
  const {
    initial
  } = deps
  // An empty panel list means first run (or a reset canvas): the store returns
  // no panels and the renderer decides what "nothing" opens with. That also
  // makes closing every panel and relaunching give back one fresh panel rather
  // than a blank canvas — intended, since a canvas with nothing on it and no
  // visible affordance is the outcome this design already rejected.
  const [panels, setPanels] = useState<Panel[]>(() =>
    initial.panels.length > 0 ? toPanels(initial.panels) : firstRunPanels()
  )
  // A mirror for every listener that installs once: panels changes on every
  // frame of a drag.
  const panelsRef = useRef(panels)
  panelsRef.current = panels
  // Brief #20. The terminals that came back from disk, fixed at mount — the
  // reopen notice's subject. Read from the first `panels` value, never from a
  // later one: a panel spawned after launch was not restored.
  const [restoredTerminals] = useState(() => (initial.panels.length > 0 ? panels.filter(isTerminalPanel).map((p) => ({ id: p.rect.id, label: panelLabel(p) })) : []))
  const [groups, setGroups] = useState<CanvasGroup[]>(() => initial.groups ?? [])
  const groupsRef = useRef(groups)
  groupsRef.current = groups
  // M56. Bookmarks: places, persisted beside the camera, per workspace.
  const [bookmarks, setBookmarks] = useState<PersistedBookmark[]>(() => initial.bookmarks ?? [])
  // M79. Runs: a history kept with the layout, owned by useRuns below.
  // M121 (6). `sealAbandoned` seals every open run at load — the idle predicate
  // it now takes is inert here (every panel is idle at load), and the stale
  // row a seeded `running` auto status shows comes through useRuns.onAutoEvent;
  // carried to M124 rather than redesigned here.
  const [runs, setRuns] = useState<PersistedRun[]>(() => sealAbandoned(initial.runs ?? [], Date.now()))
  // M316. The runs THIS launch's seal cut off — open in the saved layout, so
  // the relaunch interrupted them. Fixed at mount: a run sealed last launch
  // was already told about then, and is not news now.
  const [runsCutOff] = useState<ReadonlySet<string>>(() => new Set((initial.runs ?? []).filter((r) => r.endedAt === undefined).map((r) => r.id)))
  // M93. Notes in the margins: layout, saved with the workspace, absent on disk when empty.
  const [annotations, setAnnotations] = useState<Annotation[]>(() => initial.annotations ?? [])
  // M181. The starter record: which manifest keys were ever applied to this
  // workspace. Absent until the first application; a record, not layout —
  // never in history, kept across a reset's undo like runs and bookmarks.
  const [starter, setStarter] = useState<PersistedStarter | undefined>(() => initial.starter)
  // M287. Orchestrate's per-workspace layout record: seeded from the workspace,
  // written by the Orchestrate page, saved beside the starter.
  const [orchestrate, setOrchestrate] = useState<PersistedOrchestrate | undefined>(() => initial.orchestrate)
  const orchestrateRef = useRef(orchestrate)
  orchestrateRef.current = orchestrate
  const starterRef = useRef(starter)
  starterRef.current = starter
  const annotationsRef = useRef(annotations)
  annotationsRef.current = annotations
  // M113. The board's records: saved with the workspace, absent on disk when
  // empty, and NOT in history — records like runs and bookmarks, not layout.
  const [workItems, setWorkItems] = useState<PersistedWorkItem[]>(() => initial.workItems ?? [])
  const workItemsRef = useRef(workItems)
  workItemsRef.current = workItems
  // D11. This record is intentionally separate from the live panel graph:
  // close removes geometry, never the task's retained meaning.
  const [retainedOutcomes, setRetainedOutcomes] = useState<RetainedOutcome[]>(() => initial.retainedOutcomes ?? [])
  const retainedOutcomesRef = useRef(retainedOutcomes)
  retainedOutcomesRef.current = retainedOutcomes
  const [resumeDismissed, setResumeDismissed] = useState(false)
  const [resumeSummary, setResumeSummary] = useState<ResumeSummary | null>(null)
  // #10. The resumed task's next action, shown in its lens bar after Continue — the summary's collapsed form.
  const [resumedNext, setResumedNext] = useState<{ itemId: string; text: string; action?: ResumeSummary['action'] } | null>(null)
  // M114/M115. The board verbs Canvas installs after the palette memo exists (see usePaletteActions' boardVerbsRef).
  const boardVerbsRef = useRef<BoardVerbs>({})
  const markLaneClosed = useCallback((chatId: string) => {
    const item = workItemsRef.current.find((candidate) => candidate.panelId === chatId)
    if (item !== undefined) {
      const captured = retainOutcome(item, runsRef.current, Date.now())
      if (captured !== null) setRetainedOutcomes((current) => [captured, ...current.filter((outcome) => outcome.itemId !== item.id)].slice(0, 200))
    }
    setWorkItems((current) => current.some((i) => i.panelId === chatId)
      ? current.map((i) => (i.panelId === chatId ? carryWorkItem({ ...i, note: 'lane closed', anchor: undefined, updatedAt: Date.now() }) : i))
      : current)
  }, [])
  // M114. `working` from the RUNTIME: the lane chat's first message start.
  useEffect(() => onChatTurnStart((chatId) => {
    setWorkItems((current) => current.some((i) => i.panelId === chatId && i.state === WORK_ITEM_STATES[0])
      ? current.map((i) => (i.panelId === chatId && i.state === WORK_ITEM_STATES[0] ? carryWorkItem({ ...i, state: WORK_ITEM_STATES[1] as PersistedWorkItem['state'], updatedAt: Date.now() }) : i))
      : current)
  }), [])
  // M93. Annotate mode is EXPLICIT: entered from the palette, left by Escape
  // or the strip's Done. A selected note is the canvas's, like a selected
  // edge; the editing note is the one whose input is open.
  const [annotating, setAnnotating] = useState(false)
  const [selectedAnnotation, setSelectedAnnotation] = useState<string | null>(null)
  const [editingAnnotation, setEditingAnnotation] = useState<string | null>(null)
  // M395. Read by endAnnotate at press time: the label still being typed is
  // left to its editor's own commit, never dropped as empty under it.
  const editingAnnotationRef = useRef(editingAnnotation)
  editingAnnotationRef.current = editingAnnotation
  const annotationSeq = useRef(0)
  // The pointer hook is called above the verb's declaration (the M28 ordering
  // rule): it reads the verb through a ref, as beginNewChatRef does.
  const placeAnnotationRef = useRef<(world: { x: number; y: number }) => boolean>(() => false)
  // M155. The annotate mode's TOOL (`label` places M93's note, `draw` inks a
  // stroke) — a view state, remembered for the session, never persisted —
  // and the stroke in progress, painted live by the layer.
  const [annotateTool, setAnnotateTool] = useState<'label' | 'draw'>('label')
  const [inkDraft, setInkDraft] = useState<Array<[number, number]> | null>(null)
  const inkToolRef = useRef<() => boolean>(() => false)
  const commitInkRef = useRef<(points: Array<[number, number]>, scale: number) => void>(() => {})
  const runsRef = useRef(runs)
  runsRef.current = runs
  // M79. useRuns is created far below (it needs restartWithSpec); the workspace
  // verbs above it reach its `forgetOpen` through a ref, the same indirection
  // every other late-declared verb here uses.
  const forgetOpenRunsRef = useRef<() => void>(() => {})
  // M231. A workspace switch replaces every panel, so every edge signal it
  // held is about panels that are no longer on this canvas. Cleared here,
  // beside the runs it belongs with, rather than left to the per-panel
  // forgetEdgesFor calls — those fire on CLOSE, and a workspace switch closes
  // nothing.
  const forgetOpenRuns = useCallback(() => { forgetOpenRunsRef.current(); forgetAllEdges(); forgetAllAgentLinks() }, [])
  // M80. The sheet is opened by usePaletteActions, which is created above the
  // instantiate verb; the ref is the same indirection every late verb uses.
  const instantiateTemplateRef = useRef<(template: PersistedTemplate, values: Record<string, string>, caller?: AgentPlanCaller) => Promise<SpawnResult>>(async () => ({ kind: 'refused', reason: 'the canvas is not ready' }))
  const instantiateTemplateStable = useCallback((template: PersistedTemplate, values: Record<string, string>) => instantiateTemplateRef.current(template, values), [])
  /**
   * M133. How many times M80's instantiation has been ENTERED, for
   * `workflow.panel.1e`: the whole claim of the workflow panel's Run is that
   * it reaches this one function and never a second copy of it, and only a
   * count can tell those apart. A ref, not state — nothing renders from it.
   */
  const instantiateCountRef = useRef(0)
  // The open run's duration ticks once a second, and only while one is open:
  // Date.now() read every render would give the rail's rows a new identity at
  // drag frequency (M79's verifier).
  const [runTick, setRunTick] = useState(0)
  const bookmarksRef = useRef(bookmarks)
  bookmarksRef.current = bookmarks
  const bookmarkRows = useMemo(() => bookmarks.map((b) => ({ id: b.id, name: b.name })), [bookmarks])
  const nextGroupIdRef = useRef(
    (initial.groups ?? []).reduce((next, group) => {
      const match = /^g(\d+)$/.exec(group.id)
      return match ? Math.max(next, Number(match[1]) + 1) : next
    }, 1)
  )

  return { panels, setPanels, panelsRef, restoredTerminals, groups, setGroups, groupsRef, bookmarks, setBookmarks, runs, setRuns, runsCutOff, annotations, setAnnotations, starter, setStarter, orchestrate, setOrchestrate, orchestrateRef, starterRef, annotationsRef, workItems, setWorkItems, workItemsRef, retainedOutcomes, setRetainedOutcomes, retainedOutcomesRef, resumeDismissed, setResumeDismissed, resumeSummary, setResumeSummary, resumedNext, setResumedNext, boardVerbsRef, markLaneClosed, annotating, setAnnotating, selectedAnnotation, setSelectedAnnotation, editingAnnotation, setEditingAnnotation, editingAnnotationRef, annotationSeq, placeAnnotationRef, annotateTool, setAnnotateTool, inkDraft, setInkDraft, inkToolRef, commitInkRef, runsRef, forgetOpenRunsRef, forgetOpenRuns, instantiateTemplateRef, instantiateTemplateStable, instantiateCountRef, runTick, setRunTick, bookmarksRef, bookmarkRows, nextGroupIdRef }
}
