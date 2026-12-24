import { useEffect, useRef, useState } from 'react'
import { laneMergePlanSentence } from '@shared/lane-merge'
import type { ReviewFile } from '@shared/review'
import type { Receipt } from '@shared/receipt'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { behindOf, landAccept, planAccept, type AcceptPlan, type OnMerged } from './accept-change'

/**
 * M911. The press on the receipt: a plan, a confirm, and what happened. What each does is `accept-change.ts`.
 */
export interface DecisionAccept {
  /** The plan sentence while armed. */
  armed: string | null
  /** M1141. The branch it would land on, when that has commits this change was never checked with. */
  behind: string | null
  busy: boolean
  /** What happened, when it was not an acceptance. */
  outcome: string | null
  arm: () => void
  confirm: () => void
  cancel: () => void
}

export function useDecisionAccept(input: {
  context: ReviewTaskContext | undefined
  receipt: Receipt
  files: readonly ReviewFile[] | null
  refresh: () => void
  /** `mind`: there is something in the sentence that has to be read. */
  onLanded: (sentence: string, mind: boolean) => void
  /** M1141. It merged, at this change: told before the task is, so a room can write down who accepted it before anything reads the task as merged by somebody else. */
  onMerged?: OnMerged
  /** M1141. It did not merge, and whoever pressed it has left the receipt. */
  onLate?: (said: string) => void
}): DecisionAccept {
  const { context, receipt, files, refresh, onLanded, onMerged, onLate } = input
  const [plan, setPlan] = useState<AcceptPlan | null>(null)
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
    void planAccept(context, change).then(
      (r) => { if (!mounted.current) return; setBusy(false); if ('plan' in r) setPlan(r.plan); else setOutcome(r.problem) },
      (e: unknown) => { if (!mounted.current) return; setBusy(false); setOutcome(`The plan could not be made: ${String(e)}`) }
    )
  }

  const confirm = (): void => {
    if (plan === null || context === undefined || busy) return
    setBusy(true)
    void landAccept(plan, context, files, onMerged).catch((e: unknown) => ({ said: `Nothing was accepted: ${String(e)}`, merged: false, mind: undefined })).then((r) => {
      if (r.merged) onLanded(r.said, r.mind === true)
      else if (!mounted.current) onLate?.(r.said)
      if (!mounted.current) return
      setBusy(false)
      setPlan(null)
      setOutcome(r.merged ? null : r.said)
      refresh()
    })
  }

  return { armed: plan === null ? null : laneMergePlanSentence(plan), behind: plan === null ? null : behindOf(plan), busy, outcome, arm, confirm, cancel: () => setPlan(null) }
}
