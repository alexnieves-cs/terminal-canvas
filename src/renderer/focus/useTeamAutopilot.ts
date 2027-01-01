import { useEffect, useRef } from 'react'
import { useShellChatsVersion } from '@renderer/chat/chat-store'
import { isChatPanel, type Panel } from '@renderer/panels/panels'
import { planFactsOf } from './plan-facts'
import { autopilotMoves, noteDone, noteStart, pauseRun, runBriefSuffix } from '@shared/goal-team'
import { planView, stepBrief, withStep, type TaskPlan } from '@shared/task-plan'
import type { PersistedWorkItem } from '@shared/work-items'
import type { AgentBackend } from '@shared/agent-session'
import type { startStep } from '@shared/agent-engine'
import type { AgentOptions } from '@shared/cost'
import type { SpawnResult } from '@shared/ipc-contract'

/**
 * M904. THE TEAM RUN'S HANDS. Mounted once with the center pages (which are
 * always mounted), so a team keeps moving whether or not its task's page is
 * open — the same placement as M570's lesson harvest.
 *
 * Everything it decides is `autopilotMoves`'s (pure, `verify:goal-team`);
 * this hook only does what that answer says, through doors that already
 * exist: a new chat (the canvas's own `beginNewChat`) that is then SENT its
 * step's brief, and the review's own Run checks for a check step. Two rules
 * keep it from doing anything twice or behind the person's back:
 *
 * - **One action per task in flight.** A start is a spawn, then a send, then
 *   a patch; until that patch lands the plan still reads the step as ready,
 *   so a second render would start it again. `busy` holds the task until its
 *   action settles, and the next render takes the next move.
 * - **It only acts on an ARMED run.** A draft, a paused run and a plan with
 *   no run are read and never touched: arming is the person's Run.
 */
export interface TeamAutopilotDeps {
  workItems: readonly PersistedWorkItem[]
  /** The latest record, read when an async start settles (never the render's copy). */
  itemOf: (id: string) => PersistedWorkItem | undefined
  panels: readonly Panel[]
  runsOf: (itemId: string) => readonly { command: string; exitCode: number | null; at: number }[]
  contextOf: (itemId: string) => { lanePath: string; onRunChecks?: (itemId: string, command: string) => Promise<string | null> } | undefined
  patchPlan: (itemId: string, plan: TaskPlan) => void
  /** M1250. What a step's new conversation runs on: the agent's own choice, or the task's. */
  startOf: (item: PersistedWorkItem, cwd: string | undefined) => ReturnType<typeof startStep>
  spawnChat: (opts: { cwd?: string; title: string; backend?: AgentBackend; agentOptions?: AgentOptions; teammateId?: string }) => Promise<SpawnResult>
}

export function useTeamAutopilot(deps: TeamAutopilotDeps): void {
  const { workItems, itemOf, panels, runsOf, contextOf, patchPlan, startOf, spawnChat } = deps
  const version = useShellChatsVersion()
  // itemId → when its action counts as landed IN THE RENDERED RECORD. Settling
  // the promise is not enough: the patch reaches `workItems` a render later,
  // and a chat streaming in between re-runs this effect over the old record.
  const busy = useRef(new Map<string, { landed: (plan: TaskPlan | undefined) => boolean; since: number }>())

  useEffect(() => {
    for (const item of workItems) {
      const plan = item.plan
      if (plan?.run === undefined || plan.run.pause !== undefined || plan.run.doneAt !== undefined) continue
      const held = busy.current.get(item.id)
      if (held !== undefined) {
        if (!held.landed(plan) && Date.now() - held.since < 30_000) continue
        busy.current.delete(item.id)
      }
      const owners = new Set(plan.steps.map((s) => s.owner).filter((o): o is string => o !== undefined))
      const chats = panels.filter(isChatPanel).filter((p) => owners.has(p.rect.id)).map((p) => ({ id: p.rect.id, title: p.title ?? p.rect.id }))
      const facts = planFactsOf({ chats, runs: runsOf(item.id), review: { standing: 'unknown', accepted: item.merged !== undefined } })
      const views = planView(plan, facts)
      const ctx = contextOf(item.id)
      const next = autopilotMoves(plan, views, { canRunChecks: ctx?.onRunChecks !== undefined })
      if (next.done === true) { patchPlan(item.id, noteDone(plan, Date.now())); continue }
      const move = next.moves[0]
      if (move === undefined) {
        if (next.pause !== undefined) {
          const paused = pauseRun(plan, next.pause, Date.now())
          if (paused !== plan) patchPlan(item.id, paused)
        }
        continue
      }
      const step = plan.steps.find((s) => s.id === move.stepId)
      if (step === undefined) continue
      const latestPlan = (): TaskPlan | undefined => itemOf(item.id)?.plan
      // Until it settles, nothing has landed; a failure releases at once (its pause is the landing).
      const hold = { landed: (_p: TaskPlan | undefined): boolean => false, since: Date.now() }
      busy.current.set(item.id, hold)
      const landWhen = (test: (p: TaskPlan | undefined) => boolean): void => { hold.landed = test }

      if (move.kind === 'run') {
        const command = step.command!
        // Mark the attempt first: a run that lands before the patch must still count as THIS attempt's.
        const at = Date.now()
        patchPlan(item.id, withStep(plan, step.id, { startedAt: at, cancelledAt: undefined }))
        landWhen((p) => p?.steps.find((s) => s.id === step.id)?.startedAt === at)
        void ctx!.onRunChecks!(item.id, command).then((why) => {
          if (why !== null) {
            const now = latestPlan()
            if (now !== undefined) patchPlan(item.id, pauseRun(withStep(now, step.id, { startedAt: undefined }), `${step.title} could not run: ${why}`, Date.now()))
            landWhen(() => true)
          }
        }, () => landWhen(() => true))
        continue
      }

      const cwd = step.cwd ?? ctx?.lanePath
      void spawnChat({
        title: step.title,
        ...(cwd === undefined ? {} : { cwd }),
        ...startOf(item, cwd),
        ...(item.teammateId === undefined ? {} : { teammateId: item.teammateId })
      }).then(async (r) => {
        const now = latestPlan()
        if (now === undefined) { landWhen(() => true); return }
        if (r.kind !== 'spawned' || r.id === undefined) {
          landWhen(() => true)
          patchPlan(item.id, pauseRun(now, `${step.title} could not start: ${r.kind === 'refused' ? r.reason : 'no conversation was opened'}.`, Date.now()))
          return
        }
        const started = noteStart(now, step.id, r.id, Date.now())
        patchPlan(item.id, started)
        const owner = r.id
        landWhen((p) => p?.steps.find((s) => s.id === step.id)?.owner === owner)
        // SENT, not inserted: the person's Run is the consent for the whole team (M904).
        const brief = `${stepBrief(started, step.id, { title: item.title, ...(item.brief === undefined ? {} : { brief: item.brief }), ...(cwd === undefined ? {} : { lane: cwd }) })}\n${runBriefSuffix()}`
        const sent = await window.canvas.agentSession.send(r.id, brief).catch((e: unknown) => ({ kind: 'refused', reason: e instanceof Error ? e.message : String(e) }))
        if (sent !== null && typeof sent === 'object' && (sent as { kind?: unknown }).kind === 'refused') {
          const after = latestPlan()
          if (after !== undefined) patchPlan(item.id, pauseRun(after, `${step.title}'s brief could not be sent: ${String((sent as { reason?: unknown }).reason ?? 'refused')}. Its conversation is open; send it there, then resume.`, Date.now()))
        }
      }, () => landWhen(() => true))
    }
  }, [version, workItems, panels, itemOf, runsOf, contextOf, patchPlan, spawnChat])
}
