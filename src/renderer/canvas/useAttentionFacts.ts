import { useMemo, useEffect, type RefObject, type Dispatch, type SetStateAction } from 'react'
import { useAttentionIds } from '@renderer/session/agent-state-store'
import { type Tone, TONE_NEEDS_YOU, TONE_WORKING } from '@renderer/panels/panel-state'
import { setEdgeContext } from './useEdgeActivity'
import { enabledEdges } from './run-model'
import { useApprovals, useShellChatsVersion, getChat } from '@renderer/chat/chat-store'
import { type RunLiveFact, projectSession } from '@shared/run-outcome'
import { isChatPanel, type Panel } from '@renderer/panels/panels'
import { useTaskHandoffs } from './useTaskHandoffs'
import { useCollisionRadar } from './useCollisionRadar'
import { pickResumeSubject, buildResumeSummary, type ResumeSummary } from '@shared/resume-summary'
import { APP_OPENED_AT } from './canvas-constants'
import { templateRefusal } from '@renderer/palette/template-model'
import { claudeAvailable, type ApprovalRow } from '@renderer/palette/commands'
import { allTemplates, type PersistedTemplate } from '@shared/templates'
import { railLabel } from '@renderer/shell/rail-rows'
import type { PresetRow } from '@renderer/palette/commands/row-types'
import type { RetainedOutcome } from '@shared/retained-outcomes'
import type { PersistedRun } from '@shared/runs'
import type { PersistedWorkItem } from '@shared/work-items'
import type { WorkspaceRow } from '@shared/ipc-contract'

/**
 * What waits on a person, what is running, and the facts the palette and the
 * orchestration page read off both.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseAttentionFactsDeps {
  panels: Panel[]
  panelsRef: RefObject<Panel[]>
  presetRows: PresetRow[]
  resumeDismissed: boolean
  retainedOutcomes: RetainedOutcome[]
  runs: PersistedRun[]
  setResumeDismissed: Dispatch<SetStateAction<boolean>>
  setResumeSummary: Dispatch<SetStateAction<ResumeSummary | null>>
  templateRows: PersistedTemplate[]
  workItems: PersistedWorkItem[]
  workspaceRows: WorkspaceRow[]
}

export function useAttentionFacts(deps: UseAttentionFactsDeps) {
  const {
    panels, panelsRef, presetRows, resumeDismissed, retainedOutcomes, runs, setResumeDismissed, setResumeSummary, templateRows, workItems, workspaceRows
  } = deps
  // Named for what it holds, not for the store function it came from:
  // Task 5 imports the store's `attentionIds` read into this same scope.
  const waitingIds = useAttentionIds()
  // M229. What the CANVAS is doing, as one word for the ground's light. Two
  // facts this component already holds, and no new subscription: the
  // wants-you queue it renders the bell from, and the runs array it persists.
  //
  // needs-you outranks working, the order STATE_PRIORITY already gives them —
  // a canvas where someone is being ASKED something outranks one merely busy.
  // undefined is the third state and it is the common one: an idle canvas
  // stamps no attribute and resolves to --aura-1, byte-identical to before
  // M229. (Three states, not two: "nothing running" and "running quietly" are
  // different facts, and only the first leaves the ground alone.)
  //
  // The two words come from panel-state.ts, never spelled here: the ground is
  // answering the SAME fact a panel's edge answers, so it says it with the
  // same vocabulary. `verify:rail state.2` caught the first cut writing
  // 'working' straight into this file, which is precisely the drift that
  // check exists to stop.
  const canvasActivity: Tone | undefined = waitingIds.length > 0
    ? TONE_NEEDS_YOU
    : runs.some((r) => r.endedAt === undefined) ? TONE_WORKING : undefined
  // M231. The three facts the edge store cannot observe for itself, pushed in
  // from the component that already holds all three. The store grows no
  // subscriptions of its own, and this rides no counter: it re-runs when the
  // panels, the runs or the wants-you queue actually change, which is exactly
  // when an edge's answer can change. registry.version() is deliberately not
  // in the dependency list — that counter carries tier/status/focus/exit and
  // nothing higher-frequency, and edge activity is the high-frequency thing
  // that rule exists to keep off it.
  const openRunPanels = useMemo(() => {
    const live = new Set<string>()
    for (const r of runs) if (r.endedAt === undefined) for (const id of r.panelIds) live.add(id)
    return live
  }, [runs])
  useEffect(() => {
    setEdgeContext({ edges: enabledEdges(panels), armed: openRunPanels, blocked: new Set(waitingIds) })
  }, [panels, openRunPanels, waitingIds])
  // M76. The pending requests with the panel's label, for the palette's
  // Allow/Deny rows. The label is the same one the rail row shows.
  const pendingApprovals = useApprovals()
  const chatsVersion = useShellChatsVersion()
  const liveRunFacts = useMemo<Readonly<Record<string, RunLiveFact>>>(() => {
    const out: Record<string, RunLiveFact> = {}
    for (const panel of panels) {
      const id = panel.rect.id
      const approvals = pendingApprovals.filter((a) => a.id === id).map(({ requestId, toolName, argument }) => ({ requestId, toolName, argument }))
      if (isChatPanel(panel)) {
        const snapshot = getChat(id).snapshot
        out[id] = {
          ...(snapshot === null ? {} : { status: snapshot.status, turns: snapshot.turns, exitCode: snapshot.exitCode, exitSignal: snapshot.exitSignal, queued: snapshot.queued, queuedReason: snapshot.queuedReason }),
          // M367. The hold rides the fact, so every surface projecting it says a cap, not a keyboard.
          ...(snapshot?.meter?.held === undefined ? {} : { hold: snapshot.meter.held }),
          attention: waitingIds.includes(id), approvals
        }
      } else if (waitingIds.includes(id)) out[id] = { attention: true }
    }
    return out
  }, [panels, pendingApprovals, waitingIds, chatsVersion])

  // M202 (D07). Local review readiness per card. It reads git ONCE PER
  // REPOSITORY on a chat turn ending — never per card and never on a timer —
  // and answers `undefined` until the first read lands, so a card says
  // nothing about review rather than guessing.
  const { handoffOf: taskHandoffOf, laneOf: taskLaneOf, pathsOf: taskPathsOf, refresh: refreshTaskHandoffs, handoffsVersion } = useTaskHandoffs({ workItems, liveFacts: liveRunFacts })
  // M479. Sibling lanes that touch the same files, flagged on both tasks' cards.
  const radar = useCollisionRadar(workItems, taskLaneOf, handoffsVersion)
  const activeWorkspaceId = workspaceRows.find((w) => w.active)?.id
  useEffect(() => { setResumeDismissed(false) }, [activeWorkspaceId])
  useEffect(() => {
    if (resumeDismissed || workItems.length === 0) { setResumeSummary(null); return }
    const subject = pickResumeSubject(workItems, retainedOutcomes)
    if (subject === null) { setResumeSummary(null); return }
    const item = workItems.find((i) => i.id === subject.itemId)
    if (item === undefined) { setResumeSummary(null); return }
    // M315. Resume is for RETURNING. A task created since this window opened
    // is the one the person is looking at: a "Resume work" card for it, seconds
    // after pressing Start, read as if they had been away and lost their place.
    if (item.createdAt >= APP_OPENED_AT) { setResumeSummary(null); return }
    const retained = retainedOutcomes.find((o) => o.itemId === item.id)
    const laneId = item.panelId
    const execution = laneId === undefined || liveRunFacts[laneId] === undefined ? undefined : projectSession(laneId, liveRunFacts[laneId])
    const handoff = taskHandoffOf(item.id)
    setResumeSummary(buildResumeSummary({
      item: {
        id: item.id,
        title: item.title,
        state: item.state,
        ...(item.description !== undefined ? { description: item.description } : {}),
        ...(item.note !== undefined ? { note: item.note } : {})
      },
      ...(retained !== undefined ? { retained: { execution: retained.execution, state: retained.state, ...(retained.refs === undefined ? {} : { refs: retained.refs }) } } : {}),
      ...(execution !== undefined ? { execution: { word: execution.word, detail: execution.detail, ...(execution.blocker !== undefined ? { blocker: execution.blocker } : {}) } } : {}),
      ...(handoff !== undefined ? { handoff: { actionLabel: handoff.actionLabel, detail: handoff.detail, word: handoff.word, action: handoff.action, ...(handoff.blocker !== undefined ? { blocker: handoff.blocker } : {}) } } : {})
    }))
  }, [workItems, retainedOutcomes, resumeDismissed, liveRunFacts, taskHandoffOf, handoffsVersion, activeWorkspaceId])
  const paletteTemplates = useMemo(() => templateRows.map((t) => {
    const refusal = templateRefusal(t, presetRows, claudeAvailable(presetRows))
    return { id: t.id, name: t.name, nodes: t.nodes.length, edges: t.edges.length, ...(refusal === undefined ? {} : { refusal }) }
  }), [templateRows, presetRows])
  const orchTemplates = useMemo(() => allTemplates(templateRows).map((t) => ({
    id: t.id,
    name: t.name,
    poolKeys: t.nodes.filter((n) => n.kind === 'pool').map((n) => n.key)
  })), [templateRows])
  const paletteApprovals = useMemo<ApprovalRow[]>(() => pendingApprovals.map((a) => {
    const panel = panelsRef.current.find((p) => p.rect.id === a.id)
    return { ...a, label: panel === undefined ? a.id : railLabel(panel, undefined) }
  }), [pendingApprovals])

  return { waitingIds, canvasActivity, pendingApprovals, liveRunFacts, taskHandoffOf, taskLaneOf, taskPathsOf, refreshTaskHandoffs, handoffsVersion, radar, activeWorkspaceId, paletteTemplates, orchTemplates, paletteApprovals }
}
