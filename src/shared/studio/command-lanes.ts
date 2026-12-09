import type { AgentState } from '../types'
import type { SignalSource } from './agent-signal'

/**
 * Stage 1 prototype (M704). The Command deck: every agent on one page, in
 * four lanes by what it needs from you.
 *
 * - Needs you: it asked something. Oldest ask first, because the one that
 *   has waited longest has cost the most.
 * - Ready for review: it stopped with work to look at.
 * - Working: it is running. Newest activity first.
 * - Queued: it starts after something else.
 *
 * Keys: ⌘↵ answers the ask in focus with its default choice, ⌘] moves to
 * the next ask (wrapping), Space peeks. The deck never shows money or token
 * counts (`deckWords` is the only text source the cards use, and the verify
 * suite reads every string it can make).
 */

export type Lane = 'needs' | 'review' | 'working' | 'queued'
export const LANES: readonly Lane[] = ['needs', 'review', 'working', 'queued']
export const LANE_WORDS: Record<Lane, string> = { needs: 'Needs you', review: 'Ready for review', working: 'Working', queued: 'Queued' }

export interface DeckAsk {
  text: string
  /** Buttons in order. The default (⌘↵) is the LAST, the safe one is the first. Empty means it wants typed words. */
  choices: string[]
  /** The choice ⌘↵ picks; defaults to the last. */
  primary?: number
}

export interface DeckAgent {
  id: string
  /** The agent kind as the mark shows it. Anything unknown is drawn as "other". */
  agent: string
  /** A name for an agent the canvas has no adapter for, from the process it runs. */
  label?: string
  task: string
  folder: string
  state: AgentState
  since: number
  ask?: DeckAsk
  /**
   * Present once it stopped with a diff. `claimed` (M704, the app): no check
   * ran, the agent only says it is done. The diff numbers are optional: the
   * app's review queue knows a task is ready, not its line counts.
   */
  review?: { checks: 'green' | 'red' | 'running' | 'claimed'; files?: number; plus?: number; minus?: number }
  /** Queued behind another piece of work. */
  after?: string
  /** One line on what it is doing now. */
  doing?: string
  /** Where the state came from (universal state). */
  source?: SignalSource
  /** Parallel tries, when an agent runs several. */
  tries?: Array<'running' | 'green' | 'red'>
}

export function laneOf(a: DeckAgent): Lane | null {
  if (a.after && (a.state === 'starting' || a.state === 'idle') && !a.review) return 'queued'
  if (a.state === 'wants-you') return 'needs'
  if (a.state === 'busy' || a.state === 'starting') return 'working'
  if ((a.state === 'idle' || a.state === 'exited') && a.review) return 'review'
  return null
}

export type Lanes = Record<Lane, DeckAgent[]>

export function deckLanes(agents: readonly DeckAgent[]): Lanes {
  const lanes: Lanes = { needs: [], review: [], working: [], queued: [] }
  for (const a of agents) { const l = laneOf(a); if (l) lanes[l].push(a) }
  lanes.needs.sort((x, y) => x.since - y.since || x.id.localeCompare(y.id))
  lanes.review.sort((x, y) => x.since - y.since || x.id.localeCompare(y.id))
  lanes.working.sort((x, y) => y.since - x.since || x.id.localeCompare(y.id))
  lanes.queued.sort((x, y) => x.since - y.since || x.id.localeCompare(y.id))
  return lanes
}

/** The order focus moves in: lane by lane, top to bottom. */
export function deckOrder(l: Lanes): DeckAgent[] { return LANES.flatMap((k) => l[k]) }

/** ⌘]: the next ask after `current` (wrapping); the first ask when focus is elsewhere. Null when nothing asks. */
export function nextAsk(l: Lanes, current: string | null): string | null {
  const asks = l.needs
  if (asks.length === 0) return null
  const i = current ? asks.findIndex((a) => a.id === current) : -1
  return asks[(i + 1) % asks.length].id
}

/** ⌘↵: what it answers. The focused card if it asks, otherwise the oldest ask. */
export function answerTarget(l: Lanes, focused: string | null): { id: string; choice: string } | null {
  const a = l.needs.find((x) => x.id === focused) ?? l.needs[0]
  if (!a || !a.ask || a.ask.choices.length === 0) return null
  const i = a.ask.primary ?? a.ask.choices.length - 1
  return { id: a.id, choice: a.ask.choices[i] }
}

/** "3m", "1h", "2d": how long a card has been in its state. Never seconds below a minute: "now". */
export function age(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`
}

const KNOWN: Record<string, string> = { 'claude-code': 'Claude', claude: 'Claude', codex: 'Codex', copilot: 'Copilot', shell: 'Shell', aider: 'Aider', gemini: 'Gemini' }
export const agentName = (a: Pick<DeckAgent, 'agent' | 'label'>): string => a.label ?? KNOWN[a.agent] ?? a.agent

/** What a review card's line says about its checks. */
export const REVIEW_LINE: Record<NonNullable<DeckAgent['review']>['checks'], string> = {
  green: 'checks green',
  red: 'a check failed',
  running: 'checks running',
  claimed: 'the agent says it is done'
}

/** Every string a card can show. The verify suite feeds it every state and checks none carries money or tokens. */
export function deckWords(a: DeckAgent, now: number): { who: string; age: string; task: string; folder: string; line: string; buttons: string[]; meta: string } {
  const lane = laneOf(a)
  let line = a.doing ?? ''
  if (lane === 'needs' && a.ask) line = a.ask.text
  else if (lane === 'review' && a.review) line = REVIEW_LINE[a.review.checks]
  else if (lane === 'queued' && a.after) line = `Starts after ${a.after}`
  // M754. A terminal that says it wants you but not what for reaches here as
  // its state word ("needs you", or "<name> wants you"), which only repeats
  // the column the card sits in. The card shows nothing rather than that;
  // its Open still says where the question is.
  if (lane === 'needs' && /^(?:.*\s)?(?:needs|wants) you\.?$/i.test(line.trim())) line = ''
  const buttons = lane === 'needs' && a.ask ? (a.ask.choices.length ? a.ask.choices : ['Answer']) : []
  const r = lane === 'review' ? a.review : undefined
  const meta = r !== undefined && r.files !== undefined ? `${r.files} ${r.files === 1 ? 'file' : 'files'}, +${r.plus ?? 0} -${r.minus ?? 0}` : ''
  return { who: agentName(a), age: age(now - a.since), task: a.task, folder: a.folder, line, buttons, meta }
}

/** The words the deck must never show, in any card or header. */
export const NO_COST = /\$|\btokens?\b|\busd\b|\bcost\b|\bspend\b|\bspent\b|\bcredits?\b/i

/** The middle of a list of times, for "median N min from ask to answer". 0 for none. */
export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  if (!s.length) return 0
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
