import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { LANES, LANE_WORDS, deckOrder, deckWords, nextAsk, answerTarget, type Lane, type Lanes } from '@shared/studio/command-lanes'
import type { AttentionItem } from '@shared/redesign-contracts'
import { useSessionBoard } from '@renderer/sessions/sessions-live'
import { engineLabel, folderName } from '@renderer/sessions/sessions-model'
import { useAttentionQueue } from '@renderer/session/useAttentionQueue'
import { useAttentionCensus } from '@renderer/canvas/command-pill'
import { getAgentAsk, getAgentSince, getAgentState, onAgentAsk, onAgentTransition } from '@renderer/session/agent-state-store'
import { getLiveSession } from '@renderer/session/live-session-store'
import { incomingHandoffs } from '@renderer/canvas/handoff-rules'
import { isChatPanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'
import { TONE_NEEDS_YOU, TONE_WORKING, type Tone } from '@renderer/panels/panel-state'
import { panelName } from '@renderer/palette/panel-name'
import { reviewGroups } from '@renderer/review/ReviewHost'
import type { TaskGroup } from '@renderer/shell/task-queue'
import {
  COMMAND_KEYS, COMMAND_WORDS, commandCards, commandLanes, defaultAction,
  type CommandAction, type CommandApproval, type CommandCard, type CommandReads, type CommandReview, type CommandSession
} from './command-model'

/**
 * M704. The Command page: every agent in four lanes by what it needs from
 * you, and keys to get through the asks without leaving the page.
 *
 *   ⌘↵   answer the ask in focus with its default choice (the oldest ask when
 *        focus is elsewhere). An approval's default is Allow once; a
 *        high-risk one's is Open; a terminal's is Open, which goes to its
 *        panel and focuses it, because a terminal is answered in itself.
 *   ⌘]   the next ask, wrapping.
 *   Space   peek at the card in focus.
 *   ↑ ↓  move through the cards, lane by lane.
 *
 * Every word on a card comes from `deckWords`; the page's own words are
 * `COMMAND_WORDS` and `LANE_WORDS`. Nothing here reads spend, tokens or a
 * terminal's text (verify:app-command).
 *
 * The keys are taken in the CAPTURE phase while the page is mounted, so the
 * canvas's own ⌘↵ (step in) and ⌘] (camera forward) do not also fire under
 * a page that covers the canvas.
 */

export interface CommandHostProps {
  panels: readonly Panel[]
  approvals: readonly CommandApproval[]
  groups: readonly TaskGroup[]
  /** Answer a chat's pending approval ONCE. There is no scope argument. */
  onAnswer: (panelId: string, requestId: string, allow: boolean) => void
  /** Go to a panel on the canvas and focus it. */
  onOpenPanel: (panelId: string) => void
  onOpenTask: (itemId: string, side: 'review' | 'checks') => void
  /** M835. The empty page's one verb, Review's empty page's door. Optional: an older caller draws the sentence alone. */
  onNewTask?: () => void
}

function sessionsFrom(facts: ReturnType<typeof useSessionBoard>['facts'], panels: readonly Panel[]): CommandSession[] {
  const out: CommandSession[] = facts.map((f) => ({ id: f.id, kind: f.kind, name: f.name, agent: f.agent, folder: f.folder, shell: f.shell, taskId: f.taskId, taskTitle: f.taskTitle }))
  // The board reads the SAVED canvas once at mount; a session started since
  // is still on the live canvas, so it is read from there rather than missed.
  const known = new Set(out.map((s) => s.id))
  for (const p of panels) {
    const id = p.rect.id
    if (known.has(id)) continue
    if (isTerminalPanel(p)) {
      const shell = p.spec.agent === undefined
      out.push({ id, kind: 'terminal', name: panelName(p), agent: engineLabel(p.spec.agent, shell), folder: folderName(p.spec.cwd), shell, taskId: null, taskTitle: null })
    } else if (isChatPanel(p)) {
      out.push({ id, kind: 'chat', name: panelName(p), agent: engineLabel(p.chat.backend ?? 'claude', false), folder: folderName(p.chat.cwd ?? ''), shell: false, taskId: null, taskTitle: null })
    }
  }
  return out
}

/** The review queue's rows (the same filter Review uses), in the model's shape. */
function reviewsFrom(groups: readonly TaskGroup[]): CommandReview[] {
  const out: CommandReview[] = []
  for (const g of reviewGroups(groups)) {
    if (g.itemId === null) continue
    const verdict = g.decisions.find((d) => d.kind === 'review')?.verdict
    out.push({ itemId: g.itemId, title: g.title, severity: g.severity, oldest: g.oldest, ...(verdict === undefined ? {} : { verdict }) })
  }
  return out
}

function markOf(card: CommandCard): 'claude' | 'codex' | 'shell' | 'other' {
  const a = card.agent.toLowerCase()
  if (a === 'claude' || a === 'claude-code') return 'claude'
  if (a === 'codex') return 'codex'
  if (a === 'shell') return 'shell'
  return 'other'
}

/** Each lane's edge, in panel-state's own tones (the [data-tone] rules colour them). */
const LANE_TONE: Record<Lane, Tone> = { needs: TONE_NEEDS_YOU, review: 'done', working: TONE_WORKING, queued: 'idle' }

function toneOf(card: CommandCard, lane: Lane): Tone {
  if (lane === 'review' && card.review?.checks === 'red') return 'exited'
  return LANE_TONE[lane]
}

function defaultIndex(card: CommandCard): number {
  return card.ask?.primary ?? (card.ask === undefined ? -1 : card.ask.choices.length - 1)
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  // A terminal's hidden textarea is not typing on THIS page: the page covers it.
  if (target.classList.contains('xterm-helper-textarea')) return false
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT'
}

export function CommandHost(p: CommandHostProps): JSX.Element {
  const board = useSessionBoard(false)
  const attention: readonly AttentionItem[] = useAttentionQueue(useAttentionCensus())
  const [tick, setTick] = useState(0)
  const [focus, setFocus] = useState<string | null>(null)
  const [peek, setPeek] = useState(false)
  const seen = useRef(new Map<string, number>())
  const rootRef = useRef<HTMLElement>(null)

  // A second question while a panel already waits changes no state, so the
  // ask fan-out is read too; the minute clock keeps the ages honest.
  useEffect(() => {
    const bump = (): void => setTick((n) => n + 1)
    const offAsk = onAgentAsk(bump)
    const offState = onAgentTransition(bump)
    const timer = window.setInterval(bump, 30_000)
    return () => { offAsk(); offState(); window.clearInterval(timer) }
  }, [])

  const sessions = useMemo(() => sessionsFrom(board.facts, p.panels), [board.facts, p.panels])
  const cards = useMemo(() => {
    void tick
    const reads: CommandReads = {
      state: getAgentState,
      ask: getAgentAsk,
      since: getAgentSince,
      command: (id) => getLiveSession(id)?.currentCommand ?? '',
      incoming: (id) => incomingHandoffs(p.panels, id),
      seen: (key) => {
        const at = seen.current.get(key)
        if (at !== undefined) return at
        const now = Date.now()
        seen.current.set(key, now)
        return now
      }
    }
    return commandCards({ sessions, attention, approvals: p.approvals, reviews: reviewsFrom(p.groups), reads })
  }, [sessions, attention, p.approvals, p.groups, p.panels, tick])
  const lanes = useMemo(() => commandLanes(cards), [cards])
  const order = deckOrder(lanes) as CommandCard[]
  const focused = order.find((c) => c.id === focus) ?? (lanes.needs[0] as CommandCard | undefined) ?? order[0] ?? null
  const keyTarget = answerTarget(lanes, focused?.id ?? null)?.id ?? null
  const now = Date.now()

  const run = (action: CommandAction | null | undefined): void => {
    if (action == null) return
    if (action.kind === 'approval') p.onAnswer(action.panelId, action.requestId, action.allow)
    else if (action.kind === 'open') p.onOpenPanel(action.panelId)
    else p.onOpenTask(action.itemId, action.side)
  }
  const choose = (card: CommandCard, choice: string): void => {
    run(card.actions[choice])
    // Focus moves on to the next ask, as ⌘↵ does.
    const next = nextAsk(lanes, card.id)
    setFocus(next !== null && next !== card.id ? next : null)
  }

  // The latest picture for the one key listener, which installs once.
  const live = useRef<{ lanes: Lanes; order: CommandCard[]; focused: CommandCard | null }>({ lanes, order, focused })
  live.current = { lanes, order, focused }
  const runRef = useRef(run)
  runRef.current = run

  useEffect(() => { rootRef.current?.focus({ preventScroll: true }) }, [])
  // The card in focus stays in view as ⌘] and the arrows move it.
  const focusedId = focused?.id ?? null
  useEffect(() => {
    if (focusedId === null) return
    rootRef.current?.querySelector(`[data-command-card="${CSS.escape(focusedId)}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [focusedId])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (isTyping(event.target)) return
      const { lanes: l, order: o, focused: f } = live.current
      const cmd = event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey
      if (cmd && event.key === 'Enter') {
        event.preventDefault()
        event.stopPropagation()
        if (event.repeat) return
        const target = answerTarget(l, f?.id ?? null)
        runRef.current(defaultAction(l, f?.id ?? null))
        if (target !== null) {
          const next = nextAsk(l, target.id)
          setFocus(next !== null && next !== target.id ? next : null)
        }
        return
      }
      if (cmd && event.code === 'BracketRight') {
        event.preventDefault()
        event.stopPropagation()
        const next = nextAsk(l, f?.id ?? null)
        if (next !== null) setFocus(next)
        return
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // Bare keys are the page's only while the keyboard is on the page (or
      // nowhere): the top bar and the rail keep their own arrows and Space.
      const root = rootRef.current
      const onPage = event.target === document.body || (root !== null && event.target instanceof Node && root.contains(event.target))
      if (!onPage) return
      // A real button keeps Space and Enter: they press it.
      const onButton = event.target instanceof HTMLElement && event.target.closest('button, a, select') !== null
      if (event.code === 'Space' && !event.shiftKey && !onButton) {
        event.preventDefault()
        event.stopPropagation()
        if (!event.repeat) setPeek((open) => !open)
        return
      }
      if (event.key === 'Escape' && !onButton) {
        setPeek((open) => {
          if (open) { event.preventDefault(); event.stopPropagation() }
          return false
        })
        return
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        if (o.length === 0) return
        const i = f === null ? -1 : o.findIndex((c) => c.id === f.id)
        const n = o[Math.min(o.length - 1, Math.max(0, i + (event.key === 'ArrowDown' ? 1 : -1)))]
        if (n !== undefined) setFocus(n.id)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <section ref={rootRef} className="command-host" data-command-host aria-label={COMMAND_WORDS.title} tabIndex={-1}>
      {/* M746. The ⌘↵ hint rides ONE card, the one the key would answer
          (the focused ask, else the oldest). On every card it promised three
          different answers from one key. */}
      <header className="command-host__bar">
        <h2 className="command-host__title">{COMMAND_WORDS.title}</h2>
        <p className="command-host__lead">{COMMAND_WORDS.lead}</p>
      </header>
      <div className="command-host__body">
        {order.length === 0
          ? (
            <div className="command-host__none">
              <p className="command-host__empty" data-command-empty>{COMMAND_WORDS.empty}</p>
              {p.onNewTask !== undefined && <button type="button" className="pf__verb pf__verb--word" aria-label={COMMAND_WORDS.newTask} data-command-new onClick={p.onNewTask}>{COMMAND_WORDS.newTask}</button>}
            </div>
          )
          : (
            <div className="command-host__lanes">
              {LANES.map((lane) => (
                <section key={lane} className="command-lane" data-command-lane={lane} aria-label={LANE_WORDS[lane]}>
                  <h3 className="command-lane__head" data-needs={lane === 'needs' && lanes.needs.length > 0 ? 'true' : undefined}>
                    <span>{LANE_WORDS[lane]}</span><span className="command-lane__count">{lanes[lane].length}</span>
                  </h3>
                  {lanes[lane].length === 0 && <p className="command-lane__none">{COMMAND_WORDS.emptyLane}</p>}
                  {(lanes[lane] as CommandCard[]).map((card) => (
                    <Card key={card.id} card={card} lane={lane} focus={focused?.id === card.id} keyed={keyTarget === card.id} now={now}
                      onPick={() => setFocus(card.id)} onChoose={(choice) => choose(card, choice)} />
                  ))}
                </section>
              ))}
            </div>
          )}
        {peek && <Peek card={focused} now={now} onChoose={(card, choice) => choose(card, choice)} onOpen={(card) => run(card.open)} />}
      </div>
      <footer className="command-host__keys" aria-label={COMMAND_WORDS.keysLabel}>
        {COMMAND_KEYS.map((k) => <span key={k.key}><kbd>{k.key}</kbd>{k.does}</span>)}
      </footer>
    </section>
  )
}

function Card({ card, lane, focus, keyed, now, onPick, onChoose }: { card: CommandCard; lane: Lane; focus: boolean; keyed: boolean; now: number; onPick: () => void; onChoose: (choice: string) => void }): JSX.Element {
  const w = deckWords(card, now)
  const primary = defaultIndex(card)
  return (
    <div
      className="command-card"
      data-command-card={card.id}
      data-tone={toneOf(card, lane)}
      data-needs={lane === 'needs' ? 'true' : undefined}
      data-focus={focus ? 'true' : undefined}
      role="button"
      tabIndex={0}
      aria-current={focus || undefined}
      onClick={onPick}
      onKeyDown={(event) => { if (event.key === 'Enter' && !event.metaKey) onPick() }}
    >
      <div className="command-card__who">
        <span className="command-card__mark" data-mark={markOf(card)} aria-hidden="true" />
        <span className="command-card__agent">{w.who}</span>
        <span className="command-card__age" title={COMMAND_WORDS.ageTitle}>{w.age}</span>
      </div>
      <div className="command-card__task">{w.task}</div>
      {w.folder !== '' && <div className="command-card__folder">{w.folder}</div>}
      {w.line !== '' && <div className={lane === 'needs' ? 'command-card__ask' : 'command-card__line'}>{w.line}{w.meta !== '' && <span className="command-card__meta">{w.meta}</span>}</div>}
      {w.buttons.length > 0 && (
        <div className="command-card__choices">
          {w.buttons.map((choice, i) => (
            <button key={choice} type="button"
              className={`strip__pill${i === primary ? ' strip__pill--primary' : ''}`}
              aria-label={choice}
              data-command-choice={choice}
              onClick={(event) => { event.stopPropagation(); onChoose(choice) }}
            >{choice}{i === primary && keyed && <kbd className="command-card__kbd">{COMMAND_KEYS[0].key}</kbd>}</button>
          ))}
        </div>
      )}
    </div>
  )
}

function Peek({ card, now, onChoose, onOpen }: { card: CommandCard | null; now: number; onChoose: (card: CommandCard, choice: string) => void; onOpen: (card: CommandCard) => void }): JSX.Element {
  if (card === null) return <aside className="command-peek" data-command-peek aria-label={COMMAND_WORDS.peekLabel}><p className="command-peek__none">{COMMAND_WORDS.peekEmpty}</p></aside>
  const w = deckWords(card, now)
  const primary = defaultIndex(card)
  const openWord = card.open?.kind === 'review' ? (card.open.side === 'review' ? COMMAND_WORDS.reviewChanges : COMMAND_WORDS.seeChecks) : COMMAND_WORDS.showOnCanvas
  return (
    <aside className="command-peek" data-command-peek={card.id} aria-label={COMMAND_WORDS.peekLabel}>
      <div className="command-peek__who">
        <span className="command-card__mark" data-mark={markOf(card)} aria-hidden="true" />
        <span className="command-card__agent">{w.who}</span>
        <span className="command-card__age">{w.age}</span>
      </div>
      <h3 className="command-peek__task">{w.task}</h3>
      {w.folder !== '' && <p className="command-peek__folder">{w.folder}</p>}
      {w.line !== '' && <p className="command-peek__line">{w.line}</p>}
      {w.meta !== '' && <p className="command-peek__meta">{w.meta}</p>}
      {card.ask !== undefined && card.ask.choices.length === 1 && card.actions[card.ask.choices[0]]?.kind === 'open' && <p className="command-peek__note">{COMMAND_WORDS.answerInTerminal}</p>}
      <div className="command-card__choices">
        {w.buttons.map((choice, i) => (
          <button key={choice} type="button" className={`strip__pill${i === primary ? ' strip__pill--primary' : ''}`} aria-label={choice} data-command-choice={choice} onClick={() => onChoose(card, choice)}>{choice}</button>
        ))}
        {card.open !== undefined && w.buttons.length === 0 && (
          <button type="button" className="strip__pill" aria-label={openWord} data-command-open onClick={() => onOpen(card)}>{openWord}</button>
        )}
      </div>
    </aside>
  )
}
