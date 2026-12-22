import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { PersistedWorkItem } from '@shared/work-items'
import { useByRule } from '@renderer/rules/RuleNote'
import type { RunRow } from '@shared/run-ledger'
import type { ReviewHandoff } from '@shared/review-readiness'
import { isTerminalPanel, type Panel } from '@renderer/panels/panels'
import type { TaskGroup } from '@renderer/shell/task-queue'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { formatAgo } from '@renderer/shell/format-ago'
import { Asks, TaskDecision, type AskDoors } from './DecisionDetail'
import { useLedgerRows, useReceipt } from './useReceipt'
import { DECIDING, SECTION_WORDS, decisionRows, decisionsHeadline, nextDecision, pickedRow, stepRow, verdictWords, type DecisionRow } from './decisions-model'

/**
 * M911. DECISIONS, the app's home: one list of what waits on the person, and
 * beside it the one thing being decided, with everything it takes to decide
 * it. Nothing here answers by a door of its own: an ask goes through
 * `answerApproval`, a change through `lane.merge`, a message through the
 * review's follow-up.
 *
 *   ⌘↵   the default for what is on screen: allow this once, or accept (which
 *        shows the plan first; pressed again, it confirms the plan).
 *   ⌘]   the next decision.   ↑ ↓   move through the list.
 *
 * THE KEY NEVER ANSWERS WHAT WAS NOT READ. An ask that has just replaced
 * another under the person's hand is ignored for `SETTLE_MS`, because a press
 * meant for the last one must not allow the next.
 *
 * Keys are taken in the CAPTURE phase while the page is up, so the canvas's own
 * ⌘↵ and ⌘] do not fire under it (the rule `CommandHost` set).
 */
const SETTLE_MS = 500

export interface DecisionsHostProps extends AskDoors {
  panels: readonly Panel[]
  workItems: readonly PersistedWorkItem[]
  groups: readonly TaskGroup[]
  handoffOf(itemId: string): ReviewHandoff | undefined
  contextFor(itemId: string): ReviewTaskContext | undefined
  membersOf(item: PersistedWorkItem): readonly string[]
  onOpenTask(itemId: string): void
  onStartWork(itemId: string): void
  onNewTask(): void
  onNewGoal(): void
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  // A terminal's hidden textarea is not typing on THIS page: the page covers it.
  if (target.classList.contains('xterm-helper-textarea')) return false
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'
}

export function DecisionsHost(p: DecisionsHostProps): JSX.Element {
  const { groups, workItems, handoffOf } = p
  const rows = useMemo(() => decisionRows({ groups, workItems, handoffOf }), [groups, workItems, handoffOf])
  const [picked, setPicked] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const row = pickedRow(rows, picked)
  const primary = useRef<(() => void) | null>(null)
  const root = useRef<HTMLElement>(null)

  // The row on screen is PINNED once shown: a new ask arriving above it must
  // not swap the page under the person reading it.
  const rowKey = row?.key ?? null
  useEffect(() => { if (rowKey !== picked) setPicked(rowKey) }, [rowKey, picked])
  const ask = row?.asks[0]?.key ?? ''
  const shown = useRef({ what: '', at: 0 })
  const what = `${rowKey ?? ''}|${ask}`
  if (shown.current.what !== what) shown.current = { what, at: Date.now() }

  const advance = (): void => setPicked((cur) => nextDecision(rows, cur ?? rowKey) ?? cur)
  const settled = (sentence: string): void => { setSaid(sentence); advance() }
  const live = useRef({ rows, rowKey })
  live.current = { rows, rowKey }

  useEffect(() => { root.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    if (rowKey !== null) root.current?.querySelector(`[data-decision-row="${CSS.escape(rowKey)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [rowKey])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTyping(e.target)) return
      const cmd = e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey
      const own = (): void => { e.preventDefault(); e.stopPropagation() }
      if (cmd && e.key === 'Enter') {
        own()
        if (e.repeat || Date.now() - shown.current.at < SETTLE_MS) return
        primary.current?.()
        return
      }
      if (cmd && e.code === 'BracketRight') {
        own()
        const next = nextDecision(live.current.rows, live.current.rowKey)
        if (next !== null) setPicked(next)
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const onPage = e.target === document.body || (e.target instanceof Node && root.current?.contains(e.target) === true)
      // A diff or a log being read keeps the arrows: they scroll it.
      if (!onPage || (e.target instanceof HTMLElement && e.target.closest('pre, summary') !== null)) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        own()
        const next = stepRow(live.current.rows, live.current.rowKey, e.key === 'ArrowDown' ? 1 : -1)
        if (next !== null) setPicked(next)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const item = row?.itemId == null ? undefined : workItems.find((w) => w.id === row.itemId)
  const sections = [...new Set(rows.map((r) => r.section))]
  const [token, setToken] = useState(0)
  const refresh = useCallback((): void => setToken((n) => n + 1), [])
  const reads: Reads = { ledger: useLedgerRows(p.panels.filter(isTerminalPanel).map((q) => q.rect.id), token), token, refresh }
  const line = (r: DecisionRow): JSX.Element => {
    const press = (): void => { setPicked(r.key); setSaid(null) }
    const task = r.section === 'ready' ? workItems.find((w) => w.id === r.itemId) : undefined
    return task === undefined
      ? <Row key={r.key} row={r} on={rowKey === r.key} onPick={press} item={workItems.find((w) => w.id === r.itemId)} />
      : <ReadyRow key={r.key} row={r} on={rowKey === r.key} onPick={press} item={task} page={p} reads={reads} />
  }
  const doors: AskDoors = { onAnswer: p.onAnswer, onReply: p.onReply, canReply: p.canReply, onOpenPanel: p.onOpenPanel, onDismiss: p.onDismiss }

  return (
    <section ref={root} className="decisions" data-decisions-host aria-label="Decisions" tabIndex={-1}>
      <div className="decisions__side">
        <header className="decisions__head">
          <h1 className="decisions__title">Decisions</h1>
          <p className="decisions__lead" data-decisions-headline>{decisionsHeadline(rows)}</p>
          {said !== null && <p className="decisions__said" role="status" data-decisions-said>{said}</p>}
        </header>
        <nav className="decisions__list" aria-label="Decisions">
          {sections.map((s) => (
            <section key={s} className="decisions__section" data-decisions-section={s} aria-label={SECTION_WORDS[s]}>
              <h2 className="decisions__section-name">{SECTION_WORDS[s]}</h2>
              {rows.filter((r) => r.section === s).map(line)}
            </section>
          ))}
        </nav>
      </div>
      {row === null ? (
        <div className="decisions__empty" data-decisions-empty>
          <h2>Say what you want done</h2>
          <p>A team of agents does the work on its own copy of your code. What needs you comes back here, and nothing reaches your branch until you accept it.</p>
          <div className="decide__row">
            <button type="button" className="decide__button decide__button--primary" onClick={p.onNewGoal}>Describe a goal</button>
            <button type="button" className="decide__button" onClick={p.onNewTask}>Start one task</button>
          </div>
        </div>
      ) : item === undefined ? (
        <article className="decide" data-decision={row.key} aria-label={row.title}>
          <div className="decide__scroll">
            <header className="decide__head">
              <h2 className="decide__title">{row.title}</h2>
              <p className="decide__verdict" data-tone="needs-you"><span className="decide__dot" aria-hidden="true" />Stopped until you answer</p>
            </header>
            <Asks asks={row.asks} doors={doors} onDecided={advance} primary={primary} />
          </div>
        </article>
      ) : (
        // One instance per task: an armed plan or a half-written message never crosses tasks.
        <TaskDecision key={item.id} row={row} item={item} handoff={handoffOf(item.id)} context={p.contextFor(item.id)} memberIds={p.membersOf(item)} panels={p.panels}
          doors={doors} primary={primary} rows={reads.ledger} token={token} onRefresh={refresh} onOpenTask={p.onOpenTask} onStartWork={p.onStartWork} onDecided={advance} onSettled={settled} />
      )}
    </section>
  )
}

interface Reads { ledger: RunRow[] | null; token: number; refresh: () => void }

function Row({ row: r, on, onPick, item }: { row: DecisionRow; on: boolean; onPick: () => void; item?: PersistedWorkItem | undefined }): JSX.Element {
  const byRule = useByRule(item)
  const deciding = DECIDING.includes(r.section)
  return (
    <button type="button" className="decisions__row" data-decision-row={r.key} data-tone={r.tone} data-quiet={deciding ? undefined : 'true'} aria-current={on || undefined} onClick={onPick}>
      <span className="decide__dot" aria-hidden="true" />
      <span className="decisions__row-title">{r.title}</span>
      {r.since > 0 && deciding && <span className="decisions__row-age">{formatAgo(r.since)}</span>}
      <span className="decisions__row-line">{r.line}{byRule && ', by your rule'}</span>
    </button>
  )
}

/** A finished task wears its RECEIPT's verdict, so a failed check is seen in the list and never sits under a green dot. */
function ReadyRow({ row, on, onPick, item, page, reads }: { row: DecisionRow; on: boolean; onPick: () => void; item: PersistedWorkItem; page: DecisionsHostProps; reads: Reads }): JSX.Element {
  const { receipt } = useReceipt({ item, handoff: page.handoffOf(item.id), context: page.contextFor(item.id), memberIds: page.membersOf(item), panels: page.panels, rows: reads.ledger, token: reads.token, onRefresh: reads.refresh, withFiles: false })
  const v = verdictWords(receipt)
  return <Row row={{ ...row, tone: v.tone, line: `${v.word} · ${row.line}` }} on={on} onPick={onPick} />
}
