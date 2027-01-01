import type { ChatRow } from '@renderer/chat/chat-model'
import { orderIn, reportOf } from '../room/words'
import type { PendingPermission } from '@shared/agent-session'
import { toolArgument, toolState, toolVerb } from '@renderer/chat/chat-model'

/**
 * M1121. WHAT A CHAT AGENT'S SCREEN SHOWS: its transcript as things that
 * happened (it said this, it ran that, it changed this file) rather than as
 * tool calls. Pure, over the rows the chat panel already makes, so the two can
 * never disagree about what was said. `verify-one-screen.cjs`.
 */
/** `waits`: it asked for a yes and has not had one, so nothing was run or changed. */
export type MomentState = 'running' | 'done' | 'error' | 'no result' | 'waits'
export type Moment =
  | { kind: 'said'; id: string; text: string; live: boolean; verdict?: string }
  /** What the room's runner told it: long, the same every time, and nothing a person wrote. */
  | { kind: 'told'; id: string; what: string; text: string; undelivered?: string }
  | { kind: 'you'; id: string; text: string; undelivered?: string }
  | { kind: 'thinking'; id: string }
  | { kind: 'ran'; id: string; command: string; output: string; state: MomentState }
  | { kind: 'changed'; id: string; file: string; lines: DiffLine[]; /** Which of them begin another edit of the same call: nobody said how far apart those are. */ cuts?: number[]; state: MomentState; problem?: string }
  | { kind: 'did'; id: string; verb: string; what: string; state: MomentState }

export interface DiffLine { sign: '+' | '-' | ' '; text: string }

const text = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)
const linesOf = (s: string): string[] => (s === '' ? [] : s.replace(/\n$/, '').split('\n'))

/** One replaced passage: the lines both sides share at its ends are said once. */
export function diffOf(before: string, after: string): DiffLine[] {
  const a = linesOf(before)
  const b = linesOf(after)
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1
  const as = (sign: DiffLine['sign']) => (line: string): DiffLine => ({ sign, text: line })
  return [
    ...a.slice(0, head).map(as(' ')),
    ...a.slice(head, a.length - tail).map(as('-')),
    ...b.slice(head, b.length - tail).map(as('+')),
    ...a.slice(a.length - tail).map(as(' '))
  ]
}

/** What a file-changing call says it changed. Empty when its input does not say. */
function changeOf(input: Record<string, unknown>): { lines: DiffLine[]; cuts?: number[] } {
  const whole = text(input.content) ?? text(input.new_source)
  if (whole !== undefined) return { lines: linesOf(whole).map((line) => ({ sign: '+', text: line })) }
  const edits = Array.isArray(input.edits) ? input.edits as Record<string, unknown>[] : [input]
  const parts = edits.map((e) => {
    const before = text(e?.old_string) ?? text(e?.old_str)
    const after = text(e?.new_string) ?? text(e?.new_str)
    return before === undefined && after === undefined ? [] : diffOf(before ?? '', after ?? '')
  }).filter((p) => p.length > 0)
  const cuts = parts.slice(1).map((_, i) => parts.slice(0, i + 1).reduce((n, p) => n + p.length, 0))
  return { lines: parts.flat(), ...(cuts.length === 0 ? {} : { cuts }) }
}

const FILE_ARG = ['file_path', 'path', 'notebook_path'] as const

export function moments(rows: readonly ChatRow[], asks: readonly PendingPermission[] = []): Moment[] {
  const out: Moment[] = [], waits = askedFor(rows, asks)
  for (const row of rows) {
    if (row.kind === 'text') { const said = reportOf(row.text, row.live); if (said.text.trim() !== '' || said.verdict !== undefined) out.push({ kind: 'said', id: row.id, live: row.live, ...said }) }
    else if (row.kind === 'user') {
      const what = orderIn(row.text), rest = { id: row.id, text: row.text, ...(row.undelivered === undefined ? {} : { undelivered: row.undelivered }) }
      out.push(what === null ? { kind: 'you', ...rest } : { kind: 'told', what, ...rest })
    }
    // Only while it happens: what it thought is in the chat, and is not something it did.
    else if (row.kind === 'thinking') { if (row.live) out.push({ kind: 'thinking', id: row.id }) }
    else if (row.kind === 'tool') {
      const state = waits.has(row) ? 'waits' : toolState(row)
      const verb = toolVerb(row.name)
      const command = text(row.input.command)
      if (verb === 'Run' && command !== undefined) out.push({ kind: 'ran', id: row.id, command, output: row.result?.content.trimEnd() ?? '', state })
      else if (verb === 'Edit') {
        const file = FILE_ARG.map((k) => text(row.input[k])).find((v) => v !== undefined) ?? row.file ?? ''
        out.push({ kind: 'changed', id: row.id, file, ...changeOf(row.input), state, ...(row.result?.isError === true ? { problem: row.result.content.trim() } : {}) })
      } else out.push({ kind: 'did', id: row.id, verb, what: toolArgument(row.input), state })
    }
  }
  // Some agents number their steps anew each turn. Two things under one name would open and close together.
  const seen = new Map<string, number>()
  for (const m of out) { const n = seen.get(m.id) ?? 0; seen.set(m.id, n + 1); if (n > 0) m.id = `${m.id}~${n}` }
  return out
}

/** The calls a yes is asked for. Not every program says which call it means: then it is the last open one that is the same. */
function askedFor(rows: readonly ChatRow[], asks: readonly PendingPermission[]): ReadonlySet<ChatRow> {
  const found = new Set<ChatRow>()
  for (const a of asks) {
    const input = JSON.stringify(a.input), alike = (r: ChatRow): boolean => r.kind === 'tool' && r.name === a.toolName && JSON.stringify(r.input) === input
    const open = rows.filter((r) => r.kind === 'tool' && r.result === undefined && !found.has(r) && (a.toolUseId === undefined ? alike(r) : r.id === a.toolUseId)).reverse()
    // Two may have one number.
    const row = open.find(alike) ?? open[0]
    if (row !== undefined) found.add(row)
  }
  return found
}

const oneLine = (s: string): string => s.split('\n').map((l) => l.replace(/^[#>*\s-]+/, '').trim()).find((l) => l !== '') ?? ''
export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1) || path

/** The one line under an agent's name: what it waits for, or else the last thing that happened. */
export function lineOf(list: readonly Moment[]): string {
  const m = list.find((x) => 'state' in x && x.state === 'waits') ?? list[list.length - 1]
  if (m === undefined) return ''
  const now = 'state' in m && m.state === 'running', asks = 'state' in m && m.state === 'waits'
  switch (m.kind) {
    case 'said': return m.verdict ?? oneLine(m.text)
    case 'told': return m.undelivered === undefined ? m.what : 'The room could not reach it'
    case 'you': return m.undelivered === undefined ? `You: ${oneLine(m.text)}` : 'Your message did not reach it'
    case 'thinking': return 'Thinking'
    case 'ran': return `${asks ? 'Wants to run' : now ? 'Running' : m.state === 'error' ? 'Failed' : 'Ran'} ${oneLine(m.command)}`
    case 'changed': return `${asks ? 'Wants to change' : now ? 'Changing' : m.state === 'error' ? 'Could not change' : 'Changed'} ${fileName(m.file) || 'a file'}`
    case 'did': return asks && /^(?:AskUserQuestion|ask_user\w*)$/.test(m.verb) ? 'Asks you something' : `${!asks ? m.verb : m.verb === 'Read' || m.verb === 'Search' ? `Wants to ${m.verb.toLowerCase()}` : `Wants to use ${m.verb}:`} ${m.what}`.trim()
  }
}
