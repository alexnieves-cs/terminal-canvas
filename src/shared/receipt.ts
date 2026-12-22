import type { CheckRecord } from './check-evidence'
import type { ReviewChanges, ReviewHandoffState, ReviewStanding } from './review-readiness'
import { agentWorkingOf, verificationOf, type VerificationStage } from './review-comments'
import { sameReviewIdentity, type ReviewIdentity } from './review-identity'
import type { PersistedWorkItem } from './work-items'

/**
 * M910. THE RECEIPT — one task on one screen: what was asked, what changed,
 * what was proven on this exact change, what it cost, and what is still
 * unproven. The Decisions page draws it, the proof file carries it, a rule is
 * judged against it, and the demo opens on one.
 *
 * It JUDGES NOTHING. The verdict is `verificationOf`'s and a check's outcome
 * is whatever `bindCheckFreshness` already said, so a receipt cannot call a
 * change proven that the review calls unverified. A second opinion here would
 * be the bug this product exists to prevent.
 *
 * Two rules of its own:
 * - `unproven` is never dropped for being awkward. An empty list is the only
 *   way a receipt says "nothing is missing".
 * - an unmeasured number is ABSENT, never zero. "$0.00" is a claim.
 *
 * Pure: no DOM, no React, no electron. `verify:receipt`.
 */
export type ReceiptVerdict =
  /** Reviewed, checked, every criterion met, on this revision. */
  | 'proven'
  /** Checks passed on this revision and only the person's own reading is left. */
  | 'ready'
  /** Something a person would want to know is missing. */
  | 'unproven'
  /** A check failed. */
  | 'failed'
  /** An agent is still changing it. */
  | 'working'
  /** Already in the main branch. */
  | 'accepted'

export interface ReceiptCheck {
  command: string
  outcome: CheckRecord['outcome']
  /** `witnessed`: this app ran it and read the exit code. `reran`: somebody else ran it again, later. */
  how: 'witnessed' | 'reran'
  at: number
  exitCode?: number | null
  outputId?: string
  /** True only when the content it tested is the content the receipt describes. */
  onThisChange: boolean
}

export interface ReceiptAgent { name: string; tool: string; costUsd?: number }

export interface Receipt {
  v: 1
  itemId: string
  title: string
  asked: { brief?: string; criteria: { text: string; met: boolean }[] }
  /** Null when no lane has been read, which is not the same as no changes. */
  changed: { files: number; added: number; removed: number; shared?: true } | null
  /** What the change IS. Absent when git could not say, and then nothing can be bound to it. */
  change?: ReviewIdentity
  checks: ReceiptCheck[]
  agents: ReceiptAgent[]
  /** The sum of what was measured. Absent when nothing was; `costPartial` when only some agents were. */
  costUsd?: number
  costPartial?: true
  proven: string[]
  unproven: string[]
  verdict: ReceiptVerdict
  accepted?: { into: string; sha: string; at: number }
}

export interface ReceiptInput {
  item: Pick<PersistedWorkItem, 'id' | 'title' | 'brief' | 'description' | 'criteria' | 'criteriaMet' | 'comments' | 'merged'>
  handoff?: { state: ReviewHandoffState; standing: ReviewStanding; changes?: ReviewChanges }
  /** Null while the lane's rows are unread: the receipt says so rather than "no check ran". */
  checks: readonly CheckRecord[] | null
  agents?: readonly ReceiptAgent[]
}

/** An agent is still changing it, so nothing on the receipt is final. */
export const receiptInProgress = (r: Pick<Receipt, 'verdict'>): boolean => r.verdict === 'working'

/** The newest run of each command: an old failure that was fixed is history, not evidence. */
export function latestChecks(checks: readonly CheckRecord[]): CheckRecord[] {
  const latest = new Map<string, CheckRecord>()
  for (const c of checks) {
    const cur = latest.get(c.command)
    if (cur === undefined || c.at > cur.at) latest.set(c.command, c)
  }
  return [...latest.values()].sort((a, b) => a.at - b.at)
}

const VERDICT_OF: Record<VerificationStage, ReceiptVerdict> = {
  working: 'working', 'changes-requested': 'working', 'agent-finished': 'unproven', stale: 'unproven', verified: 'proven'
}

export function receiptOf(input: ReceiptInput): Receipt {
  const { item, handoff } = input
  const changes = handoff?.changes
  const checks = latestChecks(input.checks ?? [])
  const standing = handoff?.standing ?? 'none'
  const v = verificationOf({
    standing, checks, agentWorking: handoff !== undefined && agentWorkingOf(handoff.state),
    ...(item.comments === undefined ? {} : { comments: item.comments }),
    ...(item.criteria === undefined ? {} : { criteria: item.criteria }),
    ...(item.criteriaMet === undefined ? {} : { criteriaMet: item.criteriaMet })
  })
  const unproven = [...v.missing]
  if (input.checks === null) {
    // Unread is not "none ran": replace the sentence that would claim it.
    const i = unproven.indexOf('no check has run on this revision')
    if (i !== -1) unproven[i] = 'the checks have not been read yet'
  }
  if (changes?.shared === true) unproven.push('another agent worked in the same folder, so not every change here is this task\'s')
  const met = new Set(item.criteriaMet ?? [])
  const agents = [...(input.agents ?? [])]
  const costs = agents.flatMap((a) => (a.costUsd === undefined ? [] : [a.costUsd]))

  let verdict: ReceiptVerdict = VERDICT_OF[v.stage]
  if (item.merged !== undefined) verdict = 'accepted'
  else if (verdict !== 'working') {
    if (checks.some((c) => c.outcome === 'failed')) verdict = 'failed'
    else if (unproven.length === 1 && unproven[0] === 'not reviewed') verdict = 'ready'
    else if (unproven.length > 0) verdict = 'unproven'
  }
  const brief = item.brief?.trim() || item.description?.trim()
  return {
    v: 1, itemId: item.id, title: item.title,
    asked: { ...(brief ? { brief } : {}), criteria: (item.criteria ?? []).map((text) => ({ text, met: met.has(text) })) },
    changed: changes === undefined ? null : { files: changes.files, added: changes.added, removed: changes.removed, ...(changes.shared === true ? { shared: true as const } : {}) },
    ...(changes?.identity === undefined ? {} : { change: changes.identity }),
    checks: checks.map((c) => ({
      command: c.command, outcome: c.outcome, how: 'witnessed' as const, at: c.at,
      ...(c.exitCode === undefined ? {} : { exitCode: c.exitCode }),
      ...(c.outputId === undefined ? {} : { outputId: c.outputId }),
      onThisChange: sameReviewIdentity(c.tested, changes?.identity)
    })),
    agents,
    ...(costs.length === 0 ? {} : { costUsd: costs.reduce((a, b) => a + b, 0), ...(costs.length < agents.length ? { costPartial: true as const } : {}) }),
    proven: v.holds, unproven, verdict,
    ...(item.merged === undefined ? {} : { accepted: { into: item.merged.into, sha: item.merged.sha, at: item.merged.at } })
  }
}
