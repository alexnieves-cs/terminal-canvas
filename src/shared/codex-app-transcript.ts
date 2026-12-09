import type { AgentOptions, TokenTotals } from './cost'
import type { ContentBlock, TranscriptEvent, OutgoingImage } from './transcript'
import { isRecord } from './guards'

/**
 * M722. THE CODEX APP-SERVER CODEC — `codex app-server` (JSON-RPC over
 * stdio, both directions, one resident process) to the SAME
 * `TranscriptEvent` union claude's stream, codex's `exec --json` and ACP
 * parse to, plus the lines the app writes back. The second door onto codex:
 * `codex exec` (one process per turn, `shared/codex-transcript.ts`) has no
 * interrupt, no permission question, no appended prompt and no image block,
 * and every one of those is a request or a parameter here.
 *
 * Shapes are from codex-cli 0.174.0's own generated schema
 * (`codex app-server generate-ts`) and recordings in
 * `scripts/fixtures/agent-session/codex-app/`: the handshake, an interrupt, a
 * resume and a resume of a thread that does not exist are recorded; a whole
 * turn's items are written from the schema, because the recording machine
 * could not reach the model (`turn.log` says which lines are which).
 *
 * The protocol, and where each part lives:
 *   - `initialize` (a request) then `initialized` (a NOTIFICATION the server
 *     waits for). The handshake writes the first; `openSession` writes the
 *     second in front of `thread/start` / `thread/resume`, so the manager's
 *     sequential handshake (M119) carries it unchanged.
 *   - A conversation is a THREAD (`thread/start` mints its id — adopted —
 *     and `thread/resume` names it again). A message is `turn/start`; its
 *     answer only names the turn's id, and the turn ENDS on the
 *     `turn/completed` notification. The turn id is kept in the state
 *     because `turn/interrupt` must name it.
 *   - Text arrives as `item/agentMessage/delta`s and is then stated whole in
 *     `item/completed` (`agentMessage.text`), which is what is stored — the
 *     deltas are only the live view, as with ACP.
 *   - A command, a file change and an MCP call are ITEMS: `item/started` is
 *     the tool_use, `item/completed` the tool_result.
 *   - The server REQUESTS approval (`item/commandExecution/requestApproval`,
 *     `item/fileChange/requestApproval`) with an id of its own; the answer is
 *     `{ decision }` — `accept`, `acceptForSession` (M98's grant, the
 *     vendor's own word) or `decline`.
 *   - Usage is `thread/tokenUsage/updated`'s `last` breakdown, kept until
 *     the turn completes. No dollar figure: the row says `reportsCost: false`.
 *
 * Absent / malformed / unknown, as everywhere: a broken line is `malformed`,
 * a response nobody asked for is `unknown`, a server request this client has
 * no answer for (`item/permissions/requestApproval`,
 * `item/tool/requestUserInput`, the legacy `execCommandApproval`) is
 * `unknown` BY METHOD and never answered, and the server's many housekeeping
 * notifications are `ignored` by method.
 *
 * Pure: no `electron`, no `node:*`; imports types only.
 */

/** The requests the client makes; a response is read by which of these it answers. */
export type CodexAppMethod = 'initialize' | 'thread/start' | 'thread/resume' | 'turn/start' | 'turn/interrupt'

export interface CodexAppState {
  /** id → the method asked, for every request not yet answered. */
  pending: Record<number, CodexAppMethod>
  /** The next JSON-RPC id the encoders mint. */
  nextId: number
  /** The thread id, once minted (thread/start) or named (thread/resume). */
  threadId: string
  /** The running turn's id, from turn/start's answer or turn/started; '' between turns. */
  turnId: string
  /** A `thread/resume` is pending: anything turn-shaped is history. */
  loading: boolean
  /** The current message's accumulated deltas (the live view). */
  text: string
  /** A `message-start` has been emitted for the accumulating text. */
  open: boolean
  messageId: string
  /** The turn's usage, from the last `thread/tokenUsage/updated`. */
  usage?: TokenTotals
}

export function freshCodexAppState(): CodexAppState {
  return { pending: {}, nextId: 1, threadId: '', turnId: '', loading: false, text: '', open: false, messageId: '' }
}

/** Record a request the caller wrote, so its response is read by method. A resume names its thread HERE, like ACP's load. */
export function noteCodexAppRequest(state: CodexAppState, id: number, method: CodexAppMethod, threadId?: string): CodexAppState {
  return {
    ...state,
    pending: { ...state.pending, [id]: method },
    nextId: Math.max(state.nextId, id + 1),
    ...(method === 'thread/resume' ? { loading: true, threadId: threadId ?? state.threadId } : {})
  }
}

/* ------------------------------------------------------------------------ */
/* The stdin direction                                                       */
/* ------------------------------------------------------------------------ */

const rpc = (id: number, method: string, params: Record<string, unknown>): string =>
  JSON.stringify({ id, method, params })

/** `capabilities: null` — no experimental API is opted into; every method used here is the stable v2 surface. */
export function codexAppInitialize(id: number): string {
  return rpc(id, 'initialize', { clientInfo: { name: 'terminal-canvas', title: 'Terminal Canvas', version: '6' }, capabilities: null })
}

/** The notification the server waits for after `initialize`'s answer. */
export const CODEX_APP_INITIALIZED = JSON.stringify({ method: 'initialized' })

/** What a thread is opened with: the folder, the sandbox and approval policy, the model, an appended prompt. */
export interface CodexAppThreadOptions {
  cwd: string
  agentOptions?: AgentOptions
  /** M81's supervisor prompt — `developerInstructions`, which rides every start AND resume like claude's flag. */
  appendSystemPrompt?: string
  /** M120. A chat with no place: the sandbox is read-only whatever the options say. */
  sandbox?: boolean
}

/**
 * The defaults are the safe pair: `on-request` approvals (so the host is
 * asked — the row's `asksPermission`) and a `workspace-write` sandbox.
 * `never` stays a choice the person makes in the spawn sheet's codex flags.
 */
function threadParams(o: CodexAppThreadOptions): Record<string, unknown> {
  const opts = o.agentOptions ?? {}
  return {
    cwd: o.cwd,
    approvalPolicy: opts.approvalPolicy ?? 'on-request',
    sandbox: o.sandbox === true ? 'read-only' : (opts.sandbox ?? 'workspace-write'),
    ...(opts.model === undefined || opts.model === '' ? {} : { model: opts.model }),
    ...(o.appendSystemPrompt === undefined ? {} : { developerInstructions: o.appendSystemPrompt })
  }
}

export function codexAppThreadStart(id: number, o: CodexAppThreadOptions): string {
  return rpc(id, 'thread/start', threadParams(o))
}

export function codexAppThreadResume(id: number, threadId: string, o: CodexAppThreadOptions): string {
  // `excludeTurns`: the transcript file already holds every turn, and 0.174.0
  // names full-history hydration deprecated (`deprecationNotice`, resume.log).
  return rpc(id, 'thread/resume', { threadId, excludeTurns: true, ...threadParams(o) })
}

/**
 * A message. Text first, then each image as a data URL (`{ type: 'image',
 * url }`), the order the claude encoder keeps. Images are unmeasured, so the
 * row says `images: false` and the manager refuses them before here; the
 * encoder still writes them correctly for the day someone measures it.
 */
export function codexAppTurnStart(id: number, threadId: string, text: string, images: readonly OutgoingImage[] = []): string {
  const textItems = text === '' && images.length > 0 ? [] : [{ type: 'text', text, text_elements: [] }]
  return rpc(id, 'turn/start', {
    threadId,
    input: [...textItems, ...images.map((img) => ({ type: 'image', url: `data:${img.mediaType};base64,${img.base64}` }))]
  })
}

export function codexAppTurnInterrupt(id: number, threadId: string, turnId: string): string {
  return rpc(id, 'turn/interrupt', { threadId, turnId })
}

/** The approval decision: a grant is `acceptForSession`, the vendor's own word for M98's. */
export function codexAppDecision(answer: { allow: boolean }, grant: boolean): 'accept' | 'acceptForSession' | 'decline' {
  if (!answer.allow) return 'decline'
  return grant ? 'acceptForSession' : 'accept'
}

/** The answer to an approval request; the id goes back as the number it was. */
export function codexAppApprovalAnswer(requestId: string, decision: string): string {
  const n = Number(requestId)
  const id: number | string = requestId !== '' && Number.isFinite(n) && String(n) === requestId ? n : requestId
  return JSON.stringify({ id, result: { decision } })
}

/* ------------------------------------------------------------------------ */
/* The stdout direction                                                      */
/* ------------------------------------------------------------------------ */

const PREVIEW_MAX = 80
const OUTPUT_MAX = 20_000
const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

let messageSeq = 0
const nextMessageId = (): string => `cxa-m-${++messageSeq}`

/**
 * Housekeeping the server sends that carries nothing a chat stores. A new
 * method outside this list and outside the handled ones is `unknown`, which
 * is counted — loud enough to notice a protocol change, never a failure.
 */
const IGNORED_NOTIFICATIONS = new Set([
  'thread/started', 'thread/status/changed', 'thread/goal/cleared', 'thread/goal/updated', 'thread/name/updated', 'thread/archived', 'thread/unarchived', 'thread/closed', 'thread/compacted',
  'turn/started', 'turn/diff/updated', 'turn/plan/updated', 'configWarning', 'warning', 'deprecationNotice', 'remoteControl/status/changed',
  'serverRequest/resolved', 'account/updated', 'account/rateLimits/updated', 'account/login/completed', 'mcpServer/startupStatus/updated',
  'mcpServer/oauthLogin/completed', 'skills/changed', 'model/rerouted', 'item/reasoning/summaryTextDelta', 'item/reasoning/summaryPartAdded',
  'item/reasoning/textDelta', 'item/commandExecution/outputDelta', 'item/commandExecution/terminalInteraction', 'item/fileChange/outputDelta',
  'item/plan/delta', 'item/mcpToolCall/progress', 'hook/started', 'hook/completed', 'error'
])

/** The item types that are a TOOL: started is the use, completed the result. */
const TOOL_ITEMS = new Set(['commandExecution', 'fileChange', 'mcpToolCall', 'dynamicToolCall', 'webSearch'])

interface Out { events: TranscriptEvent[]; state: CodexAppState }

/** Parse ONE server line against the state. Never throws. */
export function parseCodexAppLine(line: string, state: CodexAppState): Out {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return { events: [{ type: 'malformed', preview: line.slice(0, PREVIEW_MAX) }], state }
  }
  if (!isRecord(raw)) return { events: [{ type: 'malformed', preview: line.slice(0, PREVIEW_MAX) }], state }
  const method = str(raw.method)
  const hasId = typeof raw.id === 'number' || typeof raw.id === 'string'
  if (method === undefined && hasId) return response(raw, state)
  if (method !== undefined && hasId) return request(raw, method, state)
  if (method !== undefined) return notification(raw, method, state)
  return { events: [{ type: 'malformed', preview: line.slice(0, PREVIEW_MAX) }], state }
}

function response(raw: Record<string, unknown>, state: CodexAppState): Out {
  const id = typeof raw.id === 'number' ? raw.id : Number(raw.id)
  const asked = state.pending[id]
  if (asked === undefined) return { events: [{ type: 'unknown', kind: `response/${String(raw.id)}` }], state }
  const pending = { ...state.pending }
  delete pending[id]
  const next: CodexAppState = { ...state, pending }
  if (isRecord(raw.error)) {
    // An interrupt the server refused (the turn had already ended) is not a
    // failed turn: the turn's own completion says how it ended.
    if (asked === 'turn/interrupt') return { events: [{ type: 'ignored', kind: 'response/turn/interrupt/error' }], state: next }
    const message = str(raw.error.message) ?? `${asked} failed`
    const flushed = flushText(next, undefined)
    return {
      events: [...flushed.events, { type: 'result', ok: false, subtype: 'error', error: asked === 'thread/resume' ? `thread/resume failed: ${message}` : message }],
      state: { ...flushed.state, loading: asked === 'thread/resume' ? false : next.loading, turnId: asked === 'turn/start' ? '' : next.turnId, usage: undefined }
    }
  }
  const result = isRecord(raw.result) ? raw.result : {}
  switch (asked) {
    case 'initialize': {
      // "terminal-canvas/0.174.0 (…)": the server's version is the first token after the slash.
      const agent = str(result.userAgent) ?? ''
      const version = /^[^/]+\/([^\s]+)/.exec(agent)?.[1]
      return { events: [{ type: 'session', sessionId: '', ...(version === undefined ? {} : { version }), negotiated: { loadSession: true } }], state: next }
    }
    case 'thread/start':
    case 'thread/resume': {
      const thread = isRecord(result.thread) ? result.thread : {}
      const threadId = str(thread.id) ?? (asked === 'thread/resume' ? next.threadId : '')
      if (threadId === '') return { events: [{ type: 'malformed', preview: `${asked} answered with no thread id` }], state: next }
      const model = str(result.model)
      return { events: [{ type: 'session', sessionId: threadId, ...(model === undefined ? {} : { model }) }], state: { ...next, threadId, loading: false } }
    }
    case 'turn/start': {
      const turn = isRecord(result.turn) ? result.turn : {}
      return { events: [{ type: 'ignored', kind: 'response/turn/start' }], state: { ...next, turnId: str(turn.id) ?? next.turnId } }
    }
    case 'turn/interrupt':
      return { events: [{ type: 'ignored', kind: 'response/turn/interrupt' }], state: next }
  }
}

/** A server → client REQUEST (it has an id the client must answer). */
function request(raw: Record<string, unknown>, method: string, state: CodexAppState): Out {
  const params = isRecord(raw.params) ? raw.params : {}
  if (method === 'item/commandExecution/requestApproval') {
    const command = str(params.command)
    return {
      events: [{
        type: 'permission-request',
        requestId: String(raw.id),
        toolName: 'shell',
        input: { ...(command === undefined ? {} : { command }), ...(str(params.cwd) === undefined ? {} : { cwd: str(params.cwd) }) },
        description: str(params.reason) ?? command,
        toolUseId: str(params.itemId)
      }],
      state
    }
  }
  if (method === 'item/fileChange/requestApproval') {
    const root = str(params.grantRoot)
    return {
      events: [{
        type: 'permission-request',
        requestId: String(raw.id),
        toolName: 'edit',
        input: root === undefined ? {} : { grantRoot: root },
        description: str(params.reason) ?? 'apply a file change',
        toolUseId: str(params.itemId)
      }],
      state
    }
  }
  return { events: [{ type: 'unknown', kind: `request/${method}` }], state }
}

function notification(raw: Record<string, unknown>, method: string, state: CodexAppState): Out {
  const params = isRecord(raw.params) ? raw.params : {}
  switch (method) {
    case 'turn/started': {
      const turn = isRecord(params.turn) ? params.turn : {}
      return { events: [{ type: 'ignored', kind: method }], state: { ...state, turnId: str(turn.id) ?? state.turnId } }
    }
    case 'item/agentMessage/delta': {
      const text = str(params.delta) ?? ''
      if (state.loading) return { events: [{ type: 'ignored', kind: `${method}/replay` }], state }
      const events: TranscriptEvent[] = []
      let next = state
      if (!next.open) {
        const messageId = nextMessageId()
        next = { ...next, open: true, messageId, text: '' }
        events.push({ type: 'message-start', messageId }, { type: 'block-start', index: 0, block: { type: 'text', text: '' } })
      }
      events.push({ type: 'block-delta', index: 0, delta: 'text', text })
      return { events, state: { ...next, text: next.text + text } }
    }
    case 'item/started':
    case 'item/completed':
      return item(method, isRecord(params.item) ? params.item : {}, state)
    case 'thread/tokenUsage/updated': {
      const usage = isRecord(params.tokenUsage) ? params.tokenUsage : {}
      const last = isRecord(usage.last) ? usage.last : undefined
      if (last === undefined) return { events: [{ type: 'ignored', kind: method }], state }
      const cacheRead = num(last.cachedInputTokens)
      const cacheWrite = num(last.cacheWriteInputTokens)
      // codex-transcript.ts's rule: OpenAI's input count INCLUDES the cached
      // tokens, claude's excludes them; the union is claude's.
      const totals: TokenTotals = { input: Math.max(0, num(last.inputTokens) - cacheRead - cacheWrite), output: num(last.outputTokens), cacheRead, cacheWrite }
      return { events: [{ type: 'ignored', kind: method }], state: { ...state, usage: totals } }
    }
    case 'turn/completed': {
      const turn = isRecord(params.turn) ? params.turn : {}
      const status = str(turn.status)
      const flushed = flushText(state, status)
      const usage = flushed.state.usage
      const after: CodexAppState = { ...flushed.state, turnId: '', usage: undefined }
      if (status === 'failed') {
        const err = isRecord(turn.error) ? str(turn.error.message) : undefined
        return { events: [...flushed.events, { type: 'result', ok: false, subtype: 'error', error: err ?? 'the turn failed', ...(usage === undefined ? {} : { usage }) }], state: after }
      }
      // `interrupted` is still a clean end: the manager's own `interrupting`
      // flag is what marks the result interrupted, as with ACP's `cancelled`.
      return { events: [...flushed.events, { type: 'result', ok: true, subtype: 'success', stopReason: status, ...(usage === undefined ? {} : { usage }) }], state: after }
    }
    default:
      if (IGNORED_NOTIFICATIONS.has(method)) return { events: [{ type: 'ignored', kind: method }], state }
      return { events: [{ type: 'unknown', kind: `notification/${method}` }], state }
  }
}

function item(method: 'item/started' | 'item/completed', it: Record<string, unknown>, state: CodexAppState): Out {
  const kind = str(it.type) ?? ''
  const id = str(it.id) ?? nextMessageId()
  const replay = state.loading ? { replay: true as const } : {}
  if (kind === 'agentMessage') {
    if (method === 'item/started') return { events: [{ type: 'ignored', kind: 'item/started/agentMessage' }], state }
    // The stated text is the record; the deltas were only the live view.
    const text = str(it.text) ?? state.text
    if (!state.open) return { events: [{ type: 'assistant', messageId: `${id}:text`, blocks: [{ type: 'text', text }], ...replay }], state }
    const flushed = flushText({ ...state, text }, undefined)
    return { events: flushed.events, state: flushed.state }
  }
  if (TOOL_ITEMS.has(kind)) {
    if (method === 'item/started') {
      // Text said before a tool is its own turn — claude's shape.
      const flushed = flushText(state, undefined)
      const use: ContentBlock = { type: 'tool_use', id, name: toolName(kind, it), input: toolInput(kind, it) }
      return { events: [...flushed.events, { type: 'assistant', messageId: `${id}:use`, blocks: [use], ...replay }], state: flushed.state }
    }
    const status = str(it.status)
    const result: ContentBlock = { type: 'tool_result', toolUseId: id, content: toolOutput(kind, it), isError: status === 'failed' || status === 'declined' }
    return { events: [{ type: 'user', blocks: [result], replay: state.loading }], state }
  }
  return { events: [{ type: 'ignored', kind: `${method}/${kind === '' ? 'missing' : kind}` }], state }
}

function toolName(kind: string, it: Record<string, unknown>): string {
  if (kind === 'commandExecution') return 'shell'
  if (kind === 'fileChange') return 'edit'
  if (kind === 'webSearch') return 'web_search'
  const server = str(it.server) ?? str(it.namespace)
  const tool = str(it.tool) ?? 'tool'
  return server === undefined ? tool : `${server}.${tool}`
}

function toolInput(kind: string, it: Record<string, unknown>): Record<string, unknown> {
  if (kind === 'commandExecution') return { command: str(it.command) ?? '', ...(str(it.cwd) === undefined ? {} : { cwd: str(it.cwd) }) }
  if (kind === 'fileChange') {
    const changes = Array.isArray(it.changes) ? it.changes.filter(isRecord).map((c) => ({ path: str(c.path) ?? '', kind: isRecord(c.kind) ? str(c.kind.type) ?? '' : str(c.kind) ?? '' })) : []
    return { changes }
  }
  if (kind === 'webSearch') return { query: str(it.query) ?? '' }
  return isRecord(it.arguments) ? it.arguments : {}
}

function toolOutput(kind: string, it: Record<string, unknown>): string {
  let out = ''
  if (kind === 'commandExecution') {
    out = str(it.aggregatedOutput) ?? ''
    if (typeof it.exitCode === 'number' && it.exitCode !== 0) out = `${out}${out === '' ? '' : '\n'}exit ${it.exitCode}`
  } else if (kind === 'fileChange') {
    out = Array.isArray(it.changes) ? it.changes.filter(isRecord).map((c) => str(c.diff) ?? str(c.path) ?? '').join('\n') : ''
  } else if (kind === 'mcpToolCall') {
    const err = isRecord(it.error) ? str(it.error.message) : undefined
    if (err !== undefined) out = err
    else if (isRecord(it.result) && Array.isArray(it.result.content)) out = it.result.content.filter(isRecord).map((p) => str(p.text) ?? '').join('\n')
  } else if (kind === 'dynamicToolCall' && Array.isArray(it.contentItems)) {
    out = it.contentItems.filter(isRecord).map((p) => str(p.text) ?? '').join('\n')
  }
  return out.length > OUTPUT_MAX ? `${out.slice(0, OUTPUT_MAX)}\n… (cut at ${OUTPUT_MAX} characters)` : out
}

function flushText(state: CodexAppState, stopReason: string | undefined): Out {
  if (!state.open) return { events: [], state }
  return {
    events: [
      { type: 'block-stop', index: 0 },
      { type: 'message-end', ...(stopReason === undefined ? {} : { stopReason }) },
      { type: 'assistant', messageId: state.messageId, blocks: [{ type: 'text', text: state.text }] }
    ],
    state: { ...state, open: false, text: '', messageId: '' }
  }
}

/* ------------------------------------------------------------------------ */
/* The carry                                                                 */
/* ------------------------------------------------------------------------ */

export function readCodexAppCarry(carry: string): { rest: string; state: CodexAppState } {
  if (carry === '') return { rest: '', state: freshCodexAppState() }
  try {
    const parsed: unknown = JSON.parse(carry)
    if (isRecord(parsed) && typeof parsed.rest === 'string' && isRecord(parsed.state)) return { rest: parsed.rest, state: parsed.state as unknown as CodexAppState }
  } catch { /* a carry this codec did not write: start fresh below */ }
  return { rest: '', state: freshCodexAppState() }
}

export function writeCodexAppCarry(rest: string, state: CodexAppState): string {
  return JSON.stringify({ rest, state })
}

export function parseCodexAppChunk(chunk: string, carry: string): { events: TranscriptEvent[]; carry: string } {
  const { rest, state } = readCodexAppCarry(carry)
  const lines = (rest + chunk).split('\n')
  const nextRest = lines.pop() ?? ''
  const events: TranscriptEvent[] = []
  let s = state
  for (const line of lines) {
    if (line.trim() === '') continue
    const out = parseCodexAppLine(line, s)
    s = out.state
    events.push(...out.events)
  }
  return { events, carry: writeCodexAppCarry(nextRest, s) }
}
