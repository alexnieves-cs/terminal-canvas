import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type RefObject } from 'react'
import type { CheckRecord } from '@shared/check-evidence'
import { movementLine, readingOrder, type MovementAgent } from '@shared/movement/state'
import type { ReviewHandoff } from '@shared/review-readiness'
import type { RunRow } from '@shared/run-ledger'
import type { PersistedWorkItem } from '@shared/work-items'
import { Asks, TaskDecision, type AskDoors } from '@renderer/decisions/DecisionDetail'
import { decisionRows, type DecisionRow } from '@renderer/decisions/decisions-model'
import { useLedgerRows, useReceipt } from '@renderer/decisions/useReceipt'
import { isChatPanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import type { PanelStatus } from '@renderer/session/panel-session'
import type { QueueDecision, TaskGroup } from '@renderer/shell/task-queue'
import { FIELD_SELECTOR, OVERLAY_SELECTOR } from '@renderer/world/world-select'
import { getJournal, setReplayAt, subscribeJournal } from '@renderer/world/agent-world-store'
import { setTurned } from './turn-toggle'
import { useCrew, type Crew } from './useCrew'

/**
 * M921. What a person does on the back of the window: read who is on the
 * plate, answer an ask, accept a finished task, open a terminal. Plain DOM, no
 * three.js, because it is also the WHOLE back on a machine with no WebGL
 * (`MovementFlat`).
 *
 * It owns no verb. An ask is answered by Decisions' own `Asks`, a finished task
 * is accepted or sent back by its own `TaskDecision`, through the same doors
 * that page is handed, so the two can not come to disagree about what Accept
 * does.
 */
export interface MovementBackProps extends AskDoors {
  on: boolean
  workspaceId: string
  workspaceName: string
  panels: readonly Panel[]
  workItems: readonly PersistedWorkItem[]
  groups: readonly TaskGroup[]
  membersOf(item: PersistedWorkItem): readonly string[]
  stepsOf(itemId: string): readonly { id: string; tone: string }[]
  handoffOf(itemId: string): ReviewHandoff | undefined
  contextFor(itemId: string): ReviewTaskContext | undefined
  statusOf(id: string): PanelStatus | undefined
  dormantIds: ReadonlySet<string>
  teammateNameOf(id: string): string | undefined
  onOpenTask(itemId: string): void
  onStartWork(itemId: string): void
}

/** The ledger is read again this often while the back shows, so a check that finishes lights its lamp. */
const REREAD_MS = 10_000
/** A press meant for the last ask must not answer the next (DecisionsHost's rule). */
const SETTLE_MS = 500

export interface Back {
  crew: Crew
  /** Who is asking or failing first, then the rest. */
  order: MovementAgent[]
  picked: MovementAgent | null
  pick(id: string | null): void
  asksOf(id: string): QueueDecision[]
  /** The checks each task's lane has on record, read by `TaskChecks`. */
  readers: JSX.Element[]
  ledger: RunRow[] | null
  token: number
  refresh(): void
  said: string | null
  say(sentence: string | null): void
  primary: RefObject<(() => void) | null>
}

const concerns = (d: QueueDecision, id: string): boolean =>
  (d.kind === 'permission' || d.kind === 'question' || d.kind === 'cap' || d.kind === 'lost') &&
  (d.inbox !== undefined ? d.inbox.panelId === id || d.inbox.members.some((m) => m.panelId === id) : d.evidence.kind !== 'review' && d.evidence.panelId === id)

export function useBack(p: MovementBackProps): Back {
  const { on, panels, workItems, groups } = p
  const [token, setToken] = useState(0)
  const refresh = useCallback(() => setToken((n) => n + 1), [])
  useEffect(() => {
    if (!on) return
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, REREAD_MS)
    return () => window.clearInterval(timer)
  }, [on, refresh])
  const ledger = useLedgerRows(useMemo(() => panels.filter(isTerminalPanel).map((q) => q.rect.id), [panels]), token)
  const [checks, setChecks] = useState<ReadonlyMap<string, readonly CheckRecord[] | null>>(new Map())
  // By CONTENT: the task's context is built afresh per render, so an identity test here would re-render for ever.
  const onRead = useCallback((id: string, read: readonly CheckRecord[] | null) => setChecks((m) => (JSON.stringify(m.get(id)) === JSON.stringify(read) ? m : new Map(m).set(id, read))), [])
  const checksOf = useCallback((id: string) => checks.get(id) ?? null, [checks])
  const crew = useCrew({
    on, panels, workItems, checksOf, membersOf: p.membersOf, stepsOf: p.stepsOf, statusOf: p.statusOf, dormantIds: p.dormantIds, teammateNameOf: p.teammateNameOf
  })
  const order = useMemo(() => readingOrder(crew.agents), [crew.agents])
  const [pickedId, setPicked] = useState<string | null>(null)
  const [said, say] = useState<string | null>(null)
  const pick = useCallback((id: string | null) => { setPicked(id); say(null) }, [])
  const primary = useRef<(() => void) | null>(null)
  const onTask = new Set(crew.agents.flatMap((a) => (a.task === undefined ? [] : [a.task.id])))
  const readers = workItems.filter((w) => onTask.has(w.id)).map((item) => (
    <TaskChecks key={item.id} item={item} handoff={p.handoffOf(item.id)} context={p.contextFor(item.id)} memberIds={p.membersOf(item)} panels={panels} rows={ledger} token={token} onRead={onRead} />
  ))
  return {
    crew, order, picked: crew.agents.find((a) => a.id === pickedId) ?? null, pick, readers, ledger, token, refresh, said, say, primary,
    asksOf: (id) => groups.flatMap((g) => g.decisions).filter((d) => concerns(d, id))
  }
}

/** A hook per task, so a component per task: it draws nothing and hands up what the receipt would be judged on. */
function TaskChecks({ item, onRead, ...read }: { item: PersistedWorkItem; handoff: ReviewHandoff | undefined; context: ReviewTaskContext | undefined; memberIds: readonly string[]; panels: readonly Panel[]; rows: RunRow[] | null; token: number; onRead(id: string, checks: readonly CheckRecord[] | null): void }): null {
  const { checks } = useReceipt({ item, ...read, onRefresh: nothing, withFiles: false })
  useEffect(() => onRead(item.id, checks), [item.id, checks, onRead])
  return null
}
const nothing = (): void => undefined

/** Escape goes one step at a time, and ⌘↵ is the ask on screen. */
export function useBackKeys({ on, back, onEscape }: { on: boolean; back: Back; onEscape?: () => boolean }): void {
  const ask = back.picked === null ? '' : `${back.picked.id}|${back.asksOf(back.picked.id)[0]?.key ?? ''}`
  const shown = useRef({ ask, at: 0 })
  if (shown.current.ask !== ask) shown.current = { ask, at: Date.now() }
  const live = useRef({ back, onEscape })
  live.current = { back, onEscape }
  useEffect(() => {
    if (!on) return
    const onKey = (e: KeyboardEvent): void => {
      const { back: b, onEscape: first } = live.current
      const own = (): void => { e.preventDefault(); e.stopPropagation() }
      const field = e.target instanceof HTMLElement && e.target.matches(FIELD_SELECTOR) && !(e.target instanceof HTMLInputElement && e.target.type === 'range')
      if (e.key === 'Enter' && e.metaKey && !e.shiftKey && !e.altKey && !e.ctrlKey && !field) {
        own()
        if (!e.repeat && Date.now() - shown.current.at >= SETTLE_MS) b.primary.current?.()
        return
      }
      if (e.key !== 'Escape' || e.isComposing || document.querySelector(OVERLAY_SELECTOR) !== null) return
      own()
      if (field) (e.target as HTMLElement).blur()
      else if (first?.() === true) return
      else if (b.picked !== null) b.pick(null)
      else setTurned(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [on])
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

export function headline({ agents, accepted, past }: Crew): string {
  if (agents.length === 0) return 'No agents in this workspace yet'
  const working = agents.filter((a) => a.tone === 'working' || a.tone === 'starting').length
  const asking = agents.filter((a) => a.tone === 'needs-you').length
  const parts = [asking > 0 ? `${asking} ${past === null ? (asking === 1 ? 'needs' : 'need') : 'needed'} you` : '', working > 0 ? `${working} working` : '', accepted > 0 ? `${count(accepted, 'task')} accepted` : '']
  return parts.filter((x) => x !== '').join(', ') || `${count(agents.length, 'agent')}, none working`
}

/** Everyone, in words: what the plate shows and nothing it does not. */
export function CrewList({ back, onPick, note }: { back: Back; onPick(id: string): void; note?: string | undefined }): JSX.Element {
  const names = new Map(back.crew.agents.map((a) => [a.id, a.name]))
  return (
    <nav className="mv__list" aria-label="Agents" data-movement-list>
      {note !== undefined && <p className="mv__list-note">{note}</p>}
      <ul>
        {back.order.map((a) => (
          <li key={a.id}>
            <button type="button" className="mv__row" data-movement-row={a.id} data-tone={a.tone} aria-current={back.picked?.id === a.id || undefined} onClick={() => onPick(a.id)}>
              <span className="decide__dot" aria-hidden="true" />
              <span className="mv__row-name">{a.name}</span>
              <span className="mv__row-line">{movementLine(a, (id) => names.get(id))}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function fallbackRow(item: PersistedWorkItem): DecisionRow {
  return { key: `task:${item.id}`, section: item.merged === undefined ? 'busy' : 'accepted', title: item.title, line: '', tone: 'idle', itemId: item.id, asks: [], since: item.updatedAt }
}

export function AgentCard({ p, back, agent: a, extra }: { p: MovementBackProps; back: Back; agent: MovementAgent; extra?: JSX.Element | undefined }): JSX.Element {
  const { crew } = back
  const root = useRef<HTMLElement>(null)
  useEffect(() => { root.current?.focus({ preventScroll: true }) }, [a.id])
  const panel = p.panels.find((q) => q.rect.id === a.id)
  const item = a.task === undefined ? undefined : p.workItems.find((w) => w.id === a.task?.id)
  const asks = back.asksOf(a.id)
  const rows = useMemo(() => decisionRows({ groups: p.groups, workItems: p.workItems, handoffOf: p.handoffOf }), [p.groups, p.workItems, p.handoffOf])
  const row = item === undefined ? undefined : { ...(rows.find((r) => r.itemId === item.id) ?? fallbackRow(item)), asks }
  const doors: AskDoors = { onAnswer: p.onAnswer, onReply: p.onReply, canReply: p.canReply, onOpenPanel: p.onOpenPanel, onDismiss: p.onDismiss }
  const line = movementLine(a, (id) => crew.agents.find((q) => q.id === id)?.name)
  return (
    <aside ref={root} className="mv__card" tabIndex={-1} aria-label={a.name} data-movement-card={a.id}>
      <header className="mv__card-head">
        <div className="mv__card-who">
          <h2 className="mv__card-name">{a.name}</h2>
          <p className="mv__card-line" data-tone={a.tone}><span className="decide__dot" aria-hidden="true" />{line}</p>
        </div>
        <button type="button" className="mv__close" aria-label="Close" onClick={() => back.pick(null)}><span aria-hidden="true">✕</span></button>
        <div className="mv__card-doors">
          <button type="button" className="decide__button" data-movement-open onClick={() => p.onOpenPanel(a.id)}>{panel !== undefined && isChatPanel(panel) ? 'Open the conversation' : 'Open the terminal'}</button>
          {extra}
        </div>
      </header>
      {crew.past !== null
        ? <p className="mv__card-note">This is what was recorded then. Plan steps, context and checks keep no history, so they are not shown.</p>
        : item !== undefined && row !== undefined
          ? <TaskDecision key={item.id} row={row} item={item} handoff={p.handoffOf(item.id)} context={p.contextFor(item.id)} memberIds={p.membersOf(item)} panels={p.panels} doors={doors} primary={back.primary}
              rows={back.ledger} token={back.token} onRefresh={back.refresh} onOpenTask={p.onOpenTask} onStartWork={p.onStartWork} onDecided={nothing} onSettled={back.say} />
          : <div className="mv__card-body">
              {asks.length > 0
                ? <Asks asks={asks} doors={doors} onDecided={nothing} primary={back.primary} />
                : <p className="mv__card-note">It is not on a task, so there is no receipt to accept.</p>}
            </div>}
      {back.said !== null && <p className="mv__card-note" role="status">{back.said}</p>}
    </aside>
  )
}

const HOUR = 3_600_000
/** One key press, and the nearest to now that is not now. */
export const WIND_STEP = 5000
const clock = (t: number): string => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** M922. How far the crown can wind: the last hour, or as much of it as the feed recorded. */
export function useWindRange(on: boolean): number {
  const [span, setSpan] = useState(0)
  useEffect(() => {
    if (!on) return
    const read = (): void => { const first = getJournal()[0]?.at; setSpan(first === undefined ? 0 : Math.min(HOUR, Math.max(0, Math.floor((Date.now() - first) / WIND_STEP) * WIND_STEP))) }
    read()
    const off = subscribeJournal(read)
    return () => { off(); setReplayAt(null) }
  }, [on])
  return span
}

export function Rewind({ past, span, onWind }: { past: number | null; span: number; onWind(ago: number): void }): JSX.Element {
  const ago = past === null ? 0 : Math.min(span, Math.max(0, Date.now() - past))
  const minutes = Math.round(ago / 60_000)
  const words = past === null ? 'Now' : `${clock(past)}, ${minutes < 1 ? 'less than a minute' : count(minutes, 'minute')} ago`
  return (
    <div className="mv__wind" data-movement-wind={past === null ? 'now' : 'past'}>
      <label className="mv__wind-label" htmlFor="mv-wind">Wind back</label>
      <input id="mv-wind" type="range" min={-Math.max(WIND_STEP, span)} max={0} step={WIND_STEP} value={-Math.round(ago / WIND_STEP) * WIND_STEP} disabled={span < WIND_STEP} aria-valuetext={words}
        onChange={(e) => onWind(-Number(e.target.value))} />
      <span className="mv__wind-at" role="status">{span < WIND_STEP ? 'Nothing recorded yet' : words}</span>
      {past !== null && <button type="button" className="decide__button" onClick={() => onWind(0)}>Back to now</button>}
    </div>
  )
}

/** Winding to within half a step of now IS now: a replay a moment old would quietly hide what just happened. */
export function windTo(ago: number): void {
  setReplayAt(ago < WIND_STEP / 2 ? null : Date.now() - ago)
}

/** The back with no WebGL: the same crew, the same card, the same doors, as a page. */
export function MovementFlat(p: MovementBackProps): JSX.Element {
  const back = useBack(p)
  const span = useWindRange(p.on)
  useBackKeys({ on: p.on, back })
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { root.current?.focus({ preventScroll: true }) }, [])
  return (
    <div ref={root} className="mv__flat" tabIndex={-1} role="region" aria-label="The back of the window">
      {back.readers}
      <header className="mv__bar">
        <div className="mv__bar-title"><h1>{p.workspaceName}</h1><p role="status">{headline(back.crew)}</p></div>
        <button type="button" className="decide__button" data-movement-back onClick={() => setTurned(false)}>Turn back</button>
      </header>
      <div className="mv__flat-body">
        <CrewList back={back} onPick={back.pick} note="This computer cannot draw the watch, so here is everything it would show." />
        {back.picked !== null && <AgentCard p={p} back={back} agent={back.picked} />}
      </div>
      <Rewind past={back.crew.past} span={span} onWind={windTo} />
    </div>
  )
}
