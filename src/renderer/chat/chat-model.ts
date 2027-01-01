import { PLAN_TOOL, type ContentBlock, type TranscriptTurn } from '@shared/transcript'
import type { AgentBackend, AgentSessionSnapshot } from '@shared/agent-session'
import { BACKENDS, DEFAULT_BACKEND } from '@shared/agent-backends'
import type { ChatStateInput } from '@renderer/panels/panel-state'
import { toolFilePath, toolFilePaths } from '@shared/tool-index'
import { outwardClip } from '@shared/outward'
import { shortPath } from '@renderer/palette/panel-name'

/**
 * M73. THE CHAT PANEL'S MODEL — pure, plain-node checked in `verify:rail`.
 *
 * Three questions the component must not answer for itself: what rows a
 * transcript renders (and how a tool's result folds under its call), how the
 * message in flight merges with the turn the CLI has already confirmed so a
 * token never renders twice, and what the composer may do right now and why
 * not otherwise. The component (`ChatNode.tsx`) renders and moves focus.
 */

export type ChatRow =
  /** M167. `at` is the turn's record time when it has one; a live row has none — absent stays absent. */
  /** M322. `undelivered`: the transcript's sentence for a message the agent never received. */
  | { kind: 'user'; id: string; text: string; at?: number; undelivered?: string }
  | { kind: 'text'; id: string; turnId: string; text: string; live: boolean; at?: number }
  | { kind: 'thinking'; id: string; text: string; live: boolean }
  | {
      kind: 'tool'
      id: string
      name: string
      input: Record<string, unknown>
      /** Folded under the call by tool_use id; absent while the tool runs. */
      result?: { content: string; isError: boolean }
      live: boolean
      /** M77. The file this call names, when it names one — the `diff` verb's subject. */
      file?: string
      /** M168. The turn's record time, for a group's elapsed span; absent on a live row. */
      at?: number
    }
  | { kind: 'unknown'; id: string; kindName: string }
  /** M75. An attached image: its type and size, never the picture. */
  | { kind: 'image'; id: string; mediaType: string; size: number }

/** One block of the message in flight, its deltas accumulated. */
export interface LiveBlock {
  index: number
  block: ContentBlock
  text: string
}

export interface LiveMessage {
  messageId: string
  blocks: LiveBlock[]
}

function blockRows(turnId: string, blocks: readonly ContentBlock[], live: boolean, texts?: readonly string[], at?: number): ChatRow[] {
  const rows: ChatRow[] = []
  blocks.forEach((block, i) => {
    const id = `${turnId}:${i}`
    switch (block.type) {
      case 'text':
        rows.push({ kind: 'text', id, turnId, text: texts?.[i] ?? block.text, live, ...(at === undefined ? {} : { at }) })
        return
      case 'thinking':
        rows.push({ kind: 'thinking', id, text: texts?.[i] ?? block.text, live })
        return
      case 'tool_use':
        rows.push({ kind: 'tool', id: block.id || id, name: block.name, input: block.input, live, ...(at === undefined ? {} : { at }), ...((): { file?: string } => { const f = toolFilePath(block.input); return f === null ? {} : { file: f } })() })
        return
      case 'tool_result':
        // Folded below, never a row of its own.
        return
      case 'image':
        rows.push({ kind: 'image', id, mediaType: block.mediaType, size: block.size })
        return
      default:
        rows.push({ kind: 'unknown', id, kindName: block.kind })
    }
  })
  return rows
}

/**
 * Rows from the stored turns plus the message in flight.
 *
 * A `tool_result` block never becomes a row: it is folded under the tool row
 * whose id it names, wherever that row is. A user turn made only of results
 * therefore renders nothing of its own — the same fact the CLI's own UI
 * shows, the result under the call. A user turn with text is a user row.
 *
 * THE LIVE MERGE. The CLI emits the assistant record once per content block,
 * so the stored turn for the message in flight holds the blocks the CLI has
 * confirmed while the store's live message still holds their deltas. A live
 * block whose index the stored turn already covers is dropped; one beyond
 * it renders as live. Without this rule every completed block renders twice
 * — once as stored text, once as its own deltas — for as long as the turn
 * runs.
 */
export function chatRows(turns: readonly TranscriptTurn[], live: LiveMessage | null): ChatRow[] {
  const rows: ChatRow[] = []
  const toolRows = new Map<string, Extract<ChatRow, { kind: 'tool' }>>()
  let storedForLive = 0
  for (const turn of turns) {
    if (turn.role === 'user') {
      // M322. A message still WAITING is not history yet: it renders in the
      // composer's waiting list (editable), never in the well as if sent.
      if (turn.delivery === 'queued') continue
      const text = turn.blocks.filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text').map((b) => b.text).join('\n')
      if (text !== '') rows.push({ kind: 'user', id: turn.id, text, ...(typeof turn.at === 'number' ? { at: turn.at } : {}), ...(turn.delivery === 'not-delivered' ? { undelivered: turn.deliveryNote ?? 'not delivered: the agent never received this message' } : {}) })
      turn.blocks.forEach((b, i) => { if (b.type === 'image') rows.push({ kind: 'image', id: `${turn.id}:${i}`, mediaType: b.mediaType, size: b.size }) })
      for (const block of turn.blocks) {
        if (block.type !== 'tool_result') continue
        const row = toolRows.get(block.toolUseId)
        if (row) row.result = { content: block.content, isError: block.isError }
      }
      continue
    }
    if (live !== null && turn.id === live.messageId) storedForLive = turn.blocks.length
    for (const row of blockRows(turn.id, turn.blocks, false, undefined, typeof turn.at === 'number' ? turn.at : undefined)) {
      rows.push(row)
      if (row.kind === 'tool') toolRows.set(row.id, row)
    }
  }
  if (live !== null) {
    const pending = live.blocks.filter((b) => b.index >= storedForLive)
    const blocks = pending.map((b) => b.block)
    const texts = pending.map((b) => b.text)
    for (const row of blockRows(live.messageId, blocks, true, texts)) {
      rows.push(row)
      if (row.kind === 'tool') toolRows.set(row.id, row)
    }
  }
  return rows
}

/**
 * M279. WHAT A WORKING CHAT IS DOING, from the message in flight: the LAST
 * live block decides. A `tool_use` block with no result yet is the tool
 * running (`Edit server.ts`); a `thinking` block is the model thinking; text
 * is the answer streaming and reads as nothing extra — the state word
 * already says `working`. Null when nothing is in flight.
 *
 * Renderer-DERIVED, not a backend state: main exposes no phase channel (the
 * plan's gap table), and this is the honest projection of the stream the
 * CLI already sends. Pure, so `verify:rail` can pin it.
 */
export type ChatPhase =
  | { kind: 'thinking' }
  | { kind: 'tool'; name: string; file?: string }
  | { kind: 'answering' }

export function chatPhase(live: LiveMessage | null): ChatPhase | null {
  if (live === null || live.blocks.length === 0) return null
  const last = live.blocks[live.blocks.length - 1]!.block
  if (last.type === 'thinking') return { kind: 'thinking' }
  if (last.type === 'tool_use') {
    const file = toolFilePath(last.input)
    return { kind: 'tool', name: last.name, ...(file === null ? {} : { file }) }
  }
  if (last.type === 'text') return { kind: 'answering' }
  return null
}

/** The phase as the frame's chrome says it beside the state word; '' for nothing worth a word. */
export function chatPhaseWord(phase: ChatPhase | null): string {
  if (phase === null || phase.kind === 'answering') return ''
  if (phase.kind === 'thinking') return 'thinking'
  return phase.file === undefined ? phase.name : `${phase.name} ${shortPath(phase.file)}`
}

export const REASON_CHAT_STREAMING = 'the agent is still answering; interrupt it, or wait'
/**
 * M77. Whether this chat's agent has RUN — the one definition `Open review`
 * gates on in the pane and the palette: a process alive, a result seen this
 * launch, a durable meta line with turns, or a user text turn in the file.
 */
export function chatHasRun(state: { snapshot: AgentSessionSnapshot | null; turns: readonly TranscriptTurn[]; meta?: { turns: number } }): boolean {
  const snap = state.snapshot
  const alive = snap !== null && snap.pid !== undefined && snap.status !== 'exited' && snap.status !== 'disposed'
  return alive || (snap !== null && snap.turns > 0) || (state.meta?.turns ?? 0) > 0 || state.turns.some((t) => t.role === 'user' && t.blocks.some((b) => b.type === 'text'))
}

/**
 * M76 / M358. The deny messages live beside PLAN_TOOL in shared/transcript.ts
 * since M488, so main's MCP answer says the same words the canvas does.
 */
export { DENY_MESSAGE, KEEP_PLANNING_MESSAGE, denyMessageFor } from '@shared/transcript'
/** M76. A question is open: the composer names the fix, which is above it. */
/** M119. The row's label, not `claude`: acp is the first other row that asks. */
// M358. A plan is approved or sent back, never "allowed or denied".
export const reasonChatPending = (label: string, toolName?: string): string =>
  toolName === PLAN_TOOL ? `${label} has a plan waiting; approve it or keep planning above` : `${label} is waiting for your answer; allow or deny above`
export const reasonChatHandshake = (label: string): string => `waiting for ${label} to open its session. The first message goes when it answers`
export const REASON_CHAT_HANDSHAKE_INTERRUPT = 'the agent has not opened its session yet; close the panel to stop it'
/** M99: claude's own `noCli` row, under the name every M73 door imports. */
export const REASON_CHAT_NO_CLAUDE = BACKENDS.claude.reasons.noCli
export const REASON_CHAT_IDLE = 'nothing is in flight'
export { REASON_CODEX_NO_INTERRUPT } from '@shared/agent-session'

export interface ComposerArm {
  enabled: boolean
  reason?: string
}

/**
 * What the composer may do. Send is refused BY NAME mid-turn (a second
 * message would queue — the runtime allows it, but a composer that accepts
 * input while the answer streams is the one that sends a half-typed line);
 * Interrupt is enabled only mid-turn; with no claude on the PATH Send names
 * the fix. Before any answer from main and after an exit, Send is enabled:
 * the first send is what starts the process, and a send after an exit is
 * what resumes it.
 */
/**
 * M322. THE TWO MID-TURN VERBS, beside the composer's Send and Interrupt
 * (whose arms stay exactly as M73–M169 pinned them). `queue` is Send after
 * this turn: the message waits in the list, editable, and goes when the turn
 * ends. `correct` is Stop and send: the message goes FIRST and the turn is
 * interrupted — offered only where the row has an interrupt door, and named
 * otherwise, never enabled to a queue that only looks like a stop. Both need
 * a turn in flight and no question open (the question is answered first).
 */
export function composerMidTurn(
  snapshot: AgentSessionSnapshot | null,
  claudeAvailable: boolean,
  backend: AgentBackend = DEFAULT_BACKEND
): { queue: ComposerArm; correct: ComposerArm } {
  const row = BACKENDS[backend]
  const idle: ComposerArm = { enabled: false, reason: REASON_CHAT_IDLE }
  if (!claudeAvailable || !composerLive(snapshot) || snapshot === null) return { queue: idle, correct: idle }
  if (snapshot.pending.length > 0) {
    const pending: ComposerArm = { enabled: false, reason: reasonChatPending(row.label, snapshot.pending[0]?.toolName) }
    return { queue: pending, correct: pending }
  }
  return {
    queue: { enabled: true },
    correct: row.interrupts ? { enabled: true } : { enabled: false, reason: `${row.reasons.noInterrupt}. Send after this turn instead` }
  }
}

/** M322. The waiting list as the composer renders it: main's order, the correction first, each row's image count and words. */
export interface QueueRow {
  turnId: string
  text: string
  images: number
  editable: boolean
  /** What the row's tag says: why it waits, or that it is a correction or the auto run's. */
  tag: string
}
export function queueRows(snapshot: AgentSessionSnapshot | null): QueueRow[] {
  return (snapshot?.queue ?? []).map((q) => ({
    turnId: q.turnId,
    text: q.text,
    images: q.images.length,
    editable: q.auto !== true,
    tag: q.correction === true ? 'next, after the stop' : q.auto === true ? 'auto run' : q.reason === 'concurrency' ? 'waiting for a free agent' : q.reason === 'with-you' ? 'when you hand it back' : 'after this turn'
  }))
}

/**
 * M322. The messages a person actually SENT, for every count that means
 * "turns": a waiting or undelivered message is not a turn the agent had.
 */
export function deliveredUserTurns(turns: readonly TranscriptTurn[]): number {
  return turns.filter((t) => t.role === 'user' && t.delivery === undefined && t.blocks.some((b) => b.type === 'text')).length
}

/**
 * M169 (the Act II critic). ONE predicate for "a turn is in flight": the
 * composer's Send/Interrupt arms and the well's `--live` class both read it,
 * so Send can never be hidden while it is enabled. `starting` counts only as
 * the first turn's spawn with nothing queued (M90's reading); a restored
 * chat's `starting` with turns behind it is a send the person may still make.
 */
export function composerLive(snapshot: AgentSessionSnapshot | null): boolean {
  return snapshot !== null && (snapshot.status === 'streaming' || (snapshot.status === 'starting' && snapshot.queued === 0 && snapshot.turns === 0 && snapshot.pid !== undefined))
}

/**
 * #13. THE COMPOSER'S ONE STATUS LINE. Sending, answering, attachments ready,
 * the first message's memories and a session grant used to be separate notes
 * that each appeared and vanished ABOVE the textarea — so the well grew and
 * shrank as a turn ran (the memory note left when the first answer ended, a
 * grant note arrived mid-answer) and the text a person was typing moved under
 * their cursor. They are one line of fixed height now, and one fact wins by
 * this order: the turn in flight (what Stop does), the send in flight, what
 * is attached, what the first message will carry, a grant in use, then ready.
 * `kind` is the DOM hook; `text` is what a person reads.
 */
export type ComposerStatusKind = 'answering' | 'sending' | 'attached' | 'memory' | 'memory-unresolved' | 'grant' | 'unavailable' | 'failed' | 'ready'

/* RL3. What the agent said when its last turn ended in an error. A CLI that
   cannot reach its API ends the turn with is_error and "API Error: Connection
   error." as its result; that line was dropped and the task sat at Ready with
   nothing said. A reach failure names the fix; any other error is quoted. */
const UNREACHABLE = /connection error|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|getaddrinfo|network|fetch failed/i
export function turnFailedSentence(reason: string | undefined): string {
  const said = (reason ?? '').trim()
  // A bare subtype ("success", "error_during_execution") is a code, not words.
  const quoted = said === '' || /^[a-z_]+$/.test(said) ? '' : ` It said: "${said}"`
  if (UNREACHABLE.test(said)) return `The agent could not reach its service, so the last turn failed. Check your internet connection (or proxy or VPN), then send again.${quoted}`
  return `The last turn ended in an error.${quoted === '' ? ' Send again to retry.' : `${quoted}. Send again to retry.`}`
}
export function composerStatus(input: {
  live: boolean
  sending: boolean
  sendEnabled: boolean
  sendReason?: string
  interruptEnabled: boolean
  interruptReason?: string
  /** M315. The agent is waiting on the person (a permission question) — not answering. */
  waiting?: boolean
  attachments: number
  memory?: string
  memoryUnresolved?: string
  grant?: string
  /** RL3. The last turn ended in an error; what it said (turnFailedSentence words it). */
  failed?: string
}): { kind: ComposerStatusKind; text: string } {
  const attached = input.attachments === 0 ? '' : `${input.attachments} attachment${input.attachments === 1 ? '' : 's'} ready`
  if (input.live) {
    // M315. A turn that is waiting on the PERSON is not "answering": the
    // footer said the agent was busy while it was blocked on them.
    if (input.waiting === true) return { kind: 'answering', text: 'Waiting for your answer above' + (attached === '' ? '' : ` · ${attached}, sent with your next message`) }
    const stop = input.interruptEnabled ? 'Answering. Stop interrupts' : `Answering. ${input.interruptReason ?? 'it cannot be interrupted from here'}`
    return { kind: 'answering', text: attached === '' ? stop : `${stop} · ${attached}, sent with your next message` }
  }
  if (input.sending) return { kind: 'sending', text: 'Sending…' }
  if (!input.sendEnabled) return { kind: 'unavailable', text: input.sendReason ?? 'this chat cannot send right now' }
  if (input.failed !== undefined) return { kind: 'failed', text: turnFailedSentence(input.failed) + (attached === '' ? '' : ` · ${attached} ready`) }
  if (attached !== '') return { kind: 'attached', text: `${attached} goes with your next message` }
  if (input.memoryUnresolved !== undefined) return { kind: 'memory-unresolved', text: `no memories can go with this message: ${input.memoryUnresolved}` }
  if (input.memory !== undefined) return { kind: 'memory', text: input.memory }
  if (input.grant !== undefined) return { kind: 'grant', text: input.grant }
  return { kind: 'ready', text: 'Ready. ⌘↩ sends' }
}

/**
 * #14. WHAT WILL HAPPEN, in words, before the action's text. A decision reads
 * "ada asks to run a command in terminal-canvas" and then shows the command;
 * the code block alone made a person parse a shell line to learn the verb.
 * Keyed on the tool names the CLIs send; anything unknown says its own name
 * rather than a guess.
 */
export function approvalHeadline(toolName: string): string {
  switch (toolName) {
    case 'Bash': case 'shell': case 'exec_command': return 'run a command'
    case 'Edit': case 'MultiEdit': case 'apply_patch': return 'edit a file'
    case 'Write': return 'write a file'
    case 'Read': return 'read a file'
    case 'NotebookEdit': return 'edit a notebook'
    case 'WebFetch': return 'fetch a web page'
    case 'WebSearch': return 'search the web'
    case 'Glob': case 'Grep': return 'search files'
    // M358. Allowing ExitPlanMode is approving the plan it carries.
    case 'ExitPlanMode': return 'start on this plan'
    default: return `use ${toolName}`
  }
}

export function composerState(
  snapshot: AgentSessionSnapshot | null,
  claudeAvailable: boolean,
  backend: AgentBackend = DEFAULT_BACKEND
): { send: ComposerArm; interrupt: ComposerArm } {
  const row = BACKENDS[backend]
  // M90. `claudeAvailable` is the panel's OWN backend's availability: the
  // caller passes codex's for a codex panel. The reason is the row's.
  if (!claudeAvailable) {
    return { send: { enabled: false, reason: row.reasons.noCli }, interrupt: { enabled: false, reason: REASON_CHAT_IDLE } }
  }
  // M90. A backend with no interrupt door: mid-turn the verb stays, disabled
  // with the fix (closing the panel kills the process), never enabled to a no-op.
  const noInterrupt: ComposerArm = row.interrupts ? { enabled: true } : { enabled: false, reason: row.reasons.noInterrupt }
  const streaming = composerLive(snapshot)
  if (snapshot !== null && snapshot.pending.length > 0) return { send: { enabled: false, reason: reasonChatPending(row.label, snapshot.pending[0]?.toolName) }, interrupt: noInterrupt }
  // M119. A handshake in flight is its own state: Send waits, Interrupt cannot reach a session that has not opened (the manager refuses it), so both say so.
  if (snapshot !== null && snapshot.awaitingHandshake === true) return { send: { enabled: false, reason: reasonChatHandshake(row.label) }, interrupt: { enabled: false, reason: REASON_CHAT_HANDSHAKE_INTERRUPT } }
  if (streaming) return { send: { enabled: false, reason: REASON_CHAT_STREAMING }, interrupt: noInterrupt }
  return { send: { enabled: true }, interrupt: { enabled: false, reason: REASON_CHAT_IDLE } }
}

/**
 * The vocabulary's input from a snapshot. `hasHistory` is whether the
 * transcript holds turns: with no process that reads `asleep` rather than
 * `not started`. Undefined only when main has not answered AND there is
 * nothing to show.
 */
export function chatStateInput(snapshot: AgentSessionSnapshot | null, hasHistory = false): ChatStateInput | undefined {
  if (snapshot === null) return hasHistory ? { status: 'not-started', pending: 0, hasHistory: true } : undefined
  return {
    status: snapshot.status,
    pending: snapshot.pending.length,
    ...(snapshot.exitCode === undefined ? {} : { exitCode: snapshot.exitCode }),
    ...(hasHistory ? { hasHistory: true } : {})
  }
}

/**
 * A tool call's one-line argument. A PATH is shortened from the LEFT so the
 * file name survives (brief principle 3: a row that begins with
 * `/private/var/folders/…` is wrong); a command is cut from the right.
 */
/**
 * M162. Whether `toolArgument`'s text is CODE — a path, a command, a
 * pattern or a URL — and so set in the mono face, or a sentence (a Task's
 * `description`, a search's `query`) set in the UI face. The Act 0 critic
 * found the M162 sweep had put a Task description in mono by styling the
 * argument's class; the face is decided here, once, from the same keys.
 */
export function toolArgumentIsCode(input: Record<string, unknown>): boolean {
  const pathLike = input.file_path ?? input.path ?? input.notebook_path
  if (typeof pathLike === 'string') return true
  return typeof (input.command ?? input.pattern ?? input.url) === 'string'
}

export function toolArgument(input: Record<string, unknown>, keep = 2): string {
  const pathLike = input.file_path ?? input.path ?? input.notebook_path
  if (typeof pathLike === 'string') return shortPath(pathLike, keep)
  const first = input.command ?? input.pattern ?? input.url ?? input.description ?? input.query
  if (typeof first === 'string') return first.length > 96 ? outwardClip(first, 94) : first
  // M358. A plan's row-sized argument is its first line (a heading, usually).
  if (typeof input.plan === 'string') {
    const line = input.plan.split('\n').map((l) => l.replace(/^#+\s*/, '').trim()).find((l) => l !== '') ?? 'a plan'
    return line.length > 96 ? outwardClip(line, 94) : line
  }
  const files = toolFilePaths(input)
  if (files.length > 0) return `${shortPath(files[0]!, keep)}${files.length === 1 ? '' : ` and ${files.length - 1} more`}`
  const keys = Object.keys(input)
  return keys.length === 0 ? '' : keys.join(', ')
}

/**
 * Approval detail (#17). The request's action IN FULL — what a person is
 * actually allowing — never `toolArgument`'s row-sized cut: a command
 * truncated at 96 characters hides exactly the tail a reviewer needs (`&& rm
 * -rf …`), and a path shortened from the left hides which checkout it is in.
 * `action` is the primary key's whole value; `rest` is every OTHER key of the
 * input, pretty-printed, so an Edit's old/new strings or a Write's content are
 * inspectable before the allow rather than after. `rest` is absent when the
 * primary key was the whole input (a plain Bash call), so the layout does not
 * repeat the command under a second heading.
 */
export function approvalAction(input: Record<string, unknown>): { action: string; code: boolean; rest?: string } {
  // M358. A plan is prose to read whole, never a JSON-escaped string.
  if (typeof input.plan === 'string' && Object.keys(input).every((k) => k === 'plan')) return { action: input.plan, code: false }
  const primaryKey = ['command', 'file_path', 'path', 'notebook_path', 'url', 'pattern', 'query', 'description']
    .find((k) => typeof input[k] === 'string')
  // `description` is the request's own prose and is shown as context, so it
  // never counts as "the rest" of an input whose primary is something else.
  const others = Object.keys(input).filter((k) => k !== primaryKey && !(k === 'description' && primaryKey !== 'description'))
  const rest = others.length === 0 ? undefined : JSON.stringify(Object.fromEntries(others.map((k) => [k, input[k]])), null, 2)
  if (primaryKey === undefined) return { action: rest ?? '', code: true }
  return { action: input[primaryKey] as string, code: toolArgumentIsCode(input), ...(rest === undefined ? {} : { rest }) }
}

/**
 * M168. TOOL ROWS AS ONE ROW EACH, AND CONSECUTIVE ROWS AS ONE GROUP (the
 * brief: "worked for 2m · 6 tools", collapsed by default). Pure over the rows
 * `chatRows` built: a run of two or more `tool` rows folds into a `tools`
 * group; a lone tool row stays a row (no header for one); every other row
 * passes through in order. The elapsed span is the first and last tool's
 * record times among the STAMPED rows (a live row has none yet); a group with
 * fewer than two stamps says how many tools, never a number it made up.
 */
export type ToolRowOf = Extract<ChatRow, { kind: 'tool' }>
export type ChatGroup = ChatRow | { kind: 'tools'; id: string; rows: ToolRowOf[]; elapsedMs?: number }

export function toolGroups(rows: readonly ChatRow[]): ChatGroup[] {
  const out: ChatGroup[] = []
  let run: ToolRowOf[] = []
  const flush = (): void => {
    if (run.length === 0) return
    if (run.length === 1) { out.push(run[0]); run = []; return }
    // The first and the last STAMPED rows: a live last row has no stamp yet,
    // and the span to the last one that does is still a true span.
    const stamped = run.filter((r) => r.at !== undefined)
    const first = stamped[0]?.at
    const last = stamped[stamped.length - 1]?.at
    // Under a second is the same turn's stamp on every row: no span, the count alone.
    const elapsed = stamped.length >= 2 && first !== undefined && last !== undefined && last - first >= 1000 ? { elapsedMs: last - first } : {}
    out.push({ kind: 'tools', id: `tools:${run[0].id}`, rows: run, ...elapsed })
    run = []
  }
  for (const row of rows) {
    if (row.kind === 'tool') { run.push(row); continue }
    flush()
    out.push(row)
  }
  flush()
  return out
}

/** M168. The VERB a tool row leads with: a family word for the CLI's own tool names, else the name as given. */
export function toolVerb(name: string): string {
  switch (name) {
    case 'Read': case 'NotebookRead': return 'Read'
    case 'Edit': case 'Write': case 'MultiEdit': case 'NotebookEdit': return 'Edit'
    case 'Bash': case 'Shell': case 'Run': return 'Run'
    case 'Grep': case 'Glob': case 'WebSearch': case 'Search': return 'Search'
    default: return name
  }
}

/** M168. The state pill's word: three states, never a blank. */
export function toolState(row: ToolRowOf): 'running' | 'done' | 'error' | 'no result' {
  if (row.result !== undefined) return row.result.isError ? 'error' : 'done'
  // A stored call with no result — an interrupted turn, a budget stop, an
  // exit, a truncated transcript — never READ `done` (the Act II critic).
  return row.live ? 'running' : 'no result'
}

/**
 * M260. `worked for 2m · Edited 2 files · Ran 1 command` — the header's
 * words, one phrase per verb family the group actually ran (never a bare
 * count of rows, which said nothing an activity rail is for). A verb that
 * names files (Edit, Read) counts DISTINCT files, since three edits to one
 * file is one file touched; a verb with no file (Run, Search, anything else)
 * counts calls. Without a span, the phrases alone.
 */
function toolGroupPhrase(verb: string, calls: number, files: number): string {
  if (verb === 'Edit') return `Edited ${files || calls} file${(files || calls) === 1 ? '' : 's'}`
  if (verb === 'Read') return `Read ${files || calls} file${(files || calls) === 1 ? '' : 's'}`
  if (verb === 'Run') return `Ran ${calls} command${calls === 1 ? '' : 's'}`
  if (verb === 'Search') return `Searched ${calls} time${calls === 1 ? '' : 's'}`
  return `${calls} ${verb}${calls === 1 ? '' : 's'}`
}

export function toolGroupLabel(group: Extract<ChatGroup, { kind: 'tools' }>): string {
  const byVerb = new Map<string, { calls: number; files: Set<string> }>()
  for (const row of group.rows) {
    const verb = toolVerb(row.name)
    const entry = byVerb.get(verb) ?? { calls: 0, files: new Set<string>() }
    entry.calls += 1
    if (row.file !== undefined) entry.files.add(row.file)
    byVerb.set(verb, entry)
  }
  const summary = [...byVerb.entries()].map(([verb, { calls, files }]) => toolGroupPhrase(verb, calls, files.size)).join(' · ')
  if (group.elapsedMs === undefined) return summary
  const s = Math.round(group.elapsedMs / 1000)
  const span = s < 60 ? `${s}s` : `${Math.round(s / 60)}m`
  return `worked for ${span} · ${summary}`
}

/** M169. The composer's rows: two at rest, one per line of the draft, six at most — pure, so the node only renders it. */
export function composerRows(text: string): number {
  const lines = text === '' ? 1 : text.split('\n').length
  return Math.min(6, Math.max(2, lines))
}
