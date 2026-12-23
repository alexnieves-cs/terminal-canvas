import { useRef, useMemo, useCallback, type JSX, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { LiveBinding } from '@renderer/flowchart/ShapeLayer'
import { planView, type PlanStepView } from '@shared/task-plan'
import { isShapePanel, isWatcherPanel, type Panel } from '@renderer/panels/panels'
import { getWatch } from '@renderer/watcher/watcher-store'
import { FirstTaskHint } from './FirstTaskHint'
import type { BoardVerbs } from './useBoardVerbs'
import type { PaletteActions } from '@renderer/palette/commands'
import type { PersistedWorkItem, WorkItemAnchor } from '@shared/work-items'
import type { RailRow } from '@renderer/shell/rail-rows'
import type { ReviewHandoff } from '@shared/review-readiness'
import type { TaskQueue } from '@renderer/shell/task-queue'

/**
 * The live panel a flowchart shape is bound to, and the small per-panel verbs
 * the world layer hands down.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseLiveShapesDeps {
  boardVerbsRef: RefObject<BoardVerbs>
  displayPanels: Panel[]
  firstTask: { panelId: string; sent: boolean; itemId?: string | undefined; } | null
  hintsSeen: ReadonlySet<string>
  markHint: (id: string) => void
  paletteActionsRef: RefObject<PaletteActions | null>
  panels: Panel[]
  patchWorkItem: (itemId: string, fields: Partial<PersistedWorkItem> & { anchor?: WorkItemAnchor | undefined; note?: string | undefined; }) => void
  planViewsFor: (itemId: string) => PlanStepView[] | undefined
  railRows: RailRow[]
  setFirstTask: Dispatch<SetStateAction<{ panelId: string; sent: boolean; itemId?: string | undefined; } | null>>
  setPanels: Dispatch<SetStateAction<Panel[]>>
  taskHandoffOf: (itemId: string) => ReviewHandoff | undefined
  taskLaneOf: (itemId: string) => { path: string; root: string; panelId: string; branch: string; } | undefined
  taskQueue: TaskQueue
  workItems: PersistedWorkItem[]
}

export function useLiveShapes(deps: UseLiveShapesDeps) {
  const {
    boardVerbsRef, displayPanels, firstTask, hintsSeen, markHint, paletteActionsRef, panels, patchWorkItem, planViewsFor, railRows, setFirstTask, setPanels, taskHandoffOf, taskLaneOf, taskQueue, workItems
  } = deps
  // M393. THE LIVING FLOWCHART. A shape joined by a connector to a live
  // object — a terminal, an agent's chat, a watcher, a work card — shows that
  // object's state: a ring on its outline in the state's tone and ONE word,
  // the same word the rail shows for it (useShownState). The first such
  // connection binds; a diagram drawn over the work becomes a dashboard of
  // it. Bindings are REUSED across renders when nothing about them changed,
  // so a drag re-renders only the shape that moved.
  const liveCacheRef = useRef<Map<string, LiveBinding>>(new Map())
  const shapeLive = useMemo(() => {
    const rows = new Map(railRows.map((r) => [r.id, r]))
    const byId = new Map(panels.map((p) => [p.rect.id, p]))
    const out = new Map<string, LiveBinding>()
    const bind = (shapeId: string, panelId: string): void => {
      if (out.has(shapeId)) return
      const row = rows.get(panelId)
      if (row === undefined) return
      const prev = liveCacheRef.current.get(shapeId)
      out.set(shapeId, prev !== undefined && prev.kind === 'panel' && prev.panelId === panelId && prev.input === row.state && prev.name === row.label ? prev : { kind: 'panel', panelId, input: row.state, name: row.label })
    }
    // M394. A shape bound to a plan step shows the STEP's state first: the
    // chart the person drew became that plan, and the step is what it means.
    const views = new Map<string, ReturnType<typeof planView> | undefined>()
    for (const p of panels) {
      if (!isShapePanel(p) || p.shape.step === undefined) continue
      const { item, step } = p.shape.step
      if (!views.has(item)) views.set(item, planViewsFor(item))
      const v = views.get(item)?.find((x) => x.id === step)
      if (v === undefined) continue
      const prev = liveCacheRef.current.get(p.rect.id)
      out.set(p.rect.id, prev !== undefined && prev.kind === 'step' && prev.word === v.word && prev.tone === v.tone ? prev : { kind: 'step', word: v.word, tone: v.tone, name: 'this step' })
    }
    for (const p of panels) {
      for (const c of p.connectors ?? []) {
        const t = byId.get(c.to)
        if (t === undefined) continue
        if (isShapePanel(p) && !isShapePanel(t)) bind(p.rect.id, t.rect.id)
        else if (!isShapePanel(p) && isShapePanel(t)) bind(t.rect.id, p.rect.id)
      }
    }
    liveCacheRef.current = out
    return out
  }, [panels, railRows, workItems, taskQueue])

  /**
   * M403 (B6). THE FIRST START'S GUIDE, as a quiet strip inside its own
   * conversation. It used to float outside `.world` under (or over) the panel
   * and covered the composer's Send/Answer — the buttons its sentence points
   * at. Inside the panel it is ABSOLUTELY positioned over the top of the
   * transcript (never a box that collapses the body, the M236 frame rule), so
   * it is permanent — with its panel, until Got it — and needs no anchor,
   * flip or selection rule. The facts are read off the task as before (M310).
   */
  // M403 (B8). A folderless chat's first message names it — a plain title
  // write, never a history step (nobody asked to rename it, so there is no
  // act to undo), and never over a title already there.
  const nameChat = useCallback((id: string, title: string): void => {
    setPanels((current) => current.map((p) => (p.rect.id === id && p.title === undefined ? { ...p, title } : p)))
  }, [])
  // M962. A rule the person wrote accepted it: the same record their own Accept leaves on the card.
  const onRuleAccepted = useCallback((id: string, merged: { into: string; sha: string; at: number }): void => patchWorkItem(id, { state: 'done', merged }), [patchWorkItem])
  const firstTaskStrip = (panelId: string): JSX.Element | undefined => {
    if (firstTask === null || firstTask.panelId !== panelId || hintsSeen.has('first-task')) return undefined
    const itemId = firstTask.itemId
    const item = itemId === undefined ? undefined : workItems.find((w) => w.id === itemId)
    const facts = (() => {
      if (item === undefined || itemId === undefined) return {}
      const handoff = taskHandoffOf(itemId)
      const lane = taskLaneOf(itemId)
      const laneWatchers = lane === undefined ? [] : displayPanels.filter(isWatcherPanel).filter((p) => p.watch.cwd === lane.path || p.watch.cwd.startsWith(`${lane.path}/`))
      return {
        facts: {
          ...(handoff === undefined ? {} : { standing: handoff.standing }),
          hasChanges: handoff?.changes !== undefined && handoff.changes.files > 0,
          checksPassed: laneWatchers.some((p) => getWatch(p.rect.id).status === 'passed'),
          github: item.source === 'github',
          pr: item.pr !== undefined,
          merged: item.merged !== undefined
        },
        onReview: () => { const r = boardVerbsRef.current.review?.(itemId); if (r !== undefined && r.kind === 'refused') paletteActionsRef.current?.say(r.reason) }
      }
    })()
    return <FirstTaskHint strip panelId={panelId} sent={firstTask.sent} onDismiss={() => { markHint('first-task'); setFirstTask(null) }} {...facts} />
  }

  return { shapeLive, nameChat, onRuleAccepted, firstTaskStrip }
}
