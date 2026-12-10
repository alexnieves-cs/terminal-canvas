import { addTotals, emptyTotals, type PanelUsage, type TokenTotals } from './cost'

/**
 * M848 (AG5). Tokens per model from codex's own session file.
 *
 * Codex writes every thread to `CODEX_HOME/sessions/YYYY/MM/DD/rollout-<time>-
 * <thread id>.jsonl` (CODEX_HOME defaults to `~/.codex`), for `codex exec` and
 * `codex app-server` alike. Recorded from the real codex 0.175.0 on 2026-12-10
 * (`scripts/fixtures/agent-session/codex-sessions/`), the lines that matter:
 *
 * - `session_meta`: `payload.id` (the thread id) and `payload.cwd`.
 * - `turn_context`: `payload.model` for the turn that follows.
 * - `token_usage_record`: ONE PER MODEL CALL, with `payload.model`,
 *   `payload.response_id` and `payload.usage` (that call's own tokens), beside
 *   running `turn_token_usage` and `thread_token_usage`.
 * - `event_msg` / `token_count`: `info.total_token_usage` (the thread so far)
 *   and `info.last_token_usage` (the last call).
 * - `event_msg` / `task_complete`: a turn ended.
 *
 * WHY THE FILE AND NOT THE STREAM. `codex exec --json` 0.175.0 reports a
 * resumed turn's `turn.completed.usage` as the THREAD's total (2400 after two
 * calls of 1200), where 0.156 reported the turn's own. Summing the stream per
 * turn, as the manager does, counts the first turn twice on every resume, and
 * nothing says so. The file's per-call records are each call once.
 *
 * THE ARITHMETIC. OpenAI's `input_tokens` INCLUDES the cached ones, and
 * `output_tokens` includes the reasoning ones (`total = input + output`:
 * 1200 + 7 = 1207 with 3 of the 7 reasoning). TokenTotals' `input` is fresh,
 * uncached input, so fresh = input − cached − cache_write (never below 0).
 *
 * PREFERENCE. `token_usage_record`s when the file has any: each call once,
 * under its own model, deduplicated by `response_id`. A file without them (an
 * older codex) falls back to the LAST `token_count`'s `total_token_usage`,
 * which is already the thread's whole, under the latest `turn_context` model;
 * never a sum of `token_count`s, which repeat. A file with neither is
 * `undefined`: nothing read is not zero spent.
 */

export interface CodexSessionRead {
  /** `session_meta.payload.id`, when the file names one. */
  threadId?: string
  cwd?: string
  /** Which records the totals came from. */
  source: 'records' | 'token-count'
  usage: PanelUsage
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)

/** One OpenAI-shaped usage object as TokenTotals; undefined when it is not one. */
export function codexTotals(raw: unknown): TokenTotals | undefined {
  if (!isRecord(raw) || typeof raw.input_tokens !== 'number') return undefined
  const input = num(raw.input_tokens)
  const cacheRead = Math.min(num(raw.cached_input_tokens), input)
  const cacheWrite = Math.min(num(raw.cache_write_input_tokens), input - cacheRead)
  return { input: input - cacheRead - cacheWrite, output: num(raw.output_tokens), cacheWrite, cacheRead }
}

/** Read a whole rollout file's text. Never throws; a malformed line is skipped. */
export function readCodexSession(text: string): CodexSessionRead | undefined {
  let threadId: string | undefined
  let cwd: string | undefined
  let model: string | undefined
  let lastTotal: TokenTotals | undefined
  let lastTotalModel: string | undefined
  let turns = 0
  const byModel: Record<string, TokenTotals> = {}
  const seen = new Set<string>()
  let records = 0
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    let raw: unknown
    try { raw = JSON.parse(line) } catch { continue }
    if (!isRecord(raw) || !isRecord(raw.payload)) continue
    const payload = raw.payload
    if (raw.type === 'session_meta') {
      threadId = threadId ?? str(payload.id)
      cwd = cwd ?? str(payload.cwd)
    } else if (raw.type === 'turn_context') {
      model = str(payload.model) ?? model
    } else if (raw.type === 'token_usage_record') {
      const totals = codexTotals(payload.usage)
      if (totals === undefined) continue
      const id = str(payload.response_id)
      if (id !== undefined) { if (seen.has(id)) continue; seen.add(id) }
      const at = str(payload.model) ?? model ?? 'unknown'
      byModel[at] = addTotals(byModel[at] ?? emptyTotals(), totals)
      records++
    } else if (raw.type === 'event_msg' && payload.type === 'token_count' && isRecord(payload.info)) {
      const total = codexTotals(payload.info.total_token_usage)
      if (total !== undefined) { lastTotal = total; lastTotalModel = model }
    } else if (raw.type === 'event_msg' && payload.type === 'task_complete') {
      turns++
    }
  }
  const head = { ...(threadId === undefined ? {} : { threadId }), ...(cwd === undefined ? {} : { cwd }) }
  if (records > 0) {
    const totals = Object.values(byModel).reduce(addTotals, emptyTotals())
    return { ...head, source: 'records', usage: { totals, byModel, turns, subagentTurns: 0 } }
  }
  if (lastTotal !== undefined) {
    const at = lastTotalModel ?? 'unknown'
    return { ...head, source: 'token-count', usage: { totals: lastTotal, byModel: { [at]: lastTotal }, turns, subagentTurns: 0 } }
  }
  return undefined
}

/** The file name codex gives a thread: it ENDS with the thread id. */
export function isRolloutFor(name: string, threadId: string): boolean {
  return threadId !== '' && name.startsWith('rollout-') && name.endsWith(`-${threadId}.jsonl`)
}
