import type { ChatState } from '@renderer/chat/chat-store'
import { holdWords, NOT_DELIVERED_STOPPED } from '@shared/agent-session'
import { DENY_MESSAGE, type TranscriptTurn } from '@shared/transcript'

/**
 * M1110. WHERE ONE AGENT'S GO AT A PIECE OF WORK STANDS, read from its
 * conversation. The conversation is on disk, so this answers the same after a
 * restart as before it, and the runner keeps no memory of its own to lose.
 */

const textOf = (t: TranscriptTurn): string => t.blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim()

/** The app's own last line, never the words above it: a finding can quote any reference it likes. */
const endsOn = (t: TranscriptTurn, ref: string): boolean => textOf(t).split('\n').pop()?.trim() === ref

/** Tools that cannot have changed a file. Anything else could. */
const LOOKS = new Set(['Read', 'NotebookRead', 'Glob', 'Grep', 'LS', 'WebSearch', 'WebFetch', 'TodoWrite', 'TodoRead', 'read', 'read_file', 'list_files', 'list_directory', 'search', 'grep', 'glob', 'view'])

/** Whether an agent used anything since then that could have changed a file. What the reader of its record did not know may have been. */
export const couldHaveWritten = (turns: readonly TranscriptTurn[], since: number): boolean => turns.some((t) => t.role === 'assistant' && t.at >= since && t.blocks.some((b) => b.type === 'unknown' || (b.type === 'tool_use' && !LOOKS.has(b.name))))

/** Whether it was told something in this go that opens with these words. */
export const toldSo = (turns: readonly TranscriptTurn[], ref: string, opens: string): boolean => turns.some((t) => t.role === 'user' && endsOn(t, ref) && textOf(t).startsWith(opens))

/** What Claude Code names as the model when it speaks itself, to say that a limit was met or the service failed. Nobody finished anything. */
const BY_THE_PROGRAM = '<synthetic>'

/** An agent that has finished ends on words. A turn that asks for a tool is waiting for its answer. */
const isLast = (t: TranscriptTurn): boolean => t.role === 'assistant' && t.model !== BY_THE_PROGRAM && textOf(t) !== '' && !t.blocks.some((b) => b.type === 'tool_use')

export type Going =
  /** It was never told, or the message did not reach it. */
  | { kind: 'untold' }
  /** `quietSince`: when it last wrote anything that was kept. `waits`: for an answer, or for its turn. */
  | { kind: 'at-it'; quietSince: number; waits: boolean }
  | { kind: 'ended'; text: string; /** Every message about this go, in order. */ told: string[]; at: number }
  /** The app closed in the middle of it. */
  | { kind: 'cut-off' }
  /** `held`: a limit of its own ended the turn, and this says which. */
  | { kind: 'stopped'; held?: string }
  | { kind: 'failed'; why: string }

/**
 * `ref` names this go. `first` is for the one message that has no reference:
 * the one `startWork` sends, which is the first in its conversation. `sentAt` is
 * when this window last sent it something: until the runtime says it began,
 * its old state is still showing and must not be read as an answer.
 */
export function goingOf(chat: Pick<ChatState, 'snapshot' | 'turns' | 'lastTurn'>, ref: string, first: boolean, sentAt: number | undefined): Going {
  const snap = chat.snapshot
  if (snap === null) return { kind: 'untold' }
  // You stopped it while its order was still waiting for another agent to finish: it was told nothing, and is not told again by itself.
  const asked = chat.turns.filter((t) => t.role === 'user' && endsOn(t, ref)).pop() ?? (first ? chat.turns.find((t) => t.role === 'user' && textOf(t) !== '') : undefined)
  const letGo = asked?.delivery === 'not-delivered' && asked.deliveryNote === NOT_DELIVERED_STOPPED && snap.queued === 0 && snap.status !== 'starting' && snap.status !== 'streaming'
  if (letGo) return { kind: 'stopped' }
  const mine = chat.turns.map((t, i) => ({ t, i })).filter(({ t }) => t.role === 'user' && t.delivery !== 'not-delivered' && endsOn(t, ref))
  const opening = first && mine.length === 0 ? chat.turns.findIndex((t) => t.role === 'user' && t.delivery !== 'not-delivered' && textOf(t) !== '') : -1
  const from = mine.length > 0 ? (mine[mine.length - 1] as { i: number }).i : opening
  if (from === -1) return { kind: 'untold' }
  const since = chat.turns.slice(from)
  const toldAt = (since[0] as TranscriptTurn).at
  const last = since[since.length - 1] as TranscriptTurn
  if (snap.status === 'starting' || snap.status === 'streaming' || snap.queued > 0 || snap.pending.length > 0) return { kind: 'at-it', quietSince: Math.max(last.at, sentAt ?? 0), waits: snap.pending.length > 0 || snap.queued > 0 }
  const end = chat.lastTurn !== undefined && chat.lastTurn.at >= Math.max(toldAt, sentAt ?? 0) ? chat.lastTurn : undefined
  // Codex and Copilot cannot be asked to stop, so a limit ends their program: that is still a stop, and not an error.
  if (end?.kind === 'aborted' && end.reason === 'budget') return { kind: 'stopped', held: 'was stopped by the limit on what this canvas may spend' }
  if (end?.kind === 'interrupted' || (end?.kind === 'aborted' && end.reason === 'cap')) return { kind: 'stopped', ...(snap.meter?.held === undefined ? {} : { held: holdWords(snap.meter.held) }) }
  if (end?.kind === 'error' || end?.kind === 'aborted') return { kind: 'failed', why: end.reason ?? '' }
  if (end?.kind === 'ok' || (isLast(last) && last.at >= (sentAt ?? 0))) {
    const text = since.filter((t) => t.role === 'assistant').map(textOf).filter((t) => t !== '').pop() ?? ''
    return { kind: 'ended', text, told: mine.map(({ t }) => textOf(t)), at: end?.at ?? last.at }
  }
  if (snap.status === 'exited') return { kind: 'failed', why: snap.resumeLost ?? (snap.exitCode === undefined || snap.exitCode === null ? 'its program closed' : `its program closed with code ${snap.exitCode}`) }
  // It was told in this window and has not begun yet.
  if (sentAt !== undefined) return { kind: 'at-it', quietSince: sentAt, waits: false }
  return { kind: 'cut-off' }
}

/** Whether a conversation works in this folder. */
export const inside = (folder: string, path: string): boolean => path === folder || path.startsWith(`${folder.replace(/\/$/, '')}/`)

/** What was asked for in these turns, oldest first, and answered with a person's no, unless the same thing got a yes later. A tool that merely failed says something else. */
export function refusals(turns: readonly TranscriptTurn[]): { at: number; tool: string; input: Record<string, unknown> }[] {
  type Ask = { tool: string; input: Record<string, unknown> }
  // What it is, not how the agent described it this time.
  const about = (a: Ask): string => JSON.stringify(a.input['command'] ?? a.input['file_path'] ?? a.input['notebook_path'] ?? a.input)
  const asked = new Map<string, Ask>()
  let out: ({ at: number } & Ask)[] = []
  const same = (a: Ask, b: Ask): boolean => a.tool === b.tool && about(a) === about(b)
  for (const t of turns) for (const b of t.blocks) {
    if (b.type === 'tool_use') asked.set(b.id, { tool: b.name, input: b.input })
    else if (b.type === 'tool_result') {
      const was = asked.get(b.toolUseId)
      if (was === undefined) continue
      out = out.filter((x) => !same(x, was))
      if (b.isError && b.content.trim() === DENY_MESSAGE) out.push({ at: t.at, ...was })
    }
  }
  return out
}
