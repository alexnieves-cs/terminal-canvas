import { useState } from 'react'
import { lanePublishOutcome, lanePublishPlanSentence, type LanePublishResult } from '@shared/lane-publish'
import type { Receipt } from '@shared/receipt'
import { sameReviewIdentity } from '@shared/review-identity'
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
 *
 * M911. `receipt` goes along on both calls, so the proof file lands in the same
 * commit as the change (M930). `readHere` is the Decisions page, where the
 * receipt on screen IS the reading: the gate is then the exact content, asked
 * again at the confirm, and the reading is recorded once the request is open.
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

export function useLanePublish(task: ReviewTaskContext | undefined, body: () => string, opts: { receipt?: Receipt; readHere?: boolean } = {}): PublishUi | null {
  const [plan, setPlan] = useState<Extract<LanePublishResult, { kind: 'ready' }> | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  if (task === undefined || window.canvas.lane?.publish === undefined) return null
  const proof = opts.receipt === undefined ? {} : { receipt: opts.receipt }
  const change = opts.receipt?.change
  return {
    blocked: task.handoff.state === 'accepted' ? 'this task was accepted into your main branch; its lane has nothing left to push'
      : opts.readHere === true ? (change === undefined ? 'git could not say exactly what these changes are' : null)
      : task.handoff.standing !== 'current' ? 'mark the current changes reviewed first, because the pull request carries what you read'
      : null,
    armed: plan === null ? null : lanePublishPlanSentence(plan),
    busy,
    outcome,
    url,
    onArm: () => {
      setBusy(true)
      setOutcome(null)
      void window.canvas.lane.publish({ lane: task.lanePath, title: task.title, body: '', dryRun: true, ...proof })
        .then((r) => { setBusy(false); if (r.kind === 'ready') setPlan(r); else setOutcome(lanePublishOutcome(r)) },
          (e: unknown) => { setBusy(false); setOutcome(`could not read the lane: ${String(e)}`) })
    },
    onConfirm: () => {
      if (plan === null) return
      const armed = plan
      setBusy(true)
      const still = opts.readHere === true && change !== undefined
        ? window.canvas.review.identity({ root: task.lanePath, base: change.base }).then((now) => sameReviewIdentity(now ?? undefined, change))
        : Promise.resolve(true)
      void still.then((same): LanePublishResult | Promise<LanePublishResult> => same
        ? window.canvas.lane.publish({ lane: task.lanePath, title: task.title, body: body(), expectHead: armed.head, expectDirty: armed.dirty, ...proof })
        : { kind: 'moved' })
        .then((r) => {
          setBusy(false)
          setPlan(null)
          setOutcome(lanePublishOutcome(r))
          if (r.kind === 'opened') {
            setUrl(r.url)
            const sig = task.handoff.changes?.signature
            if (opts.readHere === true && sig !== undefined) task.onMarkReviewed(task.itemId, sig, task.paths.length, change)
            const number = Number(/\/(\d+)\/?$/.exec(r.url)?.[1])
            if (Number.isInteger(number) && number > 0) task.onPrOpened?.(task.itemId, { number, url: r.url })
          }
          task.onRefresh()
        }, (e: unknown) => { setBusy(false); setPlan(null); setOutcome(`nothing was pushed: ${String(e)}`) })
    },
    onCancel: () => setPlan(null)
  }
}
