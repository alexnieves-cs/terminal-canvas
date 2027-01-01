import type { PersistedWorkItem } from '@shared/work-items'
import type { ReviewHandoff } from '@shared/review-readiness'
import { receiptInProgress, type Receipt } from '@shared/receipt'
import { agentWorkingOf, composeFollowUp, openComments, type FollowUpCheck, type ReviewComment } from '@shared/review-comments'
import { FOLDER_COMING } from '@renderer/canvas/same-workspace'
import { BUSY_TONE, type Tone } from '@renderer/panels/panel-state'
import type { QueueDecision, TaskGroup } from '@renderer/shell/task-queue'

/**
 * M911. DECISIONS — the app's home, pure half: which rows, in which order,
 * and what a press on Accept or Send back would mean.
 *
 * The task queue (M318) stays the source of truth for what waits on the
 * person; this adds only what a HOME needs and a queue must not have: the
 * tasks that need nothing (working, not started) and the ones just accepted,
 * below the line and never counted as decisions.
 *
 * Panels no task owns arrive from the queue as one "Not in a task" group.
 * Here each of their decisions is a row of its own: two unrelated agents are
 * two decisions, and one row called "Not in a task" names neither.
 */
export type SectionId = 'asks' | 'broken' | 'ready' | 'busy' | 'waiting' | 'accepted'

export const SECTION_WORDS: Record<SectionId, string> = {
  asks: 'Waiting for your answer',
  broken: 'Failed a check',
  ready: 'Finished, yours to accept',
  busy: 'Working',
  waiting: 'Not started',
  accepted: 'Accepted'
}

/** The sections whose rows need the person. The rest are context. */
export const DECIDING: readonly SectionId[] = ['asks', 'broken', 'ready']

export interface DecisionRow {
  /** `task:<id>`, or the queue's own decision key for a panel outside any task. */
  key: string
  section: SectionId
  title: string
  line: string
  tone: Tone
  itemId: string | null
  group?: TaskGroup
  /** What to answer here. Checks and reviews are answered by the receipt instead. */
  asks: QueueDecision[]
  since: number
}

export interface DecisionsInput {
  groups: readonly TaskGroup[]
  workItems: readonly PersistedWorkItem[]
  handoffOf(itemId: string): ReviewHandoff | undefined
}

const ACCEPTED_SHOWN = 5
const isAsk = (d: QueueDecision): boolean => d.kind === 'permission' || d.kind === 'question' || d.kind === 'cap' || d.kind === 'lost'
const files = (n: number): string => `${n} file${n === 1 ? '' : 's'} changed`

function lineOf(g: TaskGroup, handoff: ReviewHandoff | undefined): string {
  const first = g.decisions[0]
  if (first !== undefined && isAsk(first)) return first.text
  if (g.severity === 'failed') return first?.text ?? g.why
  const n = handoff?.changes?.files
  const what = n === undefined ? 'Changes to look at' : files(n)
  if (handoff?.standing === 'stale') return `${what} since you last looked`
  const verdict = g.decisions.find((d) => d.kind === 'review')?.verdict
  return verdict === 'checked' ? `${what}, its check passed` : what
}

export function decisionRows(input: DecisionsInput): DecisionRow[] {
  const out: DecisionRow[] = []
  const loud = new Set<string>()
  for (const g of input.groups) {
    if (g.itemId === null) {
      for (const d of g.decisions) {
        out.push({ key: d.key, section: 'asks', title: d.inbox?.label ?? 'An agent', line: d.text, tone: 'needs-you', itemId: null, asks: [d], since: d.since })
      }
      continue
    }
    loud.add(g.itemId)
    const section: SectionId = g.severity === 'failed' ? 'broken' : g.severity === 'review' ? 'ready' : 'asks'
    out.push({
      key: `task:${g.itemId}`, section, title: g.title, line: lineOf(g, input.handoffOf(g.itemId)),
      tone: section === 'asks' ? 'needs-you' : section === 'broken' ? 'exited' : 'done',
      itemId: g.itemId, group: g, asks: g.decisions.filter(isAsk), since: g.oldest
    })
  }
  for (const w of input.workItems) {
    if (loud.has(w.id)) continue
    if (w.merged !== undefined) {
      out.push({ key: `task:${w.id}`, section: 'accepted', title: w.title, line: `In ${w.merged.into}`, tone: 'done', itemId: w.id, asks: [], since: w.merged.at })
      continue
    }
    if (w.state === 'done') continue
    const h = input.handoffOf(w.id)
    // A lane already read and waiting only on Accept is still the person's: the
    // queue lets go of it at "reviewed", and this page must not lose it.
    if (h?.state === 'ready' && h.changes !== undefined) {
      // Read and out as a pull request: the next move is on the request, not here.
      if (w.pr !== undefined && h.standing === 'current') {
        out.push({ key: `task:${w.id}`, section: 'busy', title: w.title, line: `Pull request #${w.pr.number} is open`, tone: 'done', itemId: w.id, asks: [], since: w.updatedAt })
        continue
      }
      out.push({ key: `task:${w.id}`, section: 'ready', title: w.title, line: `${files(h.changes.files)}, reviewed`, tone: 'done', itemId: w.id, asks: [], since: w.reviewed?.at ?? w.updatedAt })
      continue
    }
    const started = (w.panelId !== undefined && w.note !== FOLDER_COMING) || w.worktreeId !== undefined
    out.push({
      key: `task:${w.id}`, section: started ? 'busy' : 'waiting', title: w.title,
      // `no-lane` is the review's "not started", which is false of a task whose panel is open.
      line: !started ? 'No agent has it yet' : h === undefined || h.state === 'no-lane' ? 'In your own checkout, on no branch of its own' : h.word,
      tone: started && (h === undefined || agentWorkingOf(h.state)) ? BUSY_TONE : 'idle', itemId: w.id, asks: [], since: w.updatedAt
    })
  }
  const order: SectionId[] = ['asks', 'broken', 'ready', 'busy', 'waiting', 'accepted']
  const accepted = out.filter((r) => r.section === 'accepted').sort((a, b) => b.since - a.since).slice(0, ACCEPTED_SHOWN)
  // Within a section the queue's own order stands (Array.sort is stable).
  return [...out.filter((r) => r.section !== 'accepted'), ...accepted].sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section))
}

export const deciding = (rows: readonly DecisionRow[]): DecisionRow[] => rows.filter((r) => DECIDING.includes(r.section))

/** The page's one-line summary. */
export function decisionsHeadline(rows: readonly DecisionRow[]): string {
  const n = deciding(rows).length
  const working = rows.filter((r) => r.section === 'busy').length
  const rest = working === 0 ? '' : ` ${working} still working.`
  return n === 0 ? `Nothing needs you.${rest}` : `${n} ${n === 1 ? 'decision' : 'decisions'} for you.${rest}`
}

/** The row to show: the one picked while it exists, else the first. */
export function pickedRow(rows: readonly DecisionRow[], key: string | null): DecisionRow | null {
  return rows.find((r) => r.key === key) ?? rows[0] ?? null
}

/** The next row that needs the person, wrapping; null when there is no other. */
export function nextDecision(rows: readonly DecisionRow[], key: string | null): string | null {
  const d = deciding(rows)
  const i = d.findIndex((r) => r.key === key)
  const next = d[(i + 1) % Math.max(1, d.length)]
  return next === undefined || next.key === key ? null : next.key
}

/** One arrow step, clamped at the ends. */
export function stepRow(rows: readonly DecisionRow[], key: string | null, delta: 1 | -1): string | null {
  if (rows.length === 0) return null
  const i = rows.findIndex((r) => r.key === key)
  return rows[Math.min(rows.length - 1, Math.max(0, i + delta))]?.key ?? null
}

/* ── The verdict, in words ───────────────────────────────────────────────── */

export function verdictWords(r: Receipt): { word: string; tone: Tone } {
  if (receiptInProgress(r)) return { word: 'Still being changed', tone: BUSY_TONE }
  switch (r.verdict) {
    case 'proven': return { word: 'Proven', tone: 'done' }
    // The one thing left is the reading the person is doing now.
    case 'ready': return { word: 'Proven, waiting for you', tone: 'done' }
    case 'failed': return { word: 'A check failed', tone: 'exited' }
    case 'accepted': return { word: `Accepted into ${r.accepted?.into ?? 'your branch'}`, tone: 'done' }
    default: return { word: 'Not proven yet', tone: 'needs-you' }
  }
}

/** What is still unproven, without the reading Accept itself records. */
export const openPoints = (r: Receipt): string[] => r.unproven.filter((u) => u !== 'not reviewed')

export type AcceptOffer =
  /** `anyway` when something is unproven: the button says so, and it is never the filled one. */
  | { offer: true; anyway: boolean }
  | { offer: false; reason: string }

export function acceptOffer(r: Receipt): AcceptOffer {
  if (r.verdict === 'accepted') return { offer: false, reason: 'already accepted' }
  if (receiptInProgress(r)) return { offer: false, reason: 'an agent is still changing this' }
  if (r.changed === null || r.changed.files === 0) return { offer: false, reason: 'there are no changes to accept' }
  // Accept merges the exact content on screen, so content nobody can name is refused.
  if (r.change === undefined) return { offer: false, reason: 'git could not say exactly what these changes are' }
  if (r.changed.shared === true) return { offer: false, reason: 'another agent worked in the same folder, so accepting would take its changes too' }
  return { offer: true, anyway: openPoints(r).length > 0 }
}

/* ── Send back ───────────────────────────────────────────────────────────── */

/** The whole message: the person's words, then the open points the app can prove. Empty when there is nothing to say. */
export function sendBackMessage(input: { title: string; brief?: string; words: string; comments: readonly ReviewComment[]; failing: readonly FollowUpCheck[]; unmet: readonly string[] }): string {
  const words = input.words.trim()
  const points = composeFollowUp({
    title: input.title, ...(input.brief === undefined ? {} : { brief: input.brief }),
    comments: openComments(input.comments).filter((c) => c.sentAt === undefined), failing: input.failing, unmet: input.unmet
  })
  if (words === '') return points
  return points === '' ? `"${input.title}" is not accepted yet. Please change this:\n\n${words}` : `${points}\n\nAlso:\n${words}`
}

/* ── Where the app opens ─────────────────────────────────────────────────── */

/**
 * M912. Decisions is home once there is something to decide about. A canvas
 * with no task opens as it always has, so the first run is unchanged; a page a
 * person left the app on is theirs and wins.
 */
export function homeView(input: { chosen: boolean; tasks: number }): 'decisions' | null {
  return !input.chosen && input.tasks > 0 ? 'decisions' : null
}
