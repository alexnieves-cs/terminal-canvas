import type { TokenTotals, AgentOptions } from './cost'
import { AGENT_CAPABILITIES } from './cost'
import type { TranscriptEvent } from './transcript'
import { isRecord } from './guards'

/**
 * M90. THE CODEX ADAPTER — `codex exec --json`'s JSONL to the SAME
 * `TranscriptEvent` union claude's stream parses to, so nothing above the
 * runtime learns which vendor answered. Measured against codex-cli 0.153.4
 * (`scripts/fixtures/agent-session/codex/*.jsonl`), on 2026-09-05.
 *
 * The shape differences that matter, each handled here and nowhere else:
 *   - The prompt is an ARGUMENT and the process runs ONE turn, so there is
 *     no stdin encoder and `codexArgs` takes the text. `exec resume <id>`
 *     names the thread on every later turn (the CLI mints the id; the
 *     runtime adopts it from `thread.started`).
 *   - No deltas: an `agent_message` arrives complete, as one assistant
 *     event. A `command_execution` is a tool_use block (`Bash`, the command)
 *     paired with a tool_result under the SAME id, which is exactly the
 *     pair the chat panel's rows already render for claude.
 *   - No cost figure: `turn.completed` carries tokens only. `costUsd` stays
 *     absent, so the summary prices nothing rather than pricing wrongly
 *     (`transcriptAccounting: false` on the capability, M20's rule).
 *   - No interrupt door and no permission request — the manager names
 *     both refusals; this file only never emits them.
 *
 * Absent / malformed / unknown, as everywhere: a broken line is `malformed`,
 * a top-level type this version has not seen is `unknown` BY KIND (a counter
 * on the session, never a shorter transcript), an item kind this app
 * does not render (`reasoning`, `todo_list`…) is `ignored` by kind, and one it
 * does not know is kept as an `unknown` block.
 */

const PREVIEW_MAX = 80

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/**
 * One line yields ZERO to TWO events: a `command_execution` is the tool_use
 * and its tool_result, which claude would have sent as two records. An
 * array rather than a disguised union member, so the union stays claude's.
 */
export function parseCodexLine(line: string, run = ''): TranscriptEvent[] {
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return [{ type: 'malformed', preview: line.slice(0, PREVIEW_MAX) }]
  }
  if (!isRecord(raw) || typeof raw.type !== 'string') return [{ type: 'malformed', preview: line.slice(0, PREVIEW_MAX) }]
  return [parseRecord(raw, line, run)].flat()
}

function parseRecord(raw: Record<string, unknown>, line: string, run: string): TranscriptEvent | TranscriptEvent[] {
  switch (raw.type) {
    case 'thread.started':
      return typeof raw.thread_id === 'string' && raw.thread_id !== ''
        ? { type: 'session', sessionId: raw.thread_id }
        : { type: 'malformed', preview: line.slice(0, PREVIEW_MAX) }
    case 'turn.started':
    case 'item.started':
    case 'item.updated':
      return { type: 'ignored', kind: raw.type }
    case 'item.completed':
      return itemCompleted(raw.item, run)
    case 'turn.completed': {
      if (!isRecord(raw.usage)) return { type: 'result', ok: true, subtype: 'success' }
      const usage = raw.usage
      const totals: TokenTotals = {
        input: num(usage.input_tokens) - num(usage.cached_input_tokens) - num(usage.cache_write_input_tokens),
        output: num(usage.output_tokens),
        cacheWrite: num(usage.cache_write_input_tokens),
        cacheRead: num(usage.cached_input_tokens)
      }
      if (totals.input < 0) totals.input = 0
      return { type: 'result', ok: true, subtype: 'success', usage: totals }
    }
    case 'turn.failed':
      return { type: 'result', ok: false, subtype: 'turn.failed', error: isRecord(raw.error) && typeof raw.error.message === 'string' ? raw.error.message : 'the turn failed' }
    case 'error':
      return { type: 'result', ok: false, subtype: 'error', error: typeof raw.message === 'string' ? raw.message : 'codex reported an error' }
    default:
      return { type: 'unknown', kind: String(raw.type) }
  }
}

let syntheticSeq = 0

function itemCompleted(item: unknown, run: string): TranscriptEvent | TranscriptEvent[] {
  if (!isRecord(item) || typeof item.type !== 'string') return { type: 'ignored', kind: 'item:?' }
  const id = typeof item.id === 'string' && item.id !== '' ? `${run}${item.id}` : `codex-item-${++syntheticSeq}`
  switch (item.type) {
    case 'agent_message':
      return { type: 'assistant', messageId: id, blocks: [{ type: 'text', text: typeof item.text === 'string' ? item.text : '' }] }
    case 'command_execution':
      return used(id, 'Bash', { command: typeof item.command === 'string' ? item.command : '' }, typeof item.aggregated_output === 'string' ? item.aggregated_output : '', typeof item.exit_code === 'number' && item.exit_code !== 0)
    // M1250. Everything else it did is kept as well: a room reads from here who changed a file, and an edit through
    // `apply_patch` was in no record. The lines themselves are not sent, so there is no result to show. The same
    // facts under the app-server's names are in `codex-app-transcript.ts`.
    case 'file_change':
      return used(id, 'edit', { changes: records(item.changes).map((c) => ({ path: String(c.path ?? ''), kind: String(c.kind ?? '') })) }, '', item.status === 'failed')
    case 'mcp_tool_call': {
      const error = isRecord(item.error) ? String(item.error.message ?? 'it failed') : undefined
      const said = isRecord(item.result) ? records(item.result.content).map((p) => (typeof p.text === 'string' ? p.text : '')).join('\n') : ''
      return used(id, `${String(item.server ?? 'mcp')}.${String(item.tool ?? 'tool')}`, isRecord(item.arguments) ? item.arguments : {}, error ?? said, error !== undefined || item.status === 'failed')
    }
    case 'web_search':
      return used(id, 'web_search', { query: typeof item.query === 'string' ? item.query : '' }, '', false)
    case 'reasoning':
    case 'todo_list':
    case 'error':
      return { type: 'ignored', kind: `item:${item.type}` }
    // An agent it started, or something newer than this reader. What it did is not in this record, and a reader must be able to tell.
    default:
      return { type: 'assistant', messageId: `${id}:use`, blocks: [{ type: 'unknown', kind: item.type }] }
  }
}

const records = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : [])

/** A tool it used, and what came of it, the way claude's two lines say it. */
const used = (id: string, name: string, input: Record<string, unknown>, content: string, isError: boolean): TranscriptEvent[] => [
  { type: 'assistant', messageId: `${id}:use`, blocks: [{ type: 'tool_use', id, name, input }] },
  { type: 'user', blocks: [{ type: 'tool_result', toolUseId: id, content, isError }], replay: false }
]

/**
 * The line parser over a chunk with a carry, the same contract as `parseStreamChunk`.
 *
 * `ctx.run` names the process. codex counts its items from 0 in each, and each turn is a process, so without it the
 * answer to the second message has the id of the answer to the first and takes its place in the conversation.
 */
export function parseCodexChunk(chunk: string, carry: string, ctx: { run?: string } = {}): { events: TranscriptEvent[]; carry: string } {
  const text = carry + chunk
  const lines = text.split('\n')
  const rest = lines.pop() ?? ''
  const events: TranscriptEvent[] = []
  for (const line of lines) {
    if (line.trim() === '') continue
    events.push(...parseCodexLine(line, ctx.run === undefined ? '' : `${ctx.run}:`))
  }
  return { events, carry: rest }
}

/** Every event a line yields, expanded — what the checks read one line at a time. */
export function parseCodexLines(lines: readonly string[]): TranscriptEvent[] {
  return lines.flatMap((l) => parseCodexLine(l))
}

export interface CodexArgsInput {
  cwd: string
  text: string
  resume: boolean
  /** The thread id, when resuming. */
  sessionId: string
  agentOptions?: AgentOptions
}

/**
 * The argv. First turn: `[--ask-for-approval …] exec --json -C <cwd>
 * --skip-git-repo-check [--sandbox …] [--model …] <prompt>`. Later turns:
 * `[--ask-for-approval …] exec resume <thread> <prompt> --json [--model …]
 * [-c sandbox_mode=…]` — the resume
 * subcommand takes the prompt positionally after the id and accepts the JSON
 * flag after it. `--skip-git-repo-check` because a chat's directory need not
 * be a repository and codex refuses to start in one that is not, with a
 * prompt this app has no stdin to answer.
 *
 * M723. `--ask-for-approval` is a GLOBAL option, not an `exec` one: codex-cli
 * 0.174.0 answers `exec --ask-for-approval never` with "unexpected argument"
 * and exits, so a codex chat with an approval policy set never started. Found
 * by handcheck 14 (the app's argv against `codex exec --help`). It goes in
 * front of the subcommand, where the TUI preset has always put it.
 */
const CODEX_GLOBAL_OPTIONS: readonly (keyof AgentOptions)[] = ['approvalPolicy']

export function codexArgs(input: CodexArgsInput): string[] {
  const flags = AGENT_CAPABILITIES.codex.flags
  const options: AgentOptions = input.agentOptions ?? {}
  const global: string[] = []
  for (const key of CODEX_GLOBAL_OPTIONS) {
    const value = options[key]
    const flag = flags[key]
    if (value !== undefined && flag !== undefined) global.push(flag, value)
  }
  // M1250. A resume keeps the thread's model and NOT its sandbox: it goes back to the settings' own, which is
  // read-only, so an agent that could write in its first turn could fix nothing in its second. `exec resume` has no
  // --sandbox, only the setting behind it. Both measured with 0.180.0.
  if (input.resume) return [...global, 'exec', 'resume', input.sessionId, input.text, '--json', ...(options.model === undefined ? [] : ['--model', options.model]), ...(options.sandbox === undefined ? [] : ['-c', `sandbox_mode="${options.sandbox}"`])]
  const args = [...global, 'exec', '--json', '-C', input.cwd, '--skip-git-repo-check']
  for (const key of Object.keys(flags) as (keyof AgentOptions)[]) {
    if (CODEX_GLOBAL_OPTIONS.includes(key)) continue
    const value = options[key]
    const flag = flags[key]
    if (value !== undefined && flag !== undefined) args.push(flag, value)
  }
  args.push(input.text)
  return args
}
