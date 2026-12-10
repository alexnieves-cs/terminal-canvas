/**
 * Brief #20. WHAT SURVIVES, IN WORDS A PERSON CAN ACT ON.
 *
 * Two questions a person asks about this app's persistence, and before this
 * module neither had an answer on screen:
 *
 * 1. **"I'm back — what is still running?"** On reopening, a restored panel
 *    was one of three different things wearing the same dormant card: a
 *    session that REATTACHED (tmux kept it), a session that was supposed to
 *    survive and did NOT (it ended while the app was closed), or a panel
 *    whose process stopped because quitting stops processes, which is the
 *    default and nobody's fault. The first is good news, the second is a
 *    problem worth keeping visible until it is dealt with, the third is a
 *    fact. One card for all three is the silent failure.
 * 2. **"If I close this, what happens to the work?"** Closing a panel,
 *    closing the window and quitting do three different things, and which
 *    thing depends on the backend and on `session.keepOnQuit`. The answer
 *    lived in comments in `quit.ts` and `window-lifecycle.ts`.
 *
 * The distinction in (1) needs a fact the renderer cannot reconstruct: WHICH
 * panels had a session when the window last went away. Main records it at
 * that moment (`main/last-exit.ts`), because a panel that was already dormant
 * before the quit and one that was running at the quit look identical the
 * next morning. Without the record this module makes no "ended" claim at all:
 * a missing record (a crash, a first launch) is silence, not a diagnosis.
 *
 * Pure: no DOM, no electron. `verify:layout persist.*`.
 */

import { mergedLine } from './review-readiness'

/**
 * How the window last went away. A quit and a closed window stop different
 * things. `crash` (M651) is never recorded at the moment — a killed process
 * records nothing — it is what the NEXT launch concludes from a run marker
 * nobody cleared (`main/last-exit.ts`), so `parseLastExit` refuses it: a file
 * cannot claim it.
 */
export type ExitHow = 'quit' | 'window' | 'crash'

/** Main's record of the moment the window last went away. */
export interface LastExit {
  /** Epoch ms. */
  at: number
  how: ExitHow
  /** Were the sessions KEPT (tmux + the setting, or a window close on tmux)? */
  kept: boolean
  /** Panel ids that had a live session at that moment. */
  running: string[]
  /**
   * M865 (RL4). A `crash` only: when the crashed run began, from its run
   * marker (absent in a marker written before M872). The reopen notice offers
   * the newest canvas snapshot from before it (`previousCanvas`).
   */
  since?: number
}

/**
 * M865 (RL4). The canvas to offer after a crash: the newest snapshot taken
 * BEFORE the crashed run began, holding at least one panel. The canvas that
 * came back is the last save, which may be the very state that crashed, and
 * every save of the crashed run is a snapshot too, so the newest snapshot
 * overall is the same canvas again. Before the run began is the canvas as the
 * last run that did not crash left it. With no start on record, nothing is
 * offered rather than a guess.
 */
export function previousCanvas<S extends { at: number; panels: number }>(snapshots: readonly S[], since: number | undefined): S | null {
  if (since === undefined || !Number.isFinite(since)) return null
  let best: S | null = null
  for (const s of snapshots) {
    if (s.at < since && s.panels > 0 && (best === null || s.at > best.at)) best = s
  }
  return best
}

/**
 * The file's reader. Absent is `null`; a malformed file is ALSO `null`, but
 * only after every field was checked — a record that half-parses would
 * report "ended" for panels it never listed, which is the one claim this
 * module must not make without evidence.
 */
export function parseLastExit(raw: unknown): LastExit | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.at !== 'number' || !Number.isFinite(r.at)) return null
  if (r.how !== 'quit' && r.how !== 'window') return null
  if (typeof r.kept !== 'boolean') return null
  if (!Array.isArray(r.running) || !r.running.every((id) => typeof id === 'string')) return null
  return { at: r.at, how: r.how, kept: r.kept, running: [...r.running] as string[] }
}

export interface ReopenPanel { id: string; label: string }

export interface ReopenInput {
  /** The RESTORED panels that run a process — terminals. Never a note. */
  panels: readonly ReopenPanel[]
  /** Main's answer at boot: which of them have a live session now. */
  live: ReadonlySet<string>
  lastExit: LastExit | null
  /** Recoverable problems found while restoring, in a person's words. */
  issues?: readonly string[]
}

export interface ReopenSummary {
  /** A session was still there, and the panel reattached to it. */
  reconnected: ReopenPanel[]
  /** It had a session, the session was meant to be kept, and it is gone. A problem. */
  ended: ReopenPanel[]
  /** It had a session, and closing stopped it — by design. Needs starting. */
  stopped: ReopenPanel[]
  /** It was not running when the window went away either. Nothing changed; not reported. */
  waiting: ReopenPanel[]
  issues: string[]
  lastExit: LastExit | null
}

/**
 * The partition, in one place. The ORDER of the arms is the rule: the live
 * session is asked about FIRST, so a record saying a panel was running can
 * never demote one that reattached.
 */
export function reopenSummary(input: ReopenInput): ReopenSummary {
  const out: ReopenSummary = { reconnected: [], ended: [], stopped: [], waiting: [], issues: [...(input.issues ?? [])], lastExit: input.lastExit }
  const wasRunning = new Set(input.lastExit?.running ?? [])
  for (const p of input.panels) {
    if (input.live.has(p.id)) out.reconnected.push(p)
    else if (input.lastExit !== null && wasRunning.has(p.id)) (input.lastExit.kept ? out.ended : out.stopped).push(p)
    else out.waiting.push(p)
  }
  return out
}

export type ReopenGroup = 'crash' | 'reconnected' | 'ended' | 'stopped' | 'issue' | 'task'

export interface ReopenLine {
  group: ReopenGroup
  /** `problem` stays until resolved; `info` goes with "Got it". */
  tone: 'problem' | 'info'
  text: string
  /** The panels the line names, so each can be gone to or started. */
  panels: ReopenPanel[]
  /** M401 (B7). A `task` line's outcome; absent on every terminal line. */
  outcome?: ReopenTaskOutcome
}

function names(list: readonly ReopenPanel[]): string {
  if (list.length === 1) return list[0]!.label
  if (list.length === 2) return `${list[0]!.label} and ${list[1]!.label}`
  return `${list.length} terminals`
}

/**
 * The sentences, and nothing a reader would have to decode. A reconnected
 * line with no record behind it (a reload) still says what it is — the tmux
 * session was there — without claiming when anything happened.
 */
export function reopenLines(s: Pick<ReopenSummary, 'reconnected' | 'ended' | 'stopped' | 'issues' | 'lastExit'>): ReopenLine[] {
  const lines: ReopenLine[] = []
  const window = s.lastExit?.how === 'window'
  // M651. The app did not close; it was killed, crashed, or the Mac lost
  // power. Nobody "quit" and nothing ran "while the app was closed", so every
  // sentence below has its own wording for this arm.
  const crash = s.lastExit?.how === 'crash'
  if (s.ended.length > 0) {
    const verb = s.ended.length === 1 ? 'ended' : 'all ended'
    lines.push({
      group: 'ended',
      tone: 'problem',
      text: crash
        ? `${names(s.ended)} ${verb} when the app closed unexpectedly. Start again or leave stopped`
        : `${names(s.ended)} ${verb} while the ${window ? 'window' : 'app'} was closed, though ${s.ended.length === 1 ? 'it was' : 'they were'} set to keep running. Start again or leave stopped`,
      panels: [...s.ended]
    })
  }
  for (const issue of s.issues) lines.push({ group: 'issue', tone: 'problem', text: issue, panels: [] })
  if (crash) {
    // ONE sentence for what came back: the canvas (always — it is the saved
    // layout), and the sessions that are still running, when any are. What was
    // LOST gets its own line, above (ended) or below (stopped); with nothing
    // lost this is the whole notice.
    const kept = s.reconnected.length === 0
      ? ''
      : `, and ${names(s.reconnected)} reconnected, still running`
    lines.push({
      group: 'crash',
      tone: 'info',
      text: `Terminal Canvas closed unexpectedly last time. Your canvas is back as it was last saved${kept}`,
      panels: [...s.reconnected]
    })
  } else if (s.reconnected.length > 0) {
    lines.push({
      group: 'reconnected',
      tone: 'info',
      text: `${names(s.reconnected)} reconnected; ${s.reconnected.length === 1 ? 'it' : 'they'} kept running while the ${window ? 'window' : 'app'} was closed`,
      panels: [...s.reconnected]
    })
  }
  if (s.stopped.length > 0) {
    lines.push({
      group: 'stopped',
      tone: 'info',
      text: `${names(s.stopped)} stopped when ${crash ? 'the app closed unexpectedly' : window ? 'the window closed' : 'you quit'}. Click ${s.stopped.length === 1 ? 'it' : 'one'} to start it again`,
      panels: [...s.stopped]
    })
  }
  return lines
}

/**
 * M651. THE RUN MARKER: what `main/last-exit.ts` keeps on disk WHILE the app
 * runs, so a launch that finds one knows the run before it never reached its
 * quit. The same three facts a `LastExit` carries, minus `how` — the reader
 * supplies `crash`, the one thing a file left behind by a dead process means.
 * Whole or not at all, like `parseLastExit`, and for the same reason.
 */
export function parseRunMarker(raw: unknown): Omit<LastExit, 'how'> | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.at !== 'number' || !Number.isFinite(r.at)) return null
  if (typeof r.kept !== 'boolean') return null
  if (!Array.isArray(r.running) || !r.running.every((id) => typeof id === 'string')) return null
  return { at: r.at, kept: r.kept, running: [...r.running] as string[] }
}

/**
 * M401 (B7). THE RETURN, FOR TASK-SHAPED WORK. The lines above speak about
 * terminal PTYs only — main's record lists pty ids — so a person whose work
 * was a chat and a review came back to nothing. A task needs no new record:
 * its work item, its handoff and whether its conversation is on the canvas
 * already say which of three things it is.
 *
 * - `finished` — accepted (merged). Nothing to do but look.
 * - `needs-you` — its lane is ready to review, or it is blocked on an answer.
 * - `asleep` — its conversation is on the canvas with no process (a chat's
 *   process always ends with the app); it picks up on the next message.
 *
 * The panel named is the one "Show" goes to. Each line is `info`: this is
 * news, and "Got it" clears it; the task keeps its own state on its card.
 */
export type ReopenTaskOutcome = 'finished' | 'needs-you' | 'asleep'

export interface ReopenTask extends ReopenPanel {
  outcome: ReopenTaskOutcome
  /** What a lone line adds after the outcome — "merged into main as abc1234", "ready to review". */
  detail?: string
  /**
   * When the fact the line reports last moved: the merge's `at` for
   * `finished`, the work item's `updatedAt` otherwise. `reopenTaskNews`
   * compares it with the last exit. Absent = unknown.
   */
  changedAt?: number
}

/**
 * M401 follow-up (critic). ONLY NEWS COMES BACK. Without this every launch
 * re-announced every old task — "finished" for a merge from last week, "asleep"
 * for every chat (a chat's process always ends with the app) — and "Got it"
 * holds only for the session, so the nag was permanent. The last exit's `at`
 * is the one "since you were here" this app already records, so no new key:
 * a line survives only if its fact moved after that exit. With no exit time,
 * or no time on the task, `finished` and `asleep` say nothing (they are never
 * a thing to do) and only `needs-you` stays, because that one IS a thing to do.
 * `openedAt` closes the window at the other end: the notice is live, and a
 * fact that moved during THIS launch (Mark reviewed, a merge) is the person's
 * own act, not something that happened while they were away.
 * The limit: `updatedAt` moves on the work item's own patches, so a lane that
 * changed while the app was closed (a tmux agent committing) is not seen as
 * news until something patches its item.
 */
/*
 * M403 (the lead's B7 decision, after 166a3c15). The rule above filtered too
 * hard: nothing patches a work item while its renderer is gone, so after a
 * normal quit the task lines were almost always empty — the return B7 asked
 * for never came back. Now each outcome is judged by what it IS:
 *  - `needs-you` is a CURRENT FACT, not news: shown on every launch while the
 *    handoff is still ready or blocked (the outcome is recomputed live), as
 *    long as the need predates this launch (a need that arose during it is
 *    the pill's and the bell's, not a return);
 *  - `finished` is news, told once: only when the merge landed after the last
 *    exit (`merged.at > LastExit.at`) and before this launch;
 *  - `asleep` is dropped: every chat's process ends with the app, so it was
 *    true of every conversation and told the person nothing.
 */
export function reopenTaskNews(tasks: readonly ReopenTask[], exitAt: number | undefined, openedAt = Infinity): ReopenTask[] {
  const known = exitAt !== undefined && Number.isFinite(exitAt)
  return tasks.filter((t) => {
    if (t.outcome === 'needs-you') return t.changedAt === undefined || t.changedAt < openedAt
    if (t.outcome === 'finished') return known && t.changedAt !== undefined && t.changedAt > exitAt && t.changedAt < openedAt
    return false
  })
}

/**
 * The handoff state a task came back in, as one of the three outcomes; null
 * says nothing (never started, lane gone). `asleep` needs the conversation on
 * the canvas — without it there is nothing to wake, and the task's card
 * already says what it is.
 */
export function reopenTaskOutcome(state: string | undefined, merged: boolean, conversationOpen = true): ReopenTaskOutcome | null {
  if (merged || state === 'accepted') return 'finished'
  if (state === 'ready' || state === 'shared' || state === 'blocked') return 'needs-you'
  if ((state === 'working' || state === 'empty') && conversationOpen) return 'asleep'
  return null
}

/** The line's added words for a lone task: where a finished one went, or why one needs you. */
export function reopenTaskDetail(outcome: ReopenTaskOutcome, facts: { merged?: { into: string; sha: string }; state?: string; word?: string }): string | undefined {
  if (outcome === 'finished') return facts.merged === undefined ? undefined : mergedLine(facts.merged)
  if (outcome === 'needs-you') return facts.state === 'blocked' ? 'it is waiting on an answer' : facts.word
  return undefined
}

function taskNames(list: readonly ReopenPanel[]): string {
  if (list.length === 1) return `“${list[0]!.label}”`
  if (list.length === 2) return `“${list[0]!.label}” and “${list[1]!.label}”`
  return `${list.length} tasks`
}

/** One line per outcome, the terminal lines' grouping: needs you first, then finished, then asleep. */
export function reopenTaskLines(tasks: readonly ReopenTask[]): ReopenLine[] {
  const lines: ReopenLine[] = []
  const of = (o: ReopenTaskOutcome): ReopenTask[] => tasks.filter((t) => t.outcome === o)
  const one = (list: readonly ReopenTask[]): string => (list.length === 1 && list[0]!.detail !== undefined && list[0]!.detail !== '' ? ` — ${list[0]!.detail}` : '')
  const needs = of('needs-you'), done = of('finished'), asleep = of('asleep')
  if (needs.length > 0) lines.push({ group: 'task', outcome: 'needs-you', tone: 'info', text: `${taskNames(needs)} ${needs.length === 1 ? 'needs' : 'need'} you${one(needs)}`, panels: needs.map(({ id, label }) => ({ id, label })) })
  if (done.length > 0) lines.push({ group: 'task', outcome: 'finished', tone: 'info', text: `${taskNames(done)} finished${one(done)}`, panels: done.map(({ id, label }) => ({ id, label })) })
  if (asleep.length > 0) lines.push({ group: 'task', outcome: 'asleep', tone: 'info', text: `${taskNames(asleep)} ${asleep.length === 1 ? 'is' : 'are'} asleep, and ${asleep.length === 1 ? 'it picks' : 'each picks'} up on your next message`, panels: asleep.map(({ id, label }) => ({ id, label })) })
  return lines
}

export interface LifecycleInput {
  /** The session backend, or null before main has answered. */
  backend: 'tmux' | 'direct' | null
  /** `session.keepOnQuit`. */
  keepOnQuit: boolean
}

export interface LifecycleFacts {
  closePanel: string
  closeWindow: string
  quit: string
}

/**
 * What each way of leaving does to execution — ONE copy, read by every
 * surface that says it. The sentences follow `main/quit.ts` and
 * `main/window-lifecycle.ts`, and when those change, these do.
 *
 * Chats are named in the quit sentence because they behave differently from
 * terminals on BOTH arms: their process ends with the app either way, and
 * the conversation resumes on the next message (M71's `--resume`).
 */
export function lifecycleFacts(input: LifecycleInput): LifecycleFacts {
  const closePanel = CLOSE_PANEL_FACT
  if (input.backend === null) return { closePanel, closeWindow: '', quit: '' }
  const tmux = input.backend === 'tmux'
  const closeWindow = tmux
    ? 'Closing the window keeps terminals running; reopening reconnects them.'
    : 'Closing the window ends every terminal’s process. Keeping them needs tmux.'
  const chats = 'Chats stop and resume on your next message.'
  const quit = input.keepOnQuit && tmux
    ? `Quitting keeps terminals running, and the next launch reconnects them. ${chats}`
    : input.keepOnQuit
      ? `Quitting ends every terminal. Keeping them needs tmux. ${chats}`
      : `Quitting ends every terminal; they come back stopped, ready to start. ${chats}`
  return { closePanel, closeWindow, quit }
}

/** Closing ONE panel, on any backend: the process ends and undo does not bring it back. */
export const CLOSE_PANEL_FACT = 'Closing a terminal ends its process; undo brings the panel back stopped, not the process.'
