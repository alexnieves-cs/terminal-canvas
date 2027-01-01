import type { AgentId, HandoverEvent, Room } from '@shared/rooms'
import { outward } from '@shared/outward'
import type { TranscriptTurn } from '@shared/transcript'
import type { Mark } from '@renderer/eight'
import { answers, askedOf, toldOf, type Browsed } from './browse'
import { typedBy, type Hole, type Typed } from './history'

/**
 * M1141. HOW A PIECE OF WORK WAS MADE, one recorded thing after another: every
 * event in the room's record, and between them what each agent's own
 * conversation holds from the time it had the work.
 *
 * M1212. Where git shows a file that the conversations do not account for, that
 * is a step too: the record has a hole there, and it says so.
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
  | { kind: 'edit'; at: number; mark: Mark; phase: Phase; agent: AgentId; path: string; /** What it did to each file, as recorded. */ made: Typed[]; /** Read when they are looked at: a long history has thousands. */ readonly lines: Line[]; readonly more: number }
  | { kind: 'run'; at: number; mark: Mark; phase: Phase; agent: AgentId; command: string; /** As recorded: `outputOf` is what may be shown. */ output: string; failed: boolean }
  | { kind: 'browse'; at: number; mark: Mark; phase: Phase; agent: AgentId; did: Browsed; /** What the page said back to it, as recorded: `outputOf` is what may be shown. */ said?: string }
  | { kind: 'hole'; at: number; mark: Mark; /** Changed, and not by anything the record holds. */ paths: string[]; /** Who had the work last, where their conversation holds nothing: then it may well have been them. Otherwise nobody is named, because a commit shows what came at any time since the one before it. */ silent?: { agent: AgentId; panelId: string }; /** Of these, an edit is recorded without what was typed. */ blind?: string[]; /** Found in the folder as it is now. */ now?: true }

/** Which part of the work somebody was at. */
export type Phase = 'build' | 'break' | 'fix' | 'read'

/** One agent's go at it: from being given it to what it said at the end. */
export interface Go { agent: AgentId; panelId: string; from: number; to: number; mark: Mark; phase: Phase }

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

const PHASE_OF: Partial<Record<HandoverEvent['kind'], Phase>> = { built: 'build', fixed: 'fix', found: 'break', held: 'break', read: 'read' }

/** Every go, a step that was taken back included: the agent did the work all the same. */
export function goes(events: readonly HandoverEvent[], now: number): Go[] {
  const out: Go[] = []
  let open: Go[] = []
  const end = (at: number, by?: HandoverEvent): void => {
    // What it said at the end is what it was doing. A go that ended without a word is what it was given it for.
    const did = by !== undefined ? PHASE_OF[by.kind] : undefined
    out.push(...open.map((g) => ({ ...g, to: at, ...(did !== undefined && by !== undefined && 'agent' in by && by.agent === g.agent ? { phase: did } : {}) })))
    open = []
  }
  // Given it to build, unless what came before was something to check.
  let next: Mark = 'build', built = false, held = false
  for (const e of events) {
    if (e.kind === 'assigned') {
      end(e.at)
      const panelId = panelOf(e)
      if (panelId !== undefined) open = [{ agent: e.agent, panelId, from: e.at, to: e.at, mark: next, phase: next === 'build' ? (built ? 'fix' : 'build') : held ? 'read' : 'break' }]
      continue
    }
    if (e.kind === 'changed' && e.by === 'you') next = 'check'
    if (e.kind === 'undone' || e.kind === 'blocked' || e.kind === 'changed') continue
    end(e.at, e)
    if (e.kind === 'built') built = true
    held = e.kind === 'held'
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
const keyLine = (line: string): string | null => /^["'`]?[-+> \t]{0,8}(?:(?:[^\s:]{1,200}:)?\d{1,6}[ \t:|→-]{1,8})?[-+> \t#/*;%.]{0,12}["'`]?([A-Za-z0-9+/=]*)(?:\\[rn]){0,2}["'`]?[ \t,+.;\\)]{0,6}$/.exec(line.replace(/\u001b\[[0-9;]{0,20}m/g, '').trim())?.[1] ?? null

const KEY = /PRIVATE KEY(?: BLOCK)?-----/, PGP = /-----BEGIN [A-Z ]*PRIVATE KEY BLOCK-----(?:(?!-----BEGIN )[\s\S])*?-----END [A-Z ]*PRIVATE KEY BLOCK-----/g
/**
 * Scrubbed WHOLE, before anything is cut from it: half a key matches no
 * pattern. A key whose end was never recorded goes from where it starts, and
 * one whose start was not goes with the lines of it that are there.
 */
export function safe(text: string): string {
  const all = outward(text, 'an agent').text
  if (!KEY.test(all)) return all
  const kept: string[] = []
  for (const line of all.replace(PGP, '[redacted private key]').replace(/-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*$/, '[redacted private key]').split('\n')) {
    const end = /^[\s\S]*-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----/.exec(line)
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
  if (runs.some((r) => KEY.test(outward(text(r), 'an agent').text))) return lines(' ', text(all))
  return runs.flatMap((r) => lines((r[0] as Line).sign, text(r)))
}

/** The file one tool call changed, or null when it is not one that changes a file. */
function pathOf(name: string, input: Record<string, unknown>): string | null {
  const n = name.toLowerCase()
  if (n === 'edit' && Array.isArray(input.changes)) return input.changes.filter(isRecord).map((c) => str(c.path) ?? '').filter((p) => p !== '').join(', ') || null
  if (n === 'apply_patch') {
    const patch = str(input.patch) ?? str(input.input)
    return patch === undefined ? null : [...patch.matchAll(/\*\*\* (?:(?:Update|Add|Delete) File|Move to): (.+)/g)].map((m) => (m[1] as string).trim()).join(', ') || 'a file'
  }
  const path = str(input.file_path) ?? str(input.notebook_path) ?? str(input.path)
  return path !== undefined && (['write', 'write_file', 'create', 'edit', 'edit_file', 'str_replace', 'notebookedit'].includes(n) || (n === 'multiedit' && Array.isArray(input.edits))) ? path : null
}

/** What one tool call changed, or null when it is not one that changes a file. An edit whose text the record does not hold has no lines, and says so where it is drawn. */
export function editOf(name: string, input: Record<string, unknown>, result: string): { path: string; lines: Line[] } | null {
  const n = name.toLowerCase(), path = pathOf(name, input)
  if (path === null) return null
  if (n === 'edit' && Array.isArray(input.changes)) return { path, lines: diffLines(result) }
  if (n === 'apply_patch') return { path, lines: diffLines(str(input.patch) ?? str(input.input) ?? '') }
  if (n === 'write' || n === 'write_file' || n === 'create') return { path, lines: lines('+', str(input.content) ?? str(input.file_text)) }
  if (n === 'multiedit') return { path, lines: (input.edits as unknown[]).filter(isRecord).flatMap((e) => [...lines('-', str(e.old_string)), ...lines('+', str(e.new_string))]) }
  if (n === 'notebookedit') return { path, lines: lines('+', str(input.new_source)) }
  return { path, lines: [...lines('-', str(input.old_string) ?? str(input.old_str)), ...lines('+', str(input.new_string) ?? str(input.new_str))] }
}

const RUNS = new Set(['bash', 'shell', 'execute', 'exec_command', 'run_terminal_cmd'])
const commandOf = (input: Record<string, unknown>): string => str(input.command) ?? (Array.isArray(input.command) ? input.command.map(String).join(' ') : str(input.cmd) ?? '')

type Browse = Extract<Step, { kind: 'browse' }>
/** No browser answers this fast, so an asking this close to its answer was written down with it. */
const TOGETHER_MS = 20
function during(go: Go, turns: readonly TranscriptTurn[], browsed: readonly Browsed[]): Step[] {
  const uses = new Map<string, { name: string; input: Record<string, unknown>; at: number }>()
  const out: Step[] = []
  const pages = browsed.filter((b) => b.at > go.from && b.at <= go.to).map((did): Browse => ({ kind: 'browse', at: did.at, mark: go.mark, phase: go.phase, agent: go.agent, did }))
  const told = new Set<Browse>()
  for (const turn of turns) {
    for (const b of turn.blocks) {
      if (b.type === 'tool_use') { uses.set(b.id, { name: b.name, input: b.input, at: turn.at }); continue }
      if (b.type !== 'tool_result' || turn.at <= go.from || turn.at > go.to) continue
      const use = uses.get(b.toolUseId)
      if (use === undefined) continue
      const base = { at: turn.at, mark: go.mark, phase: go.phase, agent: go.agent }
      const command = RUNS.has(use.name.toLowerCase()) ? commandOf(use.input) : null, asked = askedOf(use.name, use.input, command)
      if (asked !== null) {
        // The same thing twice: the app saw it happen, and the conversation has what the agent got back. It is one step.
        const said = toldOf(b.content)
        if (asked === 'read') { if (!b.isError && use.input.run_in_background !== true) { out.push({ kind: 'browse', ...base, did: { at: turn.at, what: 'Read the page' }, said }); continue } }
        else {
          // Some conversations write the asking down only with its answer, so after the row. Then it is the last one that fits.
          const fit = pages.filter((p) => !told.has(p) && p.at <= turn.at && answers(p.did, asked, said)), page = fit.find((p) => p.at >= use.at) ?? (turn.at - use.at < TOGETHER_MS ? fit.at(-1) : undefined)
          if (page !== undefined) { page.said = said; told.add(page); continue }
        }
      }
      if (command !== null) {
        if (command !== '') out.push({ kind: 'run', ...base, command, output: b.content, failed: b.isError })
        continue
      }
      const path = b.isError ? null : pathOf(use.name, use.input)
      if (path === null) continue
      let read: Line[] | null = null
      const all = (): Line[] => (read ??= editOf(use.name, use.input, b.content)?.lines ?? [])
      out.push({
        kind: 'edit', ...base, path, made: typedBy(use.name, use.input, b.content).map((t) => ({ at: turn.at, ...t })),
        get lines() { return all().slice(0, LINES_MAX) }, get more() { return Math.max(0, all().length - LINES_MAX) }
      })
    }
  }
  return pages.length === 0 ? out : [...pages, ...out].sort((a, b) => a.at - b.at)
}

/** The whole walk, oldest first. `turnsOf` answers null for a conversation nobody has, and for one that could not be read. */
export function walkOf(events: readonly HandoverEvent[], turnsOf: (panelId: string) => readonly TranscriptTurn[] | null, now: number, browsedBy: (panelId: string) => readonly Browsed[] = () => []): Step[] {
  const all = goes(events, now)
  const said = new Map<Go, Step[]>(all.map((g) => [g, during(g, turnsOf(g.panelId) ?? [], browsedBy(g.panelId))]))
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
  const left = [...said.values()].flat()
  // A step made at the same time as an event comes after it.
  const told = left.length === 0 ? out : [...out.map((s, i) => ({ s, i })), ...left.map((s, i) => ({ s, i: out.length + i }))].sort((a, b) => a.s.at - b.s.at || a.i - b.i).map((x) => x.s)
  // Being given it is where the walk starts, with nothing made yet. After that it shows nothing, and what was done with it is the next step.
  return told.filter((s, i) => s.kind !== 'event' || s.event.kind !== 'assigned' || i === 0 || i === told.length - 1)
}

/** Whether a conversation asks anything of the browser, shown or not. */
export const browses = (turns: readonly TranscriptTurn[]): boolean => turns.some((t) => t.blocks.some((b) => b.type === 'tool_use' && askedOf(b.name, b.input, RUNS.has(b.name.toLowerCase()) ? commandOf(b.input) : null) !== null))

/** The files somebody is at this moment writing: asked for, with no answer yet. What is in them now is theirs, and recorded when it is done. */
export function writingNow(gos: readonly Go[], now: number, turnsOf: (panelId: string) => readonly TranscriptTurn[] | null): string[] {
  return gos.filter((g) => g.to === now).flatMap((g) => {
    const turns = turnsOf(g.panelId) ?? [], answered = new Set(turns.flatMap((t) => t.blocks.flatMap((b) => (b.type === 'tool_result' ? [b.toolUseId] : []))))
    // Since somebody last said something to it: what it had asked for before that was broken off, and is not being written by anybody.
    const since = turns.map((t) => t.role === 'user' && t.blocks.some((b) => b.type !== 'tool_result')).lastIndexOf(true)
    return turns.slice(since + 1).filter((t) => t.at > g.from).flatMap((t) => t.blocks).flatMap((b) => (b.type === 'tool_use' && !answered.has(b.id) ? typedBy(b.name, b.input, '').map((t) => t.path) : []))
  })
}

/** Every recorded edit of the walk, in one list, and where in it each step's own begin. */
export function typedOf(steps: readonly Step[]): { typed: Typed[]; from: number[] } {
  const typed: Typed[] = [], from: number[] = []
  for (const s of steps) { from.push(typed.length); if (s.kind === 'edit') typed.push(...s.made) }
  return { typed, from }
}

/** The holes in their places: each before the first thing recorded after the commit that shows it, which is the hand-over it was made for. */
export function withHoles(steps: readonly Step[], holes: readonly Hole[], gos: readonly Go[] = [], silent: (panelId: string) => boolean = () => false): Step[] {
  const out: Step[] = []
  let h = 0
  const put = (until: number): void => { for (; h < holes.length && (holes[h] as Hole).at - 999 <= until; h++) {
    const { at, paths, now, blind } = holes[h] as Hole
    // Whose go the commit ended: it is made just before that go is written down as over. One that began in the commit's own second may be after it, and then it is nobody's.
    const second = Math.floor(at / 1000) * 1000, go = gos.find((g) => g.from <= second && g.to >= second)
    out.push({ kind: 'hole', at, mark: 'idle', paths, ...(go !== undefined && silent(go.panelId) ? { silent: { agent: go.agent, panelId: go.panelId } } : {}), ...(now === true ? { now } : {}), ...(blind === undefined ? {} : { blind }) })
  } }
  for (const s of steps) {
    if (s.kind === 'event' && out.length > 0) put(s.at)
    out.push(s)
  }
  put(Infinity)
  return out
}

/** The track under the slider: each step's colour, across the part of the track that is nearest to it. Steps alike are one stretch, or a long history costs a stop each. */
export function trackOf(steps: readonly Pick<Step, 'mark'>[]): string {
  const n = Math.max(1, steps.length - 1)
  const pc = (x: number): string => `${(Math.min(1, Math.max(0, x / n)) * 100).toFixed(2)}%`
  const runs: Array<{ mark: Mark; from: number; to: number }> = []
  steps.forEach((s, i) => { const r = runs.at(-1); if (r !== undefined && r.mark === s.mark) r.to = i; else runs.push({ mark: s.mark, from: i, to: i }) })
  return `linear-gradient(90deg, ${runs.map((r) => `var(--z-${r.mark}) ${pc(r.from - 0.5)} ${pc(r.to + 0.5)}`).join(', ') || 'var(--z-idle) 0 100%'})`
}
