import type { PanelStatus } from '@renderer/session/panel-session'
import type { CloudLaneState } from '@shared/cloud-lane'
import type { AgentState } from '@shared/types'
import { WORK_ITEM_STATES, type WorkItemState } from '@shared/work-items'

/**
 * M63. THE ONE STATE VOCABULARY.
 *
 * Every surface that says what a panel is doing — the rail row, the frame's
 * pill, the card's state line, the summary and block tiers, the attention
 * popover, the status strip — reads its WORD and its TONE from here and from
 * nowhere else. Before M63 the same panel read `dormant` in the rail, `idle`
 * on its pill and `click to start` on its card, and the first screenshot
 * anyone took after 1.0 showed all three at once. A vocabulary spread across
 * four files drifts one word at a time and nothing notices, because each
 * file is locally consistent; `verify:rail state.2` reads the tree as text so
 * a fifth spelling cannot arrive quietly.
 *
 * Pure: no React, no DOM, plain-node checked in `verify:rail`. The word is
 * what the user reads; the tone is what the stylesheet colours, and it is a
 * CLOSED set so `[data-tone="…"]` can be the only rule block that names an
 * agent hue for a state.
 */

/** The display kind, `Panel['kind']` plus M27's `note` — see rail-rows.ts. */
export type StateKind = 'terminal' | 'review' | 'file' | 'note' | 'toolbox' | 'github' | 'chat' | 'memory' | 'watcher' | 'browser' | 'work' | 'skill' | 'workflow' | 'image' | 'shape' | 'kit' | 'agents'

/**
 * Backlog #90. `done` is a process that exited 0 — the word stays `exited 0`,
 * only the tone splits, because a finished run painted in the failure red
 * trains a person to distrust the red. Signals and non-zero codes stay `exited`.
 */
export type Tone = 'kind' | 'asleep' | 'none' | 'starting' | 'working' | 'needs-you' | 'idle' | 'done' | 'exited'

/** An agent is at it. Named here so no other file spells the state word (state.2). */
export const BUSY_TONE: Tone = 'working'

export const TONES: readonly Tone[] = ['kind', 'asleep', 'none', 'starting', 'working', 'needs-you', 'idle', 'done', 'exited']

/** The exit tone by code: 0 finished, anything else (or a signal) failed. */
function exitTone(code: number | null | undefined): Tone { return code === 0 ? 'done' : 'exited' }

/**
 * M229. The two tones anything OUTSIDE a panel may speak.
 *
 * The canvas ground answers activity (`.canvas__aura[data-activity]`), and
 * what it is answering is the same fact a panel's edge answers — so it must
 * use the same word, and the word must come from here. `verify:rail state.2`
 * is what enforces that: it greps every renderer file outside this one for a
 * state literal, and it caught `'working'` written straight into Canvas.tsx
 * on the first cut of the responsive aura.
 *
 * Exported as constants rather than inlined at the call site so the
 * vocabulary keeps exactly one home. A third surface that needs to say
 * "working" adds a reader here, never a literal there.
 */
export const TONE_WORKING = 'working' as const satisfies Tone
export const TONE_NEEDS_YOU: Tone = 'needs-you'

/** M257. Navigator filters name the same vocabulary without respelling it in a view. */
export const PANEL_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'running', label: 'Running' },
  { id: 'needs-you', label: 'Needs you' },
  { id: 'changed', label: 'Changed' },
  { id: 'asleep', label: 'Asleep' }
] as const
export type PanelFilter = typeof PANEL_FILTERS[number]['id']
/**
 * M700 (Strip bay). THE BAY'S GROUPS: the panel list grouped by what a panel
 * needs from you, not by what it is. Here and not in the bay because the ids
 * and labels are state words, and `verify:rail state.2` keeps every state word
 * in this file. Order is the order the bay draws: what waits on you first,
 * then what is running, then what is quiet, then what failed, then the
 * sessionless objects (notes, files, reviews) that carry no state at all.
 */
export const BAY_GROUPS = [
  { id: 'needs', label: 'Needs you' },
  { id: 'working', label: 'Working' },
  { id: 'idle', label: 'Idle' },
  { id: 'failing', label: 'Failing' },
  { id: 'canvas', label: 'On the canvas' }
] as const
export type BayGroupId = typeof BAY_GROUPS[number]['id']

/** M700. A tone's bay group. A clean exit (`done`) is quiet, never failing. */
export function bayGroupOf(tone: Tone): BayGroupId {
  switch (tone) {
    case 'needs-you': return 'needs'
    case 'working': case 'starting': return 'working'
    case 'exited': return 'failing'
    case 'kind': return 'canvas'
    default: return 'idle'
  }
}

export function toneIsRunning(tone: Tone): boolean {
  return tone === 'working' || tone === 'idle' || tone === 'starting' || tone === 'needs-you'
}
export function toneNeedsYou(tone: Tone): boolean { return tone === 'needs-you' }
export function toneIsAsleep(tone: Tone): boolean { return tone === 'asleep' }

export interface StateInput {
  kind: StateKind
  status: PanelStatus | undefined
  /** A restored panel waiting for permission to start — outranks the status. */
  dormant: boolean
  /**
   * M73. A chat panel's process facts, from the chat store's snapshot. Absent
   * for every other kind, and absent for a chat panel whose session main has
   * not answered for yet — which reads `not started`, the honest word.
   */
  chat?: ChatStateInput
  /**
   * M84. A watcher's process facts, from the watcher store's snapshot.
   * Absent for every other kind, and absent for a watcher main has not
   * answered for yet — which reads `not started`, the honest word.
   */
  watch?: WatchStateInput
  /**
   * M116. A work card's item state, from the board's record. Absent when
   * the record is gone (dropped from the list), which reads as the kind.
   */
  work?: { state: WorkItemState }
}

/** M84. What the vocabulary needs from a watcher's last run. */
export interface WatchStateInput {
  status: 'not-started' | 'running' | 'passed' | 'exited'
  exitCode?: number | null
  signal?: string | null
  /**
   * The trigger could not be armed — the reason belongs in the node's body.
   * (A run WAITING for the one in flight is deliberately not a field here:
   * the word is `working` either way, and a field the vocabulary never reads
   * is a present-vs-absent optional written at every copy site for nothing.)
   */
  disarmed?: boolean
}

/** M73. What the vocabulary needs from an agent session's snapshot. */
export interface ChatStateInput {
  status: 'not-started' | 'starting' | 'ready' | 'streaming' | 'exited' | 'disposed'
  /** Permission requests waiting for an answer. Outranks everything. */
  pending: number
  exitCode?: number | null
  /**
   * The transcript holds turns. With no process this is `asleep` — the word a
   * restored terminal uses for the same fact (it resumes on your gesture;
   * here the gesture is a send) — and never `not started`, which is only
   * honest for a conversation that has never had a turn. Amended after M73's
   * critic: a chat with a visible answer read `not started`.
   */
  hasHistory?: boolean
}

export interface PanelStateWord {
  word: string
  tone: Tone
}

/**
 * Tested in this order, and the order is the vocabulary's own rule:
 *
 *  1. A sessionless kind names its kind. `not started`, `exited 0` and
 *     `working` are sentences about a process it does not have (the missing
 *     Jira arm in an earlier version of the rail is the recorded defect).
 *  2. `asleep` outranks the status: a dormant panel's status is `idle`, and
 *     "not started" is true but useless — "asleep" is what tells the user the
 *     start control exists.
 *  3. Then the process: nothing yet, starting, an error, an exit.
 *  4. Then, for a RUNNING process, the agent's own state — the only case the
 *     detector's word applies. `wants-you` is spelled for a person.
 *
 * The exit template is a template rather than a truthiness test on purpose:
 * `code` is 0 for the most common exit there is.
 */
export function panelState(input: StateInput, agent: AgentState | undefined): PanelStateWord {
  // M73. A chat panel is a PROCESS node (brief principle 10), so it speaks
  // the process words, not its kind — and the same words a terminal running
  // the same agent speaks (principle 11). A pending permission is `needs you`
  // whatever the process is doing, because the process is waiting on the
  // answer; nothing else about the vocabulary is new.
  if (input.kind === 'chat') return chatState(input.chat)
  // M84. A watcher is a PROCESS node too, and its whole point is that a
  // person reads its pass or fail without opening it — so it speaks the
  // process words and no new one is invented for it.
  if (input.kind === 'watcher') return watchState(input.watch)
  // M116. A work card speaks its ITEM's state — the one kind whose word is
  // neither its kind nor a process's, because the card IS the board's row.
  if (input.kind === 'work') return workState(input.work)
  if (input.kind !== 'terminal') return { word: input.kind, tone: 'kind' }
  if (input.dormant) return { word: 'asleep', tone: 'asleep' }
  const status = input.status
  // M748. No status (or the registry's birth status, `idle`, which a session
  // leaves on its first spawn and never returns to) but an agent word from
  // main: the process exists and this window has not attached to it yet (a
  // session that outlived the last quit, off camera, reattaches only when
  // tiering makes it live). Main only speaks for a process it runs, so "not
  // started" was false, and the rail said it while the bell and the edge pip
  // said the same panel needed you. An `exited` word reads `exited`: main saw
  // that process end, which is not "never started" either.
  if ((status === undefined || status.kind === 'idle') && agent !== undefined) {
    return panelState({ ...input, status: { kind: 'running', pid: 0, command: '', cwd: '', reattached: true } }, agent)
  }
  if (status === undefined || status.kind === 'idle') return { word: 'not started', tone: 'none' }
  switch (status.kind) {
    case 'starting': return { word: 'starting', tone: 'starting' }
    case 'error': return { word: status.message, tone: 'exited' }
    case 'exited': return { word: `exited ${status.code}`, tone: exitTone(status.code) }
    case 'running':
      switch (agent) {
        case 'wants-you': return { word: 'needs you', tone: 'needs-you' }
        case 'busy': return { word: 'working', tone: 'working' }
        case 'idle': return { word: 'idle', tone: 'idle' }
        // `exited` as an agent state with a running status is the window
        // between the detector's terminal transition and the registry's
        // exit record — a few milliseconds, and the honest word for it is
        // the process's, which arrives next.
        case 'exited': return { word: 'exited', tone: 'exited' }
        case 'starting': return { word: 'starting', tone: 'starting' }
        // No agent word at all: a caller without a detector subscription
        // (the rail's precomputed tail, a check fixture). The process is
        // alive and that is all that is known.
        case undefined: return { word: 'running', tone: 'idle' }
      }
  }
}

/**
 * The word for an agent state on a LIVE process — what the attention popover
 * needs, since every row it lists is a running panel in `wants-you`. Routed
 * through panelState so the popover cannot spell its own word.
 */
export function agentWord(agent: AgentState): PanelStateWord {
  return panelState({ kind: 'terminal', status: { kind: 'running', pid: 0, command: '', cwd: '', reattached: false }, dormant: false }, agent)
}

/** needs-you first: the order the palette's `state:` query lists panels in (M64). */
export const STATE_PRIORITY: readonly string[] = ['needs you', 'working', 'idle', 'starting', 'running', 'exited', 'not started', 'asleep']

export function statePriority(word: string): number {
  const i = STATE_PRIORITY.findIndex((w) => word === w || word.startsWith(w + ' '))
  return i === -1 ? STATE_PRIORITY.length : i
}

/**
 * A watcher's last run, in the one vocabulary.
 *
 * `passed` keeps the word `idle` and takes the `done` tone (D7): green means
 * finished OK, and the word does not move. A non-zero exit is `exited N` —
 * the same word a terminal running the same command would show, which is
 * what makes a green or red watcher legible in the rail, the state edge, the
 * minimap and the far tiers with no code of their own. A SIGNAL is a
 * failure: `exitCode` is null for a signalled process, and a template that
 * printed `exited null` would be a state word nobody can act on.
 */
function watchState(watch: WatchStateInput | undefined): PanelStateWord {
  if (watch === undefined) return { word: 'not started', tone: 'none' }
  if (watch.disarmed === true) return { word: 'exited', tone: 'exited' }
  switch (watch.status) {
    case 'not-started': return { word: 'not started', tone: 'none' }
    case 'running': return { word: 'working', tone: 'working' }
    case 'passed': return { word: 'idle', tone: 'done' }
    case 'exited':
      return watch.signal !== undefined && watch.signal !== null
        ? { word: `exited ${watch.signal}`, tone: 'exited' }
        : { word: `exited ${watch.exitCode ?? 0}`, tone: exitTone(watch.exitCode ?? 0) }
  }
}

/**
 * M116. The item's state in the one vocabulary. The four words are the
 * record's own (`WORK_ITEM_STATES`), read by INDEX so a renamed state moves
 * here with it (`verify:rail state.2` bans the `'working'` literal outside
 * this file; the other three words are read by index here so a rename moves
 * them too); the tones are what the states mean — a todo is a document at
 * rest (kind), a working lane works, a review is in flight elsewhere
 * (`starting`: the working cyan, and a PR waiting on someone else asks this
 * user for nothing), a done item is finished OK (`done`, D7 — the word stays
 * `done`). With no record the card names its kind, like every document kind.
 */
const WORK_TONES: readonly Tone[] = ['kind', 'working', 'starting', 'done']
function workState(work: { state: WorkItemState } | undefined): PanelStateWord {
  if (work === undefined) return { word: 'work', tone: 'kind' }
  const i = WORK_ITEM_STATES.indexOf(work.state)
  const word = WORK_ITEM_STATES[i], tone = WORK_TONES[i]
  return word === undefined || tone === undefined ? { word: 'work', tone: 'kind' } : { word, tone }
}

/**
 * M259. A PROVIDER's state in the board's own four words, so a GitHub row, a
 * Jira ticket, a board card and a canvas card never name one fact two ways.
 * Here because `verify:rail state.2` keeps the state words in this file; the
 * four are read by INDEX off `WORK_ITEM_STATES`, as `workState` reads them.
 *
 * GitHub's words are main's (`github-client.ts`: `review requested`,
 * `pull request`, else the API's own `open`/`closed`). Jira's are free text a
 * workflow admin chose, so they are matched by the four families every Jira
 * scheme draws from; a status the map does not recognise keeps ITS OWN words
 * at the kind tone and claims no board state — a guessed column is worse
 * than an honest unknown. Absent is the third answer, said in words.
 */
const JIRA_FAMILIES: ReadonlyArray<readonly [RegExp, number]> = [
  [/\b(done|closed|resolved|complete[d]?|released|shipped|won'?t (do|fix)|cancel(l)?ed)\b/i, 3],
  [/\b(review|qa|test(ing)?|verif(y|ication)|approval)\b/i, 2],
  [/\b(in progress|doing|in development|started|implementing|active)\b/i, 1],
  [/\b(to ?do|open|backlog|new|selected( for development)?|ready|triage)\b/i, 0]
]
export function providerState(source: string, raw: string | null | undefined): PanelStateWord & { state?: WorkItemState } {
  if (raw === null || raw === undefined || raw.trim() === '') return { word: 'no status', tone: 'kind' }
  const at = (i: number): PanelStateWord & { state?: WorkItemState } => {
    const state = WORK_ITEM_STATES[i]
    return state === undefined ? { word: raw, tone: 'kind' } : { ...workState({ state }), state }
  }
  const own = WORK_ITEM_STATES.indexOf(raw as WorkItemState)
  if (own >= 0) return at(own)
  if (source === 'github') {
    const w = raw.trim().toLowerCase()
    if (w === 'review requested' || w === 'pull request') return at(2)
    if (w === 'open') return at(0)
    if (w === 'closed' || w === 'merged') return at(3)
    return { word: raw, tone: 'kind' }
  }
  for (const [re, i] of JIRA_FAMILIES) if (re.test(raw)) return at(i)
  return { word: raw, tone: 'kind' }
}

function chatState(chat: ChatStateInput | undefined): PanelStateWord {
  if (chat === undefined) return { word: 'not started', tone: 'none' }
  if (chat.pending > 0) return { word: 'needs you', tone: 'needs-you' }
  if ((chat.status === 'not-started' || chat.status === 'disposed') && chat.hasHistory === true) {
    return { word: 'asleep', tone: 'asleep' }
  }
  switch (chat.status) {
    case 'streaming': return { word: 'working', tone: 'working' }
    case 'starting': return { word: 'starting', tone: 'starting' }
    case 'ready': return { word: 'idle', tone: 'idle' }
    // `exited ${code}` as a template, never a truthiness test: 0 is the
    // common exit; a signal exit has a null code and names the signal's absence.
    case 'exited': return { word: typeof chat.exitCode === 'number' ? `exited ${chat.exitCode}` : 'exited', tone: exitTone(chat.exitCode) }
    default: return { word: 'not started', tone: 'none' }
  }
}

/**
 * M97. The auto chip's tone, in the one vocabulary: a live run works, a
 * finished one is done (D7 — the word the chip already says stays), a stuck
 * one needs you, a stopped one has exited. Here rather than in the chat node
 * because `verify:rail state.2` keeps every state word inside this file.
 */
export function autoTone(state: 'running' | 'done' | 'stuck' | 'stopped'): Tone {
  switch (state) {
    case 'running': return 'working'
    case 'done': return 'done'
    case 'stuck': return 'needs-you'
    case 'stopped': return 'exited'
  }
}

/**
 * M543. A CLOUD LANE's state in this file's vocabulary (state.2): the word a
 * work card says beside the lane and the tone it paints. Ready is `done` in
 * tone — the agent's part is over and a check passed — but its word says
 * ready, because the person's part (review, merge) has not happened yet.
 */
export function cloudLaneWord(state: CloudLaneState): PanelStateWord {
  switch (state) {
    case 'dispatched': return { word: 'sent', tone: 'starting' }
    case 'working': return { word: 'working', tone: 'working' }
    case 'checks-running': return { word: 'checking', tone: 'working' }
    case 'ready': return { word: 'ready to review', tone: 'done' }
    case 'failed': return { word: 'checks failed', tone: 'needs-you' }
    case 'needs-you': return { word: 'needs you', tone: 'needs-you' }
    case 'merged': return { word: 'merged', tone: 'done' }
    case 'closed': return { word: 'closed', tone: 'exited' }
  }
}

/**
 * M258. THE MINIMAP'S LEGEND, in this file's vocabulary (state.2: no state
 * word is a literal outside panel-state.ts). The block styles a person meets
 * on the map, each with the word the rail and the frame already say. D7 adds
 * the done row so a finished item is not drawn as idle.
 */
export const MINIMAP_LEGEND: readonly { tone: Tone; word: string }[] = [
  { tone: 'working', word: 'working' }, { tone: 'needs-you', word: 'needs you' }, { tone: 'done', word: 'done' }, { tone: 'idle', word: 'idle' }, { tone: 'asleep', word: 'asleep' }
]

/**
 * M258. A DORMANT PANEL'S "LAST ACTIVE" SIGNAL — `paused 3m`, `idle 2d`.
 * Only from a KNOWN time: an absent, zero or future `at` is no answer and
 * says nothing (the three-state rule — a guessed "just now" would be a
 * confident wrong fact). `asleep` pauses; every other tone idles.
 */
export function lastActiveWord(input: { at?: number; now: number; tone: string }): string | undefined {
  const at = input.at
  if (at === undefined || !Number.isFinite(at) || at <= 0 || at > input.now) return undefined
  const s = (input.now - at) / 1000
  const age = s < 60 ? '<1m' : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`
  return `${input.tone === 'asleep' ? 'paused' : 'idle'} ${age}`
}
