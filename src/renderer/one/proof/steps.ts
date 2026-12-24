import type { AgentId, HandoverEvent, Room } from '@shared/rooms'
import { outward } from '@shared/outward'
import type { TranscriptTurn } from '@shared/transcript'
import type { Mark } from '@renderer/eight'

/**
 * M1141. HOW A PIECE OF WORK WAS MADE, one recorded thing after another: every
 * event in the room's record, and between them what each agent's own
 * conversation holds from the time it had the work.
 *
 * Nothing is filled in. An edit counts from its RESULT, so one that was denied
 * or failed is not shown as made (`shared/replay.ts` has the same rule). When a
 * conversation was not kept, the step says so instead of looking empty.
 *
 * Pure. `scripts/verify-one-proof-walk.cjs`.
 */
export interface Line { sign: '+' | '-' | ' '; text: string }

export type Step =
  | { kind: 'event'; at: number; mark: Mark; event: HandoverEvent; /** The panel whose conversation holds nothing of what it typed on the way here. */ lost?: string }
  | { kind: 'edit'; at: number; mark: Mark; agent: AgentId; path: string; lines: Line[]; more: number }
  | { kind: 'run'; at: number; mark: Mark; agent: AgentId; command: string; /** As recorded: `outputOf` is what may be shown. */ output: string; failed: boolean }

/** One agent's go at it: from being given it to what it said at the end. */
interface Go { agent: AgentId; panelId: string; from: number; to: number; mark: Mark }

/** A step is looked at, not studied: the file's own diff is further down the receipt. */
export const LINES_MAX = 400
const OUTPUT_MAX = 6000

export const markOfEvent = (e: HandoverEvent): Mark => {
  switch (e.kind) {
    case 'found': case 'sent-back': case 'dropped': return 'fail'
    case 'read': return e.clean ? 'check' : 'fail'
    case 'held': return 'check'
    case 'blocked': return 'need'
    case 'accepted': return 'done'
    default: return 'build'
  }
}

const panelOf = (e: { agent: AgentId; panelId?: string }): string | undefined => e.panelId ?? (e.agent.startsWith('p:') ? e.agent.slice(2) : undefined)

/** Every go, a step that was taken back included: the agent did the work all the same. */
export function goes(events: readonly HandoverEvent[], now: number): Go[] {
  const out: Go[] = []
  let open: Go[] = []
  const end = (at: number): void => { out.push(...open.map((g) => ({ ...g, to: at }))); open = [] }
  // Given it to build, unless what came before was something to check.
  let next: Mark = 'build'
  for (const e of events) {
    if (e.kind === 'assigned') {
      end(e.at)
      const panelId = panelOf(e)
      if (panelId !== undefined) open = [{ agent: e.agent, panelId, from: e.at, to: e.at, mark: next }]
      continue
    }
    if (e.kind === 'changed' && e.by === 'you') next = 'check'
    if (e.kind === 'undone' || e.kind === 'blocked' || e.kind === 'changed') continue
    end(e.at)
    next = e.kind === 'found' || e.kind === 'sent-back' || (e.kind === 'read' && !e.clean) || (e.kind === 'updated' && e.conflicts.length > 0) ? 'build' : 'check'
  }
  end(now)
  return out
}

/** The panels whose conversations the walk is told from. */
export const walkPanels = (events: readonly HandoverEvent[]): string[] => [...new Set(goes(events, 0).map((g) => g.panelId))]

/**
 * Whose conversation can be priced for this piece. One that also worked on
 * another, in this room or the room it was lent to, is one number for several
 * pieces. One with no open chat has no number at all, and is named all the same.
 */
export function pricedFor(rooms: readonly Room[], events: readonly HandoverEvent[], itemId: string, chats: ReadonlySet<string>): { ours: string[]; shared: string[]; silent: AgentId[] } {
  const others = new Set(rooms.flatMap((r) => r.handovers).filter((h) => h.itemId !== itemId).flatMap((h) => walkPanels(h.events)))
  const open = walkPanels(events).filter((p) => chats.has(p))
  return { ours: open.filter((p) => !others.has(p)), shared: open.filter((p) => others.has(p)), silent: [...new Set(events.flatMap((e) => (e.kind === 'assigned' && !chats.has(panelOf(e) ?? '') ? [e.agent] : [])))] }
}

/** Where the walk opens: the last thing that was made, or the end when nothing recorded was. */
export const opensAt = (steps: readonly Step[]): number => { const i = steps.map((s) => s.kind).lastIndexOf('edit'); return i === -1 ? steps.length - 1 : i }

const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined)

/** What a line of a key holds, in colour or quotes, behind a diff sign, a file's name or a line number: '' when it is empty, null when it is no such line. */
const keyLine = (line: string): string | null => /^["'`]?[-+> \t]{0,8}(?:(?:[^\s:]{1,200}:)?\d{1,6}[ \t:|→-]{1,8})?[-+> \t]{0,8}["'`]?([A-Za-z0-9+/=]*)(?:\\n)?["'`]?,?$/.exec(line.replace(/\u001b\[[0-9;]{0,20}m/g, '').trim())?.[1] ?? null

/**
 * Scrubbed WHOLE, before anything is cut from it: half a key matches no
 * pattern. A key whose end was never recorded goes from where it starts, and
 * one whose start was not goes with the lines of it that are there.
 */
export function safe(text: string): string {
  const all = outward(text, 'an agent').text
  if (!all.includes('PRIVATE KEY-----')) return all
  const kept: string[] = []
  for (const line of all.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*$/, '[redacted private key]').split('\n')) {
    const end = /^[\s\S]*-----END [A-Z ]*PRIVATE KEY-----/.exec(line)
    if (end === null) { kept.push(line); continue }
    // Back over the lines of the key. Only the last of them may be short. Each line is taken off once, so a long log costs its length and no more.
    let top = kept.length, short = true
    for (let i = kept.length - 1; i >= 0; i--) {
      const body = keyLine(kept[i] as string)
      if (body === null || (body !== '' && body.length < 16 && !short)) break
      if (body !== '') { short = false; top = i }
    }
    kept.length = top
    kept.push(`[redacted private key]${line.slice(end[0].length)}`)
  }
  return kept.join('\n')
}
/** The end of what a command printed, where it says how it went. */
export const outputOf = (output: string): string => safe(output).slice(-OUTPUT_MAX)

const lines = (sign: Line['sign'], text: string | undefined): Line[] => (text === undefined || text === '' ? [] : safe(text).replace(/\n$/, '').split('\n').map((t) => ({ sign, text: t })))
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A patch or a unified diff, without its headers. A header has a space after it: `------BEGIN` is a line of a key that was taken out. The two that name the file come together and before a hunk: anywhere else `--- ` is a comment that was taken out. */
const diffLines = (text: string): Line[] => scrubbed(text.split('\n')
  .filter((l, i, all) => l !== '' && !/^(\*\*\* |@@|diff |index )/.test(l) && !(l.startsWith('--- ') && all[i + 1]?.startsWith('+++ ') && all[i + 2]?.startsWith('@@')) && !(l.startsWith('+++ ') && all[i - 1]?.startsWith('--- ') && all[i + 1]?.startsWith('@@')))
  .map((l) => (l[0] === '+' || l[0] === '-' ? { sign: l[0], text: l.slice(1) } : { sign: ' ', text: l[0] === ' ' ? l.slice(1) : l })))

/** What went out and what came in are scrubbed apart, so a key that became one line never moves a sign. For one that runs across them the signs go. */
function scrubbed(all: Line[]): Line[] {
  const runs: Line[][] = []
  for (const l of all) { if (runs.at(-1)?.[0]?.sign === l.sign) runs.at(-1)?.push(l); else runs.push([l]) }
  const text = (of: Line[]): string => of.map((l) => l.text).join('\n')
  if (runs.some((r) => outward(text(r), 'an agent').text.includes('PRIVATE KEY-----'))) return lines(' ', text(all))
  return runs.flatMap((r) => lines((r[0] as Line).sign, text(r)))
}

/** What one tool call changed, or null when it is not one that changes a file. An edit whose text the record does not hold has no lines, and says so where it is drawn. */
export function editOf(name: string, input: Record<string, unknown>, result: string): { path: string; lines: Line[] } | null {
  const n = name.toLowerCase()
  const path = str(input.file_path) ?? str(input.notebook_path) ?? str(input.path)
  if (n === 'edit' && Array.isArray(input.changes)) {
    const at = input.changes.filter(isRecord).map((c) => str(c.path) ?? '').filter((p) => p !== '')
    return at.length === 0 ? null : { path: at.join(', '), lines: diffLines(result) }
  }
  if (n === 'apply_patch') {
    const patch = str(input.patch) ?? str(input.input)
    if (patch === undefined) return null
    return { path: [...patch.matchAll(/\*\*\* (?:Update|Add|Delete) File: (.+)/g)].map((m) => (m[1] as string).trim()).join(', ') || 'a file', lines: diffLines(patch) }
  }
  if (path === undefined) return null
  if (n === 'write' || n === 'write_file' || n === 'create') return { path, lines: lines('+', str(input.content) ?? str(input.file_text)) }
  if (n === 'multiedit' && Array.isArray(input.edits)) return { path, lines: input.edits.filter(isRecord).flatMap((e) => [...lines('-', str(e.old_string)), ...lines('+', str(e.new_string))]) }
  if (n === 'edit' || n === 'edit_file' || n === 'str_replace') return { path, lines: [...lines('-', str(input.old_string) ?? str(input.old_str)), ...lines('+', str(input.new_string) ?? str(input.new_str))] }
  if (n === 'notebookedit') return { path, lines: lines('+', str(input.new_source)) }
  return null
}

const RUNS = new Set(['bash', 'shell', 'execute', 'exec_command', 'run_terminal_cmd'])
const commandOf = (input: Record<string, unknown>): string => str(input.command) ?? (Array.isArray(input.command) ? input.command.map(String).join(' ') : str(input.cmd) ?? '')

function during(go: Go, turns: readonly TranscriptTurn[]): Step[] {
  const uses = new Map<string, { name: string; input: Record<string, unknown> }>()
  const out: Step[] = []
  for (const turn of turns) {
    for (const b of turn.blocks) {
      if (b.type === 'tool_use') { uses.set(b.id, b); continue }
      if (b.type !== 'tool_result' || turn.at <= go.from || turn.at > go.to) continue
      const use = uses.get(b.toolUseId)
      if (use === undefined) continue
      const base = { at: turn.at, mark: go.mark, agent: go.agent }
      if (RUNS.has(use.name.toLowerCase())) {
        const command = commandOf(use.input)
        if (command !== '') out.push({ kind: 'run', ...base, command, output: b.content, failed: b.isError })
        continue
      }
      const edit = b.isError ? null : editOf(use.name, use.input, b.content)
      if (edit !== null) out.push({ kind: 'edit', ...base, path: edit.path, lines: edit.lines.slice(0, LINES_MAX), more: Math.max(0, edit.lines.length - LINES_MAX) })
    }
  }
  return out
}

/** The whole walk, oldest first. `turnsOf` answers null for a conversation nobody has, and for one that could not be read. */
export function walkOf(events: readonly HandoverEvent[], turnsOf: (panelId: string) => readonly TranscriptTurn[] | null, now: number): Step[] {
  const all = goes(events, now)
  const said = new Map<Go, Step[]>(all.map((g) => [g, during(g, turnsOf(g.panelId) ?? [])]))
  const out: Step[] = []
  for (const e of events) {
    const go = all.find((g) => g.to === e.at && 'agent' in e && e.agent === g.agent && e.kind !== 'assigned')
    if (go !== undefined) { out.push(...(said.get(go) ?? [])); said.delete(go) }
    // Only a builder's silence is a gap: a reader types nothing.
    const lost = go !== undefined && (e.kind === 'built' || e.kind === 'fixed') && (turnsOf(go.panelId) ?? []).length === 0
    // Being given it is the start of a go, so it is painted as the work it starts.
    const starts = e.kind === 'assigned' ? all.find((g) => g.from === e.at && g.agent === e.agent) : undefined
    out.push({ kind: 'event', at: e.at, mark: starts?.mark ?? markOfEvent(e), event: e, ...(lost ? { lost: go.panelId } : {}) })
  }
  // What is going on now, and a go that ended without a word from the agent, in the place it happened.
  for (const steps of said.values()) {
    for (const s of steps) {
      const i = out.findIndex((o) => o.at > s.at)
      out.splice(i === -1 ? out.length : i, 0, s)
    }
  }
  // Being given it shows nothing, and what was done with it is the next step. Kept only while there is none.
  return out.filter((s, i) => s.kind !== 'event' || s.event.kind !== 'assigned' || i === out.length - 1)
}

/** The track under the slider: each step's colour, across the part of the track that is nearest to it. */
export function trackOf(steps: readonly Pick<Step, 'mark'>[]): string {
  const n = Math.max(1, steps.length - 1)
  const pc = (x: number): string => `${(Math.min(1, Math.max(0, x / n)) * 100).toFixed(2)}%`
  return `linear-gradient(90deg, ${steps.map((s, i) => `var(--z-${s.mark}) ${pc(i - 0.5)} ${pc(i + 0.5)}`).join(', ') || 'var(--z-idle) 0 100%'})`
}
