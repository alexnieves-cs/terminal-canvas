import { laneMergeOutcome, type LaneMergeResult } from '@shared/lane-merge'
import type { ReviewFile } from '@shared/review'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'

/**
 * M911. ACCEPT FROM THE RECEIPT — plan, confirm, land.
 *
 * M1210. Not a hook, so that a press on the receipt (`useDecisionAccept`) and an
 * answer from outside the window (`one/proof/decide-door.tsx`) are the same code.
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

const HOOK = 'A commit hook of this repository changed the work while it was being committed, so nothing was accepted. This is the new version.'

const RECORD_MS = 5000

export type AcceptPlan = Extract<LaneMergeResult, { kind: 'ready' }> & { change: ReviewIdentity }
export type OnMerged = (merged: Extract<LaneMergeResult, { kind: 'merged' }>, change: ReviewIdentity) => Promise<void>

/** What Accept would do to this change, or why it cannot. Reads only. */
export async function planAccept(ctx: ReviewTaskContext, change: ReviewIdentity): Promise<{ plan: AcceptPlan } | { problem: string }> {
  const r = await window.canvas.lane.merge({ lane: ctx.lanePath, title: ctx.title, dryRun: true, planUncommitted: true }).catch((e: unknown) => String(e))
  if (typeof r === 'string') return { problem: `What Accept would do could not be read: ${r}` }
  return r.kind === 'ready' ? { plan: { ...r, change } } : { problem: laneMergeOutcome(r) }
}

/** The branch it would land on, when that has commits this change was never checked with. */
export const behindOf = (plan: AcceptPlan): string | null => (plan.intoHead !== undefined && plan.intoHead !== plan.change.base ? plan.into : null)

/** The commit that may be merged: the one that was read, or the one just made of exactly what was read. */
async function prepare(p: AcceptPlan, ctx: ReviewTaskContext, files: readonly ReviewFile[] | null): Promise<string | { said: string; merged: false; moved?: true }> {
  const now = await window.canvas.review.identity({ root: ctx.lanePath, base: p.change.base })
  if (!sameReviewIdentity(now ?? undefined, p.change)) return { said: MOVED, merged: false, moved: true }
  let head = p.head
  if (p.uncommitted === true) {
    if (files === null) return { said: 'The list of changed files has not been read yet. Try again in a moment.', merged: false }
    const done = await window.canvas.review.commit({
      root: ctx.lanePath, message: ctx.title, expect: p.change,
      paths: files.flatMap((f) => (f.renamedFrom === undefined ? [f.path] : [f.renamedFrom, f.path]))
    })
    if (done.kind === 'subject-moved' || done.kind === 'head-moved') return { said: MOVED, merged: false, moved: true }
    if (done.kind === 'nothing-to-commit') return { said: MOVED, merged: false, moved: true }
    if (done.kind !== 'committed') return { said: `Nothing was accepted. The commit was refused: ${done.detail}`, merged: false }
    if (done.rewritten === true) return { said: HOOK, merged: false, moved: true }
    head = done.sha
  }
  return head
}

export async function landAccept(p: AcceptPlan, ctx: ReviewTaskContext, files: readonly ReviewFile[] | null, onMerged?: OnMerged): Promise<{ said: string; merged: boolean; /** It, or the branch it lands on, is not what was read. */ moved?: true; /** It merged, and something about it still has to be read. */ mind?: true }> {
  // Nothing has landed until the merge at the end, so whatever goes wrong before it is a plain no.
  const head = await prepare(p, ctx, files).catch((e: unknown) => ({ said: `Nothing was accepted: ${String(e)}`, merged: false as const }))
  if (typeof head !== 'string') return head
  const r = await window.canvas.lane.merge({ lane: ctx.lanePath, title: ctx.title, expectHead: head, expectInto: p.into, ...(p.intoHead === undefined ? {} : { expectIntoHead: p.intoHead }) })
  if (r.kind !== 'merged') return { said: laneMergeOutcome(r), merged: false, ...(r.kind === 'moved' ? { moved: true as const } : {}) }
  // It is merged whatever becomes of this record, so neither a failure here nor a save that never answers stops the task from being told.
  if (onMerged !== undefined) await Promise.race([onMerged(r, p.change), new Promise<never>((_, no) => { setTimeout(() => no(new Error('no answer')), RECORD_MS) })]).catch((e: unknown) => { console.warn(`the merge could not be recorded: ${String(e)}`) })
  // Recorded only once it landed: a cancelled or refused press read nothing into the record.
  const sig = ctx.handoff.changes?.signature
  if (sig !== undefined) ctx.onMarkReviewed(ctx.itemId, sig, ctx.paths.length, p.change)
  ctx.onAccepted?.(ctx.itemId, r)
  return { said: laneMergeOutcome(r), merged: true, ...(r.hooked === undefined ? {} : { mind: true as const }) }
}
