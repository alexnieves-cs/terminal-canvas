import { useState } from 'react'
import { lanePublishOutcome, lanePublishPlanSentence, type LanePublishResult } from '@shared/lane-publish'
import type { ReviewTaskContext } from './ReviewNode'

/**
 * M858 (WF2). OPEN PULL REQUEST — plan, confirm, commit + push + open.
 *
 * Accept's twin (useLaneAccept.ts) and held to its gates: the CURRENT changes
 * must be marked reviewed (what goes out is what the person read), the plan is
 * shown before anything is written, and the confirm names the head and the
 * uncommitted files the plan read, so a lane that moved in between is
 * refused. `body` is read at press time: the caller builds it from the task's
 * evidence and passes it through the outward gate.
 */
export interface PublishUi {
  blocked: string | null
  armed: string | null
  busy: boolean
  outcome: string | null
  /** The request's address once one is open (or was found open). */
  url: string | null
  onArm: () => void
  onConfirm: () => void
  onCancel: () => void
}

export function useLanePublish(task: ReviewTaskContext | undefined, body: () => string): PublishUi | null {
  const [plan, setPlan] = useState<Extract<LanePublishResult, { kind: 'ready' }> | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  if (task === undefined || window.canvas.lane?.publish === undefined) return null
  return {
    blocked: task.handoff.state === 'accepted' ? 'this task was accepted into your main branch; its lane has nothing left to push'
      : task.handoff.standing !== 'current' ? 'mark the current changes reviewed first, because the pull request carries what you read'
      : null,
    armed: plan === null ? null : lanePublishPlanSentence(plan),
    busy,
    outcome,
    url,
    onArm: () => {
      setBusy(true)
      setOutcome(null)
      void window.canvas.lane.publish({ lane: task.lanePath, title: task.title, body: '', dryRun: true })
        .then((r) => { setBusy(false); if (r.kind === 'ready') setPlan(r); else setOutcome(lanePublishOutcome(r)) },
          (e: unknown) => { setBusy(false); setOutcome(`could not read the lane: ${String(e)}`) })
    },
    onConfirm: () => {
      if (plan === null) return
      const armed = plan
      setBusy(true)
      void window.canvas.lane.publish({ lane: task.lanePath, title: task.title, body: body(), expectHead: armed.head, expectDirty: armed.dirty })
        .then((r) => {
          setBusy(false)
          setPlan(null)
          setOutcome(lanePublishOutcome(r))
          if (r.kind === 'opened') setUrl(r.url)
          task.onRefresh()
        }, (e: unknown) => { setBusy(false); setPlan(null); setOutcome(`nothing was pushed: ${String(e)}`) })
    },
    onCancel: () => setPlan(null)
  }
}
