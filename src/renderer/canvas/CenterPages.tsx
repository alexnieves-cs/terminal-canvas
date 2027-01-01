import type { JSX } from 'react'
import type { Panel } from '@renderer/panels/panels'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import type { PaletteActions, PresetRow } from '@renderer/palette/commands'
import { backendAvailable } from '@renderer/palette/commands'
import type { Registry } from '@renderer/session/session-registry'
import { SessionsHost } from '@renderer/sessions/SessionsHost'
import { ReviewHost } from '@renderer/review/ReviewHost'
import { CommandHost } from '@renderer/command/CommandHost'
import { DecisionsHost } from '@renderer/decisions/DecisionsHost'
import { dismissLost } from '@renderer/shell/useTaskQueue'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { insertIntoComposer, type useApprovals } from '@renderer/chat/chat-store'
import { OrchestrationView, type OrchestrationViewProps } from '../orchestration/OrchestrationView'
import { arrangementTemplate } from '../orchestration/orch-arrangement'
import { FocusTask } from '../focus/FocusTask'
import type { FocusSide } from '../focus/focus-model'
import { TeamView } from '../team/TeamView'
import { useLessonHarvest } from '../learn/useLessonHarvest'
import { useTeamAutopilot } from '../focus/useTeamAutopilot'
import { panelPath } from '@renderer/palette/panel-name'
import type { useAccounts } from '../account/useAccounts'
import type { CenterView, ShellChrome } from '../shell/useShellChrome'
import type { useTaskQueue } from '@renderer/shell/useTaskQueue'
import { railLabel } from '../shell/rail-rows'
import type { TaskMembership } from './task-members'
import { WORK_ITEM_STATES, type PersistedWorkItem } from '@shared/work-items'
import { BACKENDS, BACKEND_IDS } from '@shared/agent-backends'
import { sendRefusalSentence, type AgentBackend } from '@shared/agent-session'
import { planSummary, type planView } from '@shared/task-plan'
import { portableCwd } from '@shared/recipe-portability'
import type { PersistedTeammate } from '@shared/teammates'
import { startStep } from '@shared/agent-engine'
import type { SessionBackendInfo, SpawnResult } from '@shared/ipc-contract'
import { useLab, useLabsKnown } from '../labs/useLabs'
import { NobodyAnswers, OneZoomHost, RoomsBehind } from './OneZoomHost'

/**
 * M498 (E4, the Canvas.tsx split). The pages that cover the canvas's grid
 * cell — Orchestrate, Team, a task's focus view, Sessions and Review — moved
 * out of Canvas's JSX VERBATIM. Canvas still owns every verb and every piece
 * of state these pages read; this component only lays them out, so each prop
 * below is a value Canvas already had in scope under the same name.
 *
 * The world's lens and stage stay in Canvas: they are not pages, they sit
 * over the canvas page itself (verify:world reads them there).
 */
export interface CenterPagesProps {
  centerView: CenterView
  chooseNavigator: ShellChrome['chooseNavigator']
  setCenterView: (view: CenterView) => void
  leaveForCanvas: () => void
  panels: Panel[]
  panelsRef: { readonly current: Panel[] }
  displayPanelsRef: { readonly current: Panel[] }
  workItems: PersistedWorkItem[]
  workItemsRef: { readonly current: PersistedWorkItem[] }
  taskMemberships: (shown: readonly Panel[], items: readonly PersistedWorkItem[]) => TaskMembership[]
  orchTemplates: OrchestrationViewProps['templates']
  goToPanelOrRequest: (panelId: string) => void
  goToWorkItem: (itemId: string) => void
  frameTaskOf: (panelId: string) => void
  openFileAtCentre: (path: string) => void
  openReview: (subjectId: string) => void
  markDone: NonNullable<OrchestrationViewProps['onMarkDone']>
  paletteActions: PaletteActions
  paletteActionsRef: { readonly current: PaletteActions | null }
  orchestrate: OrchestrationViewProps['orchestrate']
  setOrchestrate: NonNullable<OrchestrationViewProps['onOrchestrate']>
  patchWorkItem: NonNullable<OrchestrationViewProps['onPatchWorkItem']>
  taskHandoffOf: NonNullable<OrchestrationViewProps['taskHandoffOf']>
  refreshTaskHandoffs: NonNullable<OrchestrationViewProps['onRefreshTaskHandoffs']>
  automationResult: OrchestrationViewProps['automationResults']
  presetRows: PresetRow[]
  beginNewChat: (opts?: { cwd?: string; title?: string; message?: string; backend?: AgentBackend; teammateId?: string }) => Promise<SpawnResult>
  workspaceRows: readonly { id: string; name: string; active: boolean }[]
  selectedId: string | null
  setOrchSelectedId: NonNullable<OrchestrationViewProps['onSelectionChange']>
  taskQueue: ReturnType<typeof useTaskQueue>
  openFocusTask: (itemId: string, side?: FocusSide) => void
  closeFocusTask: () => void
  planViewsFor: (itemId: string) => ReturnType<typeof planView> | undefined
  accounts: ReturnType<typeof useAccounts>
  focusTask: { itemId: string; from: 'canvas' | 'decisions' | 'orchestration'; side?: FocusSide; at: number } | null
  setFocusTask: (next: null) => void
  taskContextFor: (itemId: string | undefined) => ReviewTaskContext | undefined
  teammates: PersistedTeammate[] | null
  /** M1003. Read the teammates again after saving one, and wait for it: `teammates` holds the new one a render later. */
  reloadTeammates: () => Promise<void>
  moveSessionsToTask: (ids: readonly string[], taskId: string) => void
  pendingApprovals: ReturnType<typeof useApprovals>
  backendInfo: SessionBackendInfo | null
  registry: Registry
  /** M704. The canvas's own panel focus (keyboard focus and acknowledge), for Command's Open. */
  focusPanel: (panelId: string) => void
  /** M33. Every workspace at once, to look at: nothing can be opened in it. */
  merged: boolean
}

const MERGED = 'The app shows every workspace at once, which is only to look at. Close that view on the Mac first.'
const MERGED_LEFT = 'Your rooms give out no new work while every workspace is shown at once. To see them: View, then Your Rooms.'

export function CenterPages({
  centerView, chooseNavigator, setCenterView, leaveForCanvas,
  panels, panelsRef, displayPanelsRef, workItems, workItemsRef, taskMemberships, orchTemplates,
  goToPanelOrRequest, goToWorkItem, frameTaskOf, openFileAtCentre, openReview, markDone,
  paletteActions, paletteActionsRef, orchestrate, setOrchestrate, patchWorkItem,
  taskHandoffOf, refreshTaskHandoffs, automationResult, presetRows, beginNewChat, workspaceRows,
  selectedId, setOrchSelectedId, taskQueue, openFocusTask, closeFocusTask, planViewsFor,
  accounts, focusTask, setFocusTask, taskContextFor, teammates, reloadTeammates, moveSessionsToTask,
  pendingApprovals, backendInfo, registry, focusPanel, merged
}: CenterPagesProps): JSX.Element {
  // M570 (lane O). Mounted with the pages, which are always mounted, so a sent
  // comment is offered as a lesson whether or not the Lessons page is open.
  useLessonHarvest(workItems, (id) => { const p = panelsRef.current.find((x) => x.rect.id === id); return p === undefined ? undefined : panelPath(p) })
  // M1250. The agent's own choice or the task's, and what a lane needs only where the step IS in the task's lane.
  const stepStart = (item: PersistedWorkItem, cwd: string | undefined): ReturnType<typeof startStep> =>
    startStep(teammates?.find((t) => t.id === item.teammateId), item, taskContextFor(item.id)?.lanePath, cwd)
  // M904. A team the person set running keeps moving whichever page is open; the same always-mounted placement.
  useTeamAutopilot({
    workItems, panels,
    itemOf: (id) => workItemsRef.current.find((w) => w.id === id),
    runsOf: (id) => taskQueue.runs[id] ?? [],
    contextOf: (id) => taskContextFor(id),
    patchPlan: (id, plan) => patchWorkItem(id, { plan }),
    startOf: stepStart,
    spawnChat: (opts) => beginNewChat(opts)
  })
  const oneZoom = useLab('oneZoom')
  const settingsRead = useLabsKnown()
  const activeWorkspace = workspaceRows.find((w) => w.active)
  const engine = activeWorkspace === undefined ? undefined : {
    workspaceId: activeWorkspace.id, workspaceName: activeWorkspace.name,
    panels, panelsRef, workItems, workItemsRef, taskMemberships, taskQueue, taskContextFor, patchWorkItem,
    beginNewChat, paletteActions, teammates, reloadTeammates, presetRows, pendingApprovals, registry
  }
  return (
    <>
      {/* M1001. The One zoom window covers the shell; everything that runs the agents stays mounted under it. */}
      {oneZoom && engine !== undefined && <OneZoomHost engine={engine} />}
      {/* M1408. With the canvas in front the rooms go on. Not in the merged view, where no agent can be opened. */}
      {!oneZoom && settingsRead && engine !== undefined && (merged ? <NobodyAnswers why={MERGED} left={MERGED_LEFT} /> : <RoomsBehind engine={engine} />)}
      {centerView === 'orchestration' && (
        <div className="shell__orch shell__orch--on" data-center-view="orchestration" role="presentation">
          <OrchestrationView
            panels={panels}
            workItems={workItems}
            templates={orchTemplates}
            taskMemberIds={(() => {
              const focused = workItems.find((w) => w.state === WORK_ITEM_STATES[1]) ?? workItems.find((w) => w.state === WORK_ITEM_STATES[2])
              if (focused === undefined) return []
              return taskMemberships(panels, [focused])[0]?.members.map((m) => m.panelId) ?? []
            })()}
            taskMembersOf={(itemId) => {
              const item = workItems.find((w) => w.id === itemId)
              return item === undefined ? [] : taskMemberships(panels, [item])[0]?.members.map((m) => m.panelId) ?? []
            }}
            onJumpPanel={(id) => {
              leaveForCanvas()
              goToPanelOrRequest(id)
            }}
            onJumpWorkItem={(id) => {
              leaveForCanvas()
              goToWorkItem(id)
            }}
            onInterrupt={(id) => { void window.canvas.agentSession.interrupt(id) }}
            onMarkDone={markDone}
            onFocusRelated={(id) => {
              leaveForCanvas()
              frameTaskOf(id)
            }}
            onOpenFiles={() => {
              leaveForCanvas()
              chooseNavigator('files')
            }}
            /*
             * M300. An artifact opens through the canvas's OWN file verb —
             * the same `openFilePanel` the palette row, the drop and the M13
             * link all reach — so Orchestrate owns no second file reader and
             * inherits the watch ownership that one already has. It changes
             * page, which is why the row labels itself "Open on canvas".
             */
            onOpenPath={(path) => {
              leaveForCanvas()
              openFileAtCentre(path)
            }}
            onShowCanvas={() => setCenterView('canvas')}
            // M284. The Dock's, the palette's and the inspector's executor — one permission path.
            onAnswer={paletteActions.answerApproval}
            onReviewOnCanvas={(id) => {
              leaveForCanvas()
              openReview(id)
            }}
            // M287. The workspace's Orchestrate record, the board's one patch
            // door, and the canvas's own readiness judgement — one author each.
            orchestrate={orchestrate}
            onOrchestrate={setOrchestrate}
            onPatchWorkItem={patchWorkItem}
            taskHandoffOf={taskHandoffOf}
            onRefreshTaskHandoffs={refreshTaskHandoffs}
            // M289. What each handoff edge RECORDED, for the read-only lens.
            automationResults={automationResult}
            // M290. Retry's exit: the chat on the canvas with the prompt in its
            // composer, unsent — the composer's own send is the only send.
            onRetryOnCanvas={(id, text) => {
              leaveForCanvas()
              paletteActions.goToPanel(id)
              insertIntoComposer(id, text)
            }}
            // M319. The cross-backend hand-off's exit: a NEW chat on the chosen
            // backend, in the source chat's folder and as its teammate, with the
            // reviewed text inserted — never sent — in its composer.
            backendsAvailable={Object.fromEntries(BACKEND_IDS.map((b) => [b, backendAvailable(presetRows, b)]))}
            onContinueOnBackend={(id, backend, text) => {
              const source = panelsRef.current.find((p) => p.rect.id === id)
              if (source === undefined || !isChatPanel(source)) return
              leaveForCanvas()
              void beginNewChat({
                cwd: source.chat.cwd, backend, message: text,
                title: `${source.title ?? id} · on ${BACKENDS[backend].label}`,
                ...(source.chat.teammateId === undefined ? {} : { teammateId: source.chat.teammateId })
              })
            }}
            // M299. The title row's scope, and the follow-up composer's one send door:
            // the same agentSession.send a chat's composer uses, its answer read by the
            // one sentence-maker, so a refusal reads the same on both pages.
            workspaceName={workspaceRows.find((w) => w.active)?.name}
            // Navigation hierarchy: the canvas's selection goes in, Orchestrate's comes out.
            initialSelectedId={selectedId}
            onSelectionChange={setOrchSelectedId}
            // M325. The task list: the queue's groups, and a task opens in its workspace.
            taskQueue={taskQueue}
            onOpenTask={openFocusTask}
            // M327. A task's plan progress on its row, read the way its plan side reads it.
            planOf={(itemId) => {
              const item = workItems.find((w) => w.id === itemId)
              const views = planViewsFor(itemId)
              return item?.plan === undefined || views === undefined ? undefined : planSummary(item.plan, views)
            }}
            onStartWork={(id) => { leaveForCanvas(); paletteActions.beginStartWork({ itemId: id }) }}
            onSend={async (id, text) => sendRefusalSentence(await window.canvas.agentSession.send(id, text, []))}
            /*
             * M302. SAVE AN ARRANGEMENT. The shape is built here, where the
             * panels and their links live, and saved through the EXISTING
             * template door — so a saved arrangement is an ordinary template
             * everywhere else in the app, with no second store and no schema
             * of its own. Refusals are sentences, never silence.
             */
            onSaveArrangement={async (islandId) => {
              const item = workItems.find((w) => w.id === islandId)
              const shown = displayPanelsRef.current
              const memberIds = item === undefined
                ? shown.filter((p) => isChatPanel(p)).map((p) => p.rect.id)
                : taskMemberships(shown, [item])[0]?.members.map((m) => m.panelId) ?? []
              const members = memberIds.flatMap((id) => {
                const p = shown.find((x) => x.rect.id === id)
                if (p === undefined || !isChatPanel(p)) return []
                return [{ panelId: id, title: railLabel(p, undefined), cwd: p.chat.cwd, rect: p.rect }]
              })
              if (members.length === 0) return 'this island has no conversation to save. An arrangement is its agents and the handoffs between them'
              // Offsets from the FIRST member, so the saved shape is the shape
              // on screen and not a set of absolute coordinates that would put
              // the next instantiation wherever this one happened to sit.
              const origin = members[0]!.rect
              const laneChat = item?.panelId === undefined ? undefined : shown.find((x) => x.rect.id === item.panelId)
              const arrangementRoots = [laneChat !== undefined && isChatPanel(laneChat) ? laneChat.chat.cwd : undefined, item?.recipeUsed?.repository]
                .filter((x): x is string => x !== undefined && x !== '')
              const edges = members.flatMap((m) => {
                const p = shown.find((x) => x.rect.id === m.panelId)
                return (p?.links ?? []).flatMap((l) => (l.automation?.kind === 'handoff' && l.automation.enabled
                  ? [{ from: m.panelId, to: l.to, trigger: l.automation.trigger }]
                  : []))
              })
              const template = arrangementTemplate(item?.title ?? 'Arrangement', {
                goal: item?.title ?? 'Arrangement',
                ...(item?.brief === undefined ? {} : { brief: item.brief }),
                ...(item?.criteria === undefined ? {} : { criteria: item.criteria }),
                // M321. A member working in the task's lane or repository is saved
                // as `{{repository}}` — a template HOLE the spawn sheet asks for —
                // so the arrangement starts in whichever repository it is taken to,
                // not in this machine's lane (which may not even exist then).
                members: members.map((m) => ({ panelId: m.panelId, title: m.title, cwd: portableCwd(m.cwd, arrangementRoots), dx: m.rect.x - origin.x, dy: m.rect.y - origin.y })),
                edges
              })
              const saved = await window.canvas.template.save(template)
              if (saved.kind === 'stale') return 'another editor saved this template first; open it and try again'
              paletteActionsRef.current?.say(`Saved “${template.name}” as an arrangement. Starting it opens its conversations and sends nothing`)
              return null
            }}
          />
        </div>
      )}
      {/* The Team view: the same overlay cell, over the same mounted canvas.
          It reads nothing from the canvas — its tiles are people. */}
      {centerView === 'team' && (
        <div className="shell__orch shell__orch--on" data-center-view="team" role="presentation">
          <TeamView accounts={accounts} />
        </div>
      )}
      {/* M324. A task's focus view: the same overlay cell as Orchestrate, over
          the same mounted canvas. A task that no longer exists (deleted,
          another workspace) falls back to the canvas by the effect below. */}
      {centerView === 'focus' && focusTask !== null && (() => {
        const item = workItems.find((w) => w.id === focusTask.itemId)
        if (item === undefined) return null
        const members = taskMemberships(panels, [item])[0]?.members.map((m) => m.panelId) ?? []
        const group = taskQueue.groups.find((g) => g.itemId === item.id)
        const handoff = taskHandoffOf(item.id)
        const ctx = taskContextFor(item.id)
        return (
          <div className="shell__orch shell__orch--on" data-center-view="focus" role="presentation">
            <FocusTask
              // One instance per task: a switch is a new page, so nothing held
              // mid-gesture (an armed Accept, a picked diff line) crosses tasks.
              key={item.id}
              item={item}
              panels={panels}
              workItems={workItems}
              memberIds={members}
              {...(group === undefined ? {} : { group })}
              {...(taskQueue.history[item.id] === undefined ? {} : { history: taskQueue.history[item.id] })}
              {...(handoff === undefined ? {} : { handoff })}
              {...(ctx === undefined ? {} : { taskContext: ctx })}
              backendAvailable={(b) => backendAvailable(presetRows, b)}
              teammateName={(id) => (id === undefined ? undefined : (teammates ?? []).find((t) => t.id === id)?.name ?? id)}
              taskHandoffOf={taskHandoffOf}
              onRefreshTaskHandoffs={refreshTaskHandoffs}
              onPatchWorkItem={patchWorkItem}
              onBack={closeFocusTask}
              onShowOnCanvas={(id) => {
                setFocusTask(null)
                leaveForCanvas()
                const it = workItemsRef.current.find((w) => w.id === id)
                if (it?.panelId !== undefined && panelsRef.current.some((p) => p.rect.id === it.panelId)) frameTaskOf(it.panelId)
                else goToWorkItem(id)
              }}
              onJump={(id) => { setFocusTask(null); leaveForCanvas(); paletteActions.goToPanel(id) }}
              onOpenPath={(path) => { setFocusTask(null); leaveForCanvas(); openFileAtCentre(path) }}
              onStartWork={(id) => { setFocusTask(null); leaveForCanvas(); paletteActions.beginStartWork({ itemId: id }) }}
              {...(focusTask.side === undefined ? {} : { initialSide: focusTask.side })}
              openedAt={focusTask.at}
              // M326. Another task, in the same page; Back still returns where the first was opened from.
              // A task that needs the person opens on its request's evidence —
              // a failed check at its output, changes at the diff; a permission
              // or question is already in the conversation the page claims.
              onSwitchTask={(id) => {
                const ev = taskQueue.groups.find((g) => g.itemId === id)?.next.evidence.kind
                openFocusTask(id, ev === 'output' ? 'checks' : ev === 'review' ? 'changes' : undefined)
              }}
              needsYou={new Set(taskQueue.groups.filter((g) => g.itemId !== null && g.severity !== 'review').map((g) => g.itemId as string))}
              // M327. The plan's check step reads the task's witnessed runs; a
              // step's new agent is an ordinary chat in the step's directory, on
              // the agent's own backend or the task's (M1250), its brief INSERTED (M80's rule) by the page.
              checkRuns={taskQueue.runs[item.id] ?? []}
              onSpawnAgent={async (opts) => {
                // No message here: the focus view claims the new conversation
                // first, then hands it the brief — the canvas's panel must not take it.
                const r = await beginNewChat({
                  title: opts.title,
                  ...(opts.cwd === undefined ? {} : { cwd: opts.cwd }),
                  ...stepStart(item, opts.cwd),
                  ...(item.teammateId === undefined ? {} : { teammateId: item.teammateId })
                })
                return r.kind === 'spawned' && r.id !== undefined ? { id: r.id } : { reason: r.kind === 'refused' ? r.reason : 'no conversation was opened' }
              }}
              onInterrupt={(id) => { void window.canvas.agentSession.interrupt(id) }}
            />
          </div>
        )
      })()}
      {/* R-012. Sessions and Review sit in the canvas cell, the same way
          Orchestrate does. `.shell__page` is absolutely positioned against
          `.shell`, so the hosts are direct children of it. TopBar used to
          portal them; that stand-in is gone. */}
      {/* M911. Decisions, the app's home. Every door below is one another page
          already uses: an answer is answerApproval's, a reply is the chat's own
          send, a change lands through the task context's Accept. */}
      {centerView === 'decisions' && (
        <div className="shell__page" data-center-view="decisions">
          <DecisionsHost
            panels={panels}
            workItems={workItems}
            groups={taskQueue.groups}
            handoffOf={taskHandoffOf}
            contextFor={taskContextFor}
            membersOf={(item) => taskMemberships(panels, [item])[0]?.members.map((m) => m.panelId) ?? []}
            onAnswer={paletteActions.answerApproval}
            onReply={async (id, text) => sendRefusalSentence(await window.canvas.agentSession.send(id, text, []))}
            canReply={(id) => panels.some((q) => q.rect.id === id && isChatPanel(q))}
            onDismiss={dismissLost}
            onOpenPanel={(id) => {
              leaveForCanvas()
              goToPanelOrRequest(id)
              requestAnimationFrame(() => focusPanel(id))
            }}
            onOpenTask={(itemId) => openFocusTask(itemId)}
            onStartWork={(itemId) => { leaveForCanvas(); paletteActions.beginStartWork({ itemId }) }}
            onNewTask={() => paletteActions.beginStartWork()}
            onNewGoal={() => paletteActions.beginGoalTeam()}
          />
        </div>
      )}
      {/* M704. Command: every agent in four lanes by what it needs from you.
          The same page cell as Sessions. A terminal's ask is answered in the
          terminal, so its Open goes to the panel and focuses it; a chat's
          approval goes through answerApproval with no scope, which is once. */}
      {centerView === 'command' && (
        <div className="shell__page" data-center-view="command">
          <CommandHost
            panels={panels}
            approvals={pendingApprovals}
            groups={taskQueue.groups}
            onAnswer={(panelId, requestId, allow) => paletteActions.answerApproval(panelId, requestId, allow)}
            onOpenPanel={(id) => {
              leaveForCanvas()
              goToPanelOrRequest(id)
              requestAnimationFrame(() => focusPanel(id))
            }}
            onOpenTask={(itemId, side) => openFocusTask(itemId, side)}
            onNewTask={() => paletteActions.beginStartWork()}
          />
        </div>
      )}
      {(centerView === 'sessions' || centerView === 'review' || centerView === 'learn') && (
        <div className="shell__page" data-center-view={centerView}>
          {centerView === 'sessions'
            ? <SessionsHost
                onShowOrchestrate={() => setCenterView('orchestration')}
                confirmEnd={(ask) => window.canvas.dialog.confirm(ask)}
                onEnd={(ids) => { for (const id of ids) paletteActions.closePanel(id) }}
                onPause={(ids) => { for (const id of ids) void window.canvas.agentSession.interrupt(id) }}
                onRestart={(ids) => { for (const id of ids) paletteActions.restartPanel(id) }}
                onMove={moveSessionsToTask}
                onNewSession={() => paletteActions.beginSpawnSheet()}
                onShowOnCanvas={(id) => { setCenterView('canvas'); paletteActions.goToPanel(id) }}
                onSend={(id, text) => {
                  const panel = panelsRef.current.find((candidate) => candidate.rect.id === id)
                  // paste(), never pty.write. A chat has no terminal handle, so the
                  // callback the host now always receives still has to send it.
                  if (panel !== undefined && isTerminalPanel(panel)) {
                    registry.get(id)?.handle.paste(text)
                    return
                  }
                  void window.canvas.agentSession.send(id, text, [])
                }}
                onDetach={(id) => registry.detachSlot(id)}
                onAllow={(panelId) => {
                  const approval = pendingApprovals.find((row) => row.id === panelId)
                  if (approval !== undefined) paletteActions.answerApproval(approval.id, approval.requestId, true)
                }}
                onDeny={(panelId) => {
                  const approval = pendingApprovals.find((row) => row.id === panelId)
                  if (approval !== undefined) paletteActions.answerApproval(approval.id, approval.requestId, false)
                }}
                onDiff={(panelId) => paletteActions.openReview(panelId)}
                live={{
                  dormant: (id) => registry.get(id)?.dormant === true,
                  // lastFocusedAt is the last click, not a start. The Run column stays empty.
                  startedAt: () => null,
                  survives: (id) => {
                    const session = registry.get(id)
                    if (session === undefined || session.status.kind !== 'running') return null
                    return backendInfo?.kind === 'tmux' ? true : null
                  },
                  // The session stores no diff stat. Asking git once per row would invent one.
                  changes: () => null
                }}
              />
            // M605. Review and Lessons are one page with two tabs; 'learn' stays
            // its own center view so the palette's Show Lessons lands on its tab.
            : <ReviewHost
                tab={centerView === 'learn' ? 'lessons' : 'queue'}
                onTab={(tab) => setCenterView(tab === 'lessons' ? 'learn' : 'review')}
                groups={taskQueue.groups}
                panels={panels}
                onOpen={(itemId, side) => openFocusTask(itemId, side)}
                onNewTask={() => paletteActions.beginStartWork()}
              />}
        </div>
      )}
    </>
  )
}
