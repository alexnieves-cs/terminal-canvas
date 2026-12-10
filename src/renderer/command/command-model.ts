/**
 * M704. The Command page's model, pure: no React, no DOM, no store.
 *
 * Every agent on one page, in the four lanes `command-lanes.ts` orders
 * (Needs you, Ready for review, Working, Queued). The page reads three things
 * the app already has and invents none of its own:
 *
 * - the Sessions board (`useSessionBoard`): who each session is, its agent
 *   kind, task and folder;
 * - the attention queue (`useAttentionQueue`): who needs you, with the
 *   pending approval for a chat;
 * - the review queue (`reviewGroups`): tasks that stopped with work to look at.
 *
 * A terminal agent's state is main's (universal agent state: its bell, its
 * hooks, or its OSC 9/99/777 notifications), and so is its ask and how long
 * it has waited.
 *
 * Every word a card shows comes from `deckWords`. This module adds only the
 * page's fixed words (`COMMAND_WORDS`), and verify:app-command reads both for
 * money and token counts.
 *
 * ⌘↵ answers with a card's DEFAULT choice. For an approval that is
 * "Allow once", never a standing allow: `CommandAction` has no scope, so no
 * choice here can carry one. "Always allow" stays Shift+A in ApprovalPrompt.
 * A terminal's ask is answered in its terminal, so its only choice is Open.
 */

import type { AgentState } from '@shared/types'
import type { AttentionItem } from '@shared/redesign-contracts'
import { answerTarget, deckLanes, type DeckAgent, type Lanes } from '@shared/studio/command-lanes'
import { approvalHeadline } from '@renderer/chat/chat-model'

/** One session as the board knows it (a `SessionFact`'s fields the page reads). */
export interface CommandSession {
  id: string
  kind: 'terminal' | 'chat'
  name: string
  /** `engineLabel`'s word: claude, codex, copilot, shell, or the engine's own id. */
  agent: string
  folder: string
  shell: boolean
  taskId: string | null
  taskTitle: string | null
}

/** A chat's pending approval (`PendingApproval`'s fields the page reads). */
export interface CommandApproval {
  id: string
  requestId: string
  toolName: string
  argument: string
  action?: string
  risk?: string
}

/** A task in the review queue (`TaskGroup`'s fields the page reads). */
export interface CommandReview {
  itemId: string
  title: string
  severity: string
  /** `checked` when an auto run's check passed, `claimed` when the agent only said so. */
  verdict?: string
  oldest: number
}

export interface CommandReads {
  state(id: string): AgentState | undefined
  /** The agent's own words while it wants you (main's ask). */
  ask(id: string): string | undefined
  /** When the panel entered its state (main's clock). */
  since(id: string): number | undefined
  /** The program a shell runs now, for an agent the canvas has no adapter for. Empty when none. */
  command(id: string): string
  /** Panels with an enabled handoff into this one, in panel order. */
  incoming(id: string): readonly string[]
  /** When the page first saw `key`: the fallback for an ask nobody stamped. */
  seen(key: string): number
}

/** What a choice does. No variant carries a scope: the page cannot send a standing allow. */
export type CommandAction =
  | { kind: 'approval'; panelId: string; requestId: string; allow: boolean }
  | { kind: 'open'; panelId: string }
  | { kind: 'review'; itemId: string; side: 'review' | 'checks' }

export interface CommandCard extends DeckAgent {
  /** What each of the card's choices does, keyed by the choice's own words. */
  actions: Readonly<Record<string, CommandAction>>
  /** The panel the card is about, when it has one. */
  panelId?: string
  /** The task a review card opens. */
  review?: DeckAgent['review']
  open?: CommandAction
}

/** The choices, in order: the safe one first, the default (⌘↵) last. */
export const ALLOW_ONCE = 'Allow once'
export const DENY = 'Deny'
export const OPEN = 'Open'

/** Every fixed word the page shows besides `deckWords` and `LANE_WORDS`. */
export const COMMAND_WORDS = {
  title: 'Command',
  lead: 'Every agent, by what it needs from you. A terminal agent’s state comes from what its terminal says, whatever the agent.',
  empty: 'No agents yet. Each one you start shows up here, sorted by what it needs from you.',
  newTask: 'New task',
  emptyLane: 'None',
  peekEmpty: 'Pick a card to peek at it.',
  showOnCanvas: 'Show on canvas',
  reviewChanges: 'Review changes',
  seeChecks: 'See checks',
  answerInTerminal: 'Answer it in its terminal: Open takes you there.',
  ageTitle: 'How long it has been in this lane',
  peekLabel: 'Peek',
  keysLabel: 'Keys'
} as const

/** The keys legend, in the prototype's order. ⌘↵ never sends a standing allow. */
export const COMMAND_KEYS: readonly { key: string; does: string }[] = [
  { key: '⌘↵', does: 'answer' },
  { key: '⌘]', does: 'next ask' },
  { key: 'Space', does: 'peek' },
  { key: '↑ ↓', does: 'move' },
  { key: '⌘⇧K', does: 'back' }
]

/** The attention kinds that are asks. A failure or a recovery is not a question. */
const ASK_KINDS: ReadonlySet<string> = new Set(['approval', 'question', 'shell-prompt'])

/** A shell at its own prompt is a shell, not an agent named after the shell. */
export const SHELL_NAMES: ReadonlySet<string> = new Set(['bash', 'zsh', 'sh', 'fish', 'dash', 'ksh', 'tcsh', 'csh', 'nu', 'pwsh', 'login', 'tmux', 'shell'])

function agentOf(session: CommandSession, reads: CommandReads): string {
  if (!session.shell) return session.agent
  // A shell running a program: name the program, so an agent the canvas has
  // no adapter for still reads as itself ("aider", not "shell").
  const first = reads.command(session.id).trim().split(/\s+/)[0] ?? ''
  const name = (first.split('/').pop() ?? '').replace(/^-/, '')
  return name !== '' && !SHELL_NAMES.has(name) ? name : 'shell'
}

function finite(n: number | undefined): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n > 0
}

function base(session: CommandSession, reads: CommandReads): CommandCard {
  const state = reads.state(session.id) ?? 'idle'
  const since = reads.since(session.id)
  return {
    id: session.id,
    agent: agentOf(session, reads),
    task: session.taskTitle ?? session.name,
    folder: session.folder,
    state,
    since: finite(since) ? since : reads.seen(`state:${session.id}`),
    actions: {},
    panelId: session.id,
    open: { kind: 'open', panelId: session.id }
  }
}

/** The ask for a card in Needs you, and what each of its choices does. */
function askOf(session: CommandSession | undefined, panelId: string, item: AttentionItem | undefined, approval: CommandApproval | undefined, reads: CommandReads): Pick<CommandCard, 'ask' | 'actions'> {
  if (approval !== undefined) {
    const what = approval.action ?? approval.argument
    const text = `Wants to ${approvalHeadline(approval.toolName)}${what !== '' ? `: ${what}` : ''}`
    // M700's rule: a high-risk action is opened and read before it is
    // allowed, so its default is Open, never Allow.
    if (approval.risk === 'high') {
      return { ask: { text, choices: [DENY, OPEN] }, actions: { [DENY]: { kind: 'approval', panelId, requestId: approval.requestId, allow: false }, [OPEN]: { kind: 'open', panelId } } }
    }
    return {
      ask: { text, choices: [DENY, ALLOW_ONCE] },
      actions: {
        [DENY]: { kind: 'approval', panelId, requestId: approval.requestId, allow: false },
        [ALLOW_ONCE]: { kind: 'approval', panelId, requestId: approval.requestId, allow: true }
      }
    }
  }
  // A terminal's (or a chat's) question is answered where it was asked.
  const text = reads.ask(panelId) ?? item?.sentence ?? (session !== undefined ? `${session.name} wants you` : 'Wants you')
  return { ask: { text, choices: [OPEN] }, actions: { [OPEN]: { kind: 'open', panelId } } }
}

export interface CommandInputs {
  sessions: readonly CommandSession[]
  attention: readonly AttentionItem[]
  approvals: readonly CommandApproval[]
  reviews: readonly CommandReview[]
  reads: CommandReads
}

/** Every card on the page. `deckLanes` sorts them into lanes. */
export function commandCards(input: CommandInputs): CommandCard[] {
  const { sessions, attention, approvals, reviews, reads } = input
  const byId = new Map(sessions.map((s) => [s.id, s]))
  const cards = new Map<string, CommandCard>()
  for (const session of sessions) cards.set(session.id, base(session, reads))

  // Needs you: the attention queue's asks, one per panel (buildQueue's rule).
  const asked = new Set<string>()
  for (const item of attention) {
    if (!ASK_KINDS.has(item.kind) || asked.has(item.panelId)) continue
    asked.add(item.panelId)
    const session = byId.get(item.panelId)
    const approval = approvals.find((row) => row.id === item.panelId)
    const card = cards.get(item.panelId) ?? {
      id: item.panelId, agent: 'other', task: 'Session', folder: '', state: 'wants-you' as AgentState,
      since: 0, actions: {}, panelId: item.panelId, open: { kind: 'open', panelId: item.panelId }
    }
    const stamped = reads.since(item.panelId)
    const ask = askOf(session, item.panelId, item, approval, reads)
    cards.set(item.panelId, {
      ...card,
      state: 'wants-you',
      // Main's (or the chat's) clock for when the panel started waiting, then
      // the queue's; the page's first sight of the ask only when nobody stamped it.
      since: finite(stamped) ? stamped : finite(item.since) ? item.since : reads.seen(approval !== undefined ? `approval:${approval.requestId}` : `ask:${item.panelId}`),
      ...ask
    })
  }
  // A terminal main says wants you, that the census has not reached yet.
  for (const session of sessions) {
    if (asked.has(session.id) || reads.state(session.id) !== 'wants-you') continue
    const card = cards.get(session.id) as CommandCard
    cards.set(session.id, { ...card, ...askOf(session, session.id, undefined, approvals.find((row) => row.id === session.id), reads) })
  }

  // Ready for review: a task the review queue holds. Its session's card when
  // it has one (it shows there once the agent stops), a task card otherwise.
  for (const group of reviews) {
    if (group.severity !== 'review' && group.severity !== 'failed') continue
    const checks: NonNullable<DeckAgent['review']>['checks'] = group.severity === 'failed' ? 'red' : group.verdict === 'checked' ? 'green' : 'claimed'
    const side = group.severity === 'review' ? 'review' : 'checks'
    const open: CommandAction = { kind: 'review', itemId: group.itemId, side }
    const since = finite(group.oldest) ? group.oldest : reads.seen(`review:${group.itemId}`)
    const member = sessions.find((s) => s.taskId === group.itemId)
    if (member !== undefined) {
      const card = cards.get(member.id) as CommandCard
      cards.set(member.id, { ...card, review: { checks }, open, ...(card.state === 'idle' || card.state === 'exited' ? { since } : {}) })
      continue
    }
    const id = `review:${group.itemId}`
    cards.set(id, { id, agent: 'task', label: 'Task', task: group.title, folder: '', state: 'idle', since, review: { checks }, actions: {}, open })
  }

  // Queued: a session whose handoff source is still running. It starts after that source.
  for (const session of sessions) {
    const card = cards.get(session.id) as CommandCard
    if (card.review !== undefined || (card.state !== 'idle' && card.state !== 'starting')) continue
    const source = reads.incoming(session.id).find((id) => {
      const s = reads.state(id)
      return s === 'busy' || s === 'starting' || s === 'wants-you'
    })
    if (source === undefined) continue
    cards.set(session.id, { ...card, after: byId.get(source)?.name ?? 'another agent' })
  }
  return [...cards.values()]
}

/** The lanes, in `command-lanes.ts`'s order and sort. */
export function commandLanes(cards: readonly CommandCard[]): Lanes {
  return deckLanes(cards)
}

/**
 * ⌘↵: what the default choice of the ask in focus does (the oldest ask when
 * focus is elsewhere), or null when nothing asks. Never a standing allow.
 */
export function defaultAction(lanes: Lanes, focused: string | null): CommandAction | null {
  const target = answerTarget(lanes, focused)
  if (target === null) return null
  const card = lanes.needs.find((c) => c.id === target.id) as CommandCard | undefined
  return card?.actions[target.choice] ?? null
}
