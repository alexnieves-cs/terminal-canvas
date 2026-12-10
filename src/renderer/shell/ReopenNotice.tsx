import { useEffect, useMemo, useState, type JSX } from 'react'
import {
  lifecycleFacts, previousCanvas, reopenLines, reopenSummary, reopenTaskLines, reopenTaskNews,
  type LastExit, type LifecycleFacts, type ReopenLine, type ReopenPanel, type ReopenTask
} from '@shared/persistence'
import { bootIssues } from '@renderer/session/boot-issues'
import { shellControl } from './shell-control'
import { crashReportSentence, type CrashReportDraft } from '@shared/feedback'
import type { SnapshotMeta } from '@shared/ipc-contract'

/**
 * Brief #20. "REOPENED" — what came back running, what came back stopped,
 * and what was lost, told once on return and kept until dealt with.
 *
 * The rule the brief sets, and why each half is here:
 *
 * - **Three answers, never one card.** A reattached session, a kept session
 *   that died while the app was closed, and a process the quit stopped by
 *   design are different facts (shared/persistence.ts). They get different
 *   lines, and only the second is worded as a problem.
 * - **A recoverable problem stays until it is resolved.** An `ended` line
 *   leaves only when its panels are started again, left stopped on purpose,
 *   or closed — "Got it" clears the informational lines and the boot issues
 *   (which can only be acknowledged) but never an ended session. A toast was
 *   the rejected shape: five seconds onto a fact that is still true.
 * - **Say what leaving does.** The footer is `lifecycleFacts` — the one copy
 *   of what closing the window and quitting do to execution, under the
 *   CURRENT setting, read live so a toggle from the palette re-words it.
 *
 * Shown only when main recorded the window going away, or a restore failed:
 * a harness mount (and a reload, which is not a return) has no record, so
 * nothing here moves a checked pixel.
 */
export interface ReopenDeps {
  /** The restored terminals, fixed at mount. */
  restored: readonly ReopenPanel[]
  /** Main's live-session answer at boot. */
  liveAtBoot: ReadonlySet<string>
  /** Panel ids on the canvas now — a closed panel resolves its line. */
  present: ReadonlySet<string>
  /** Panels still waiting to be started — a started panel resolves its line. */
  dormant: ReadonlySet<string>
  backend: 'tmux' | 'direct' | null
  /**
   * M401 (B7). The tasks that existed before this launch, each with the panel
   * "Show" goes to and its outcome. LIVE, not fixed at mount: a task's
   * outcome needs its lane read, which lands after boot, so the line appears
   * (or changes) when that read does. Optional so an older caller keeps the
   * terminal-only notice.
   */
  tasks?: readonly ReopenTask[]
  /** M401 follow-up. When this launch began — a task fact newer than it is not a return. */
  openedAt?: number
}

export interface ReopenModel {
  lines: ReopenLine[]
  facts: LifecycleFacts
  /** Any line "Got it" would clear. */
  acknowledgeable: boolean
  acknowledge: () => void
  /** Resolve an ended line without starting it: the person chose to leave it stopped. */
  leave: (ids: readonly string[]) => void
  /**
   * M865 (RL4). After a crash: the newest canvas snapshot from before the
   * crashed run began (`previousCanvas`), or null when there is none.
   */
  previous: SnapshotMeta | null
}

export function useReopenNotice(deps: ReopenDeps): ReopenModel | null {
  const { restored, liveAtBoot, present, dormant, backend, tasks, openedAt } = deps
  // `undefined` while main is being asked; `null` is main's answer "no record".
  const [lastExit, setLastExit] = useState<LastExit | null | undefined>(undefined)
  useEffect(() => {
    const door = window.canvas?.session?.lastExit
    if (typeof door !== 'function') { setLastExit(null); return }
    let live = true
    door().then((r) => { if (live) setLastExit(r) }, () => { if (live) setLastExit(null) })
    return () => { live = false }
  }, [])
  const [keepOnQuit, setKeepOnQuit] = useState(false)
  useEffect(() => {
    const settings = window.canvas?.settings
    if (settings === undefined) return
    const read = (): void => {
      void settings.list().then((rows) => {
        setKeepOnQuit(rows.find((r) => r.id === 'session.keepOnQuit')?.value === true)
      }).catch(() => { /* the default stands */ })
    }
    read()
    return settings.onChanged(read)
  }, [])
  // M865 (RL4). Asked only after a crash with a start on record: the time
  // machine's list, read once, for the canvas from before the crashed run.
  const [previous, setPrevious] = useState<SnapshotMeta | null>(null)
  const crashSince = lastExit?.how === 'crash' ? lastExit.since : undefined
  useEffect(() => {
    if (crashSince === undefined) return
    const list = window.canvas?.snapshot?.list
    if (typeof list !== 'function') return
    let live = true
    list().then((rows) => { if (live) setPrevious(previousCanvas(rows, crashSince)) }, () => { /* no offer */ })
    return () => { live = false }
  }, [crashSince])
  const [acknowledged, setAcknowledged] = useState(false)
  const [left, setLeft] = useState<ReadonlySet<string>>(() => new Set())
  const issues = bootIssues()
  const summary = useMemo(
    () => (lastExit === undefined ? null : reopenSummary({ panels: restored, live: liveAtBoot, lastExit, issues })),
    [lastExit, restored, liveAtBoot, issues]
  )
  return useMemo(() => {
    if (summary === null) return null
    if (summary.lastExit === null && summary.issues.length === 0) return null
    const stillStopped = (p: ReopenPanel): boolean => present.has(p.id) && dormant.has(p.id) && !left.has(p.id)
    const all = reopenLines({
      reconnected: summary.reconnected.filter((p) => present.has(p.id)),
      ended: summary.ended.filter(stillStopped),
      stopped: summary.stopped.filter(stillStopped),
      issues: summary.issues,
      lastExit: summary.lastExit
    })
    // M401 (B7). Task lines follow the terminal ones, and only for a task
    // whose panel is still here — "Show" must land on something — filtered
    // by `reopenTaskNews`: a need that still holds on every launch, a merge
    // once (after the last exit), asleep never (M403, the lead's decision).
    all.push(...reopenTaskLines(reopenTaskNews((tasks ?? []).filter((t) => present.has(t.id)), summary.lastExit?.at, openedAt)))
    const lines = acknowledged ? all.filter((l) => l.group === 'ended') : all
    if (lines.length === 0) return null
    return {
      lines,
      facts: lifecycleFacts({ backend, keepOnQuit }),
      acknowledgeable: lines.some((l) => l.group !== 'ended'),
      acknowledge: () => setAcknowledged(true),
      leave: (ids) => setLeft((cur) => { const next = new Set(cur); for (const id of ids) next.add(id); return next }),
      previous
    }
  }, [summary, present, dormant, left, acknowledged, backend, keepOnQuit, tasks, openedAt, previous])
}

/** Past this many panels a line offers one "Start all" instead of a button each. */
const START_EACH_MAX = 3

export function ReopenNotice({ model, onStart, onGo, onRestore }: {
  model: ReopenModel
  /** Frame the panel and start it — the same wake a click on its card does. */
  onStart: (id: string) => void
  onGo: (id: string) => void
  /** M865 (RL4). Restore a snapshot as a NEW workspace; the current one is never touched. */
  onRestore?: (at: number) => void
}): JSX.Element {
  const { lines, facts } = model
  const report = useCrashReport()
  const [restored, setRestored] = useState(false)
  return (
    <aside className="reopen-notice" data-reopen-notice role="status" aria-label="Reopened">
      <span className="reopen-notice__kicker">Reopened</span>
      <ul className="reopen-notice__lines">
        {lines.map((l) => (
          <li key={l.group + l.text} className="reopen-notice__line" data-reopen-group={l.group} data-reopen-task={l.outcome} data-reopen-problem={l.tone === 'problem' ? 'true' : undefined} data-boot-issue={l.group === 'issue' ? '' : undefined}>
            <span className="reopen-notice__text">{l.text}</span>
            {l.group === 'ended' && (
              <span className="reopen-notice__verbs">
                {l.panels.length <= START_EACH_MAX
                  ? l.panels.map((p) => (
                    <button key={p.id} type="button" className="rail-row__verb" data-reopen-start={p.id} title={`Start ${p.label} again`} {...shellControl(() => onStart(p.id))}>
                      start {l.panels.length === 1 ? 'again' : p.label}
                    </button>
                  ))
                  : (
                    <button type="button" className="rail-row__verb" data-reopen-start="all" title="Start every one of these again" {...shellControl(() => { for (const p of l.panels) onStart(p.id) })}>
                      start all
                    </button>
                  )}
                <button type="button" className="rail-row__verb" data-reopen-leave title="Leave these stopped and dismiss this line" {...shellControl(() => model.leave(l.panels.map((p) => p.id)))}>
                  leave stopped
                </button>
              </span>
            )}
            {l.group === 'task' && l.panels.length <= START_EACH_MAX && (
              <span className="reopen-notice__verbs">
                {l.panels.map((p) => (
                  <button key={p.id} type="button" className="rail-row__verb" data-reopen-show={p.id} title={`Show “${p.label}”`} {...shellControl(() => onGo(p.id))}>
                    {l.panels.length === 1 ? 'show' : `show ${p.label}`}
                  </button>
                ))}
              </span>
            )}
            {l.group === 'crash' && (report.state.kind !== 'opened' || (model.previous !== null && onRestore !== undefined && !restored)) && (
              <span className="reopen-notice__verbs">
                {model.previous !== null && onRestore !== undefined && !restored && (
                  <button type="button" className="rail-row__verb" data-reopen-previous={model.previous.at} title={`Open the canvas as it was before the run that crashed (${model.previous.panels} panel${model.previous.panels === 1 ? '' : 's'}, saved ${new Date(model.previous.at).toLocaleString()}), as a new workspace beside this one. Nothing here changes`} {...shellControl(() => { onRestore(model.previous!.at); setRestored(true) })}>
                    open the previous canvas
                  </button>
                )}
                {report.state.kind !== 'opened' && (
                  <button type="button" className="rail-row__verb" data-reopen-report title="Prepare a GitHub issue about this crash; you see what is in it before anything opens" disabled={report.state.kind === 'asking'} {...shellControl(report.ask)}>
                    report this
                  </button>
                )}
              </span>
            )}
            {l.group === 'crash' && restored && <p className="reopen-notice__report-note" data-reopen-previous-opened>The previous canvas opened as a new workspace. The one that came back is still in the list.</p>}
            {l.group === 'crash' && <CrashReportPreview report={report} />}
            {l.group === 'reconnected' && l.panels.length === 1 && (
              <button type="button" className="rail-row__verb" title={`Go to ${l.panels[0]!.label}`} {...shellControl(() => onGo(l.panels[0]!.id))}>go</button>
            )}
          </li>
        ))}
      </ul>
      {(facts.quit !== '' || facts.closeWindow !== '') && (
        <p className="reopen-notice__facts" data-reopen-facts>{facts.closeWindow} {facts.quit}</p>
      )}
      {model.acknowledgeable && (
        <button type="button" className="reopen-notice__ack" data-reopen-ack title="Clear what is only news; anything that ended stays until it is dealt with" {...shellControl(model.acknowledge)}>
          Got it
        </button>
      )}
    </aside>
  )
}

/**
 * M872 (FB1). "REPORT THIS": the crash, as a draft issue the person sends
 * themselves. Two steps on purpose: the first asks main for the draft and
 * SHOWS how many records go and how many secrets were replaced, with the body
 * one click away; only the second opens anything, through the one `link:open`
 * door. A count shown after the browser opened would be a receipt, not a
 * choice.
 */
type CrashReportState =
  | { kind: 'idle' }
  | { kind: 'asking' }
  | { kind: 'ready'; draft: CrashReportDraft }
  | { kind: 'opened'; note: string }
  | { kind: 'failed'; reason: string }

interface CrashReportModel {
  state: CrashReportState
  ask: () => void
  open: () => void
  cancel: () => void
}

function useCrashReport(): CrashReportModel {
  const [state, setState] = useState<CrashReportState>({ kind: 'idle' })
  const ask = (): void => {
    const door = window.canvas?.session?.crashReport
    if (typeof door !== 'function') { setState({ kind: 'failed', reason: 'this build cannot prepare a crash report' }); return }
    setState({ kind: 'asking' })
    door().then(
      (draft) => setState({ kind: 'ready', draft }),
      () => setState({ kind: 'failed', reason: 'the crash records could not be read' })
    )
  }
  const open = (): void => {
    if (state.kind !== 'ready') return
    const { url } = state.draft
    void window.canvas.links.open({ panelId: 'canvas', target: url }).then(
      (r) => setState(r.kind === 'refused'
        ? { kind: 'failed', reason: r.reason ?? 'that link could not be opened' }
        : { kind: 'opened', note: 'The draft is open in your browser. Nothing was sent; submit it there, or close the tab.' }),
      () => setState({ kind: 'failed', reason: 'that link could not be opened' })
    )
  }
  return { state, ask, open, cancel: () => setState({ kind: 'idle' }) }
}

function CrashReportPreview({ report }: { report: CrashReportModel }): JSX.Element | null {
  const { state } = report
  if (state.kind === 'idle' || state.kind === 'asking') return null
  if (state.kind === 'opened') return <p className="reopen-notice__report-note" data-reopen-report-opened>{state.note}</p>
  if (state.kind === 'failed') return <p className="reopen-notice__report-note" data-reopen-report-failed>Could not prepare the report: {state.reason}.</p>
  return (
    <div className="reopen-notice__report" data-reopen-report-preview>
      <p className="reopen-notice__report-count" data-reopen-report-count data-redacted={state.draft.redacted}>{crashReportSentence(state.draft)}</p>
      <details className="reopen-notice__report-body">
        <summary>What is in it</summary>
        <pre data-reopen-report-body>{state.draft.body}</pre>
      </details>
      <span className="reopen-notice__verbs">
        <button type="button" className="rail-row__verb" data-reopen-report-open title="Open the draft on GitHub in your browser" {...shellControl(report.open)}>open the draft</button>
        <button type="button" className="rail-row__verb" data-reopen-report-cancel title="Close this without opening anything" {...shellControl(report.cancel)}>not now</button>
      </span>
    </div>
  )
}
