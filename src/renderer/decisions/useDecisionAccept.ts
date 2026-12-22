import { useEffect, useRef, useState } from 'react'
import { laneMergeOutcome, laneMergePlanSentence, type LaneMergeResult } from '@shared/lane-merge'
import type { ReviewFile } from '@shared/review'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import type { Receipt } from '@shared/receipt'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'

/**
 * M911. ACCEPT FROM THE RECEIPT — plan, confirm, land.
 *
 * The receipt IS the reading, so the press that confirms also records it, at
 * the identity that was on screen when the plan was asked for. Three things
 * must hold for what lands to be what was read, and each is re-asked at the
 * confirm rather than trusted from the plan:
 *
 * 1. the content is still that identity (`review:identity`, asked again);
 * 2. work the agent left uncommitted is committed by `review:commit`, whose
 *    own `expect` refuses a tree that moved, and only the listed files;
 * 3. the merge names the commit from the plan, or the one just made
 *    (`expectHead`), so a commit landing in between is `moved`, not merged;
 *    and it lands on the branch and commit the plan named, or nowhere.
 *
 * Any "moved" answer re-reads the lane, so the next receipt is the new change.
 */
const MOVED = 'The change moved while you were reading it, so nothing was accepted. This is the new version.'

export interface DecisionAccept {
  /** The plan sentence while armed. */
  armed: string | null
  busy: boolean
  /** What happened, when it was not an acceptance. */
  outcome: string | null
  arm: () => void
  confirm: () => void
  cancel: () => void
}

type Plan = Extract<LaneMergeResult, { kind: 'ready' }> & { change: ReviewIdentity }

export function useDecisionAccept(input: {
  context: ReviewTaskContext | undefined
  receipt: Receipt
  files: readonly ReviewFile[] | null
  refresh: () => void
  onLanded: (sentence: string) => void
}): DecisionAccept {
  const { context, receipt, files, refresh, onLanded } = input
  const [plan, setPlan] = useState<Plan | null>(null)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<string | null>(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  // A plan is for one exact change. The receipt moving under it disarms it.
  const content = receipt.change?.content
  useEffect(() => { setPlan((p) => (p !== null && p.change.content !== content ? null : p)) }, [content])

  const arm = (): void => {
    const change = receipt.change
    if (context === undefined || change === undefined || busy) return
    setBusy(true)
    setOutcome(null)
    void window.canvas.lane.merge({ lane: context.lanePath, title: context.title, dryRun: true, planUncommitted: true }).then(
      (r) => { if (!mounted.current) return; setBusy(false); if (r.kind === 'ready') setPlan({ ...r, change }); else setOutcome(laneMergeOutcome(r)) },
      (e: unknown) => { if (!mounted.current) return; setBusy(false); setOutcome(`The plan could not be made: ${String(e)}`) }
    )
  }

  const land = async (p: Plan, ctx: ReviewTaskContext): Promise<{ said: string; merged: boolean }> => {
    const now = await window.canvas.review.identity({ root: ctx.lanePath, base: p.change.base })
    if (!sameReviewIdentity(now ?? undefined, p.change)) return { said: MOVED, merged: false }
    let head = p.head
    if (p.uncommitted === true) {
      if (files === null) return { said: 'The list of changed files has not been read yet. Try again in a moment.', merged: false }
      const done = await window.canvas.review.commit({
        root: ctx.lanePath, message: ctx.title, expect: p.change,
        paths: files.flatMap((f) => (f.renamedFrom === undefined ? [f.path] : [f.renamedFrom, f.path]))
      })
      if (done.kind === 'subject-moved' || done.kind === 'head-moved') return { said: MOVED, merged: false }
      if (done.kind === 'nothing-to-commit') return { said: MOVED, merged: false }
      if (done.kind !== 'committed') return { said: `Nothing was accepted. The commit was refused: ${done.detail}`, merged: false }
      head = done.sha
    }
    const r = await window.canvas.lane.merge({ lane: ctx.lanePath, title: ctx.title, expectHead: head, expectInto: p.into, ...(p.intoHead === undefined ? {} : { expectIntoHead: p.intoHead }) })
    if (r.kind !== 'merged') return { said: laneMergeOutcome(r), merged: false }
    // Recorded only once it landed: a cancelled or refused press read nothing into the record.
    const sig = ctx.handoff.changes?.signature
    if (sig !== undefined) ctx.onMarkReviewed(ctx.itemId, sig, ctx.paths.length, p.change)
    ctx.onAccepted?.(ctx.itemId, r)
    return { said: laneMergeOutcome(r), merged: true }
  }

  const confirm = (): void => {
    if (plan === null || context === undefined || busy) return
    setBusy(true)
    void land(plan, context).catch((e: unknown) => ({ said: `Nothing was accepted: ${String(e)}`, merged: false })).then((r) => {
      if (r.merged) onLanded(r.said)
      if (!mounted.current) return
      setBusy(false)
      setPlan(null)
      setOutcome(r.merged ? null : r.said)
      refresh()
    })
  }

  return { armed: plan === null ? null : laneMergePlanSentence(plan), busy, outcome, arm, confirm, cancel: () => setPlan(null) }
}
