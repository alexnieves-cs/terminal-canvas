/**
 * M703. The built-in sources' values, pure: a note's text and numbers, a
 * terminal's lines, and the agents table. The runtime (useWires) decides
 * when each is read; this decides what each says.
 */
import { stripAnsi } from '@shared/ansi'
import { outward } from '@shared/outward'
import { VALUE_LIMITS } from '@shared/studio/port-types'
import type { CommandCard } from '@renderer/command/command-model'

// ── A note ─────────────────────────────────────────────────────────────────

/** A note's text as written, cut to what a text port carries (the end kept: the newest words). */
export function noteText(text: string): string {
  return text.length > VALUE_LIMITS.text ? text.slice(text.length - VALUE_LIMITS.text) : text
}

const NUMBER = /-?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/g

/**
 * Every number in a note, in order: "3, 5 and 8.5" is [3, 5, 8.5]. A comma
 * separates (it is not read as a thousands mark: "1,234" is [1, 234]). Cut
 * to a series' limit, keeping the last.
 */
export function noteNumbers(text: string): number[] {
  const out: number[] = []
  for (const m of text.matchAll(NUMBER)) {
    const n = Number(m[0])
    if (Number.isFinite(n)) out.push(n)
  }
  return out.length > VALUE_LIMITS.series ? out.slice(out.length - VALUE_LIMITS.series) : out
}

// ── A terminal ─────────────────────────────────────────────────────────────

/** Escapes stripAnsi leaves: a charset pick (ESC ( B), keypad and cursor-save modes (ESC = > 7 8). */
const ESC_REST = /\x1b(?:[()*+\-./#%][0-9A-Za-z@<=>]|[=>78c])/g
/** C0 controls but tab, and DEL, after escapes are gone (a lone ESC included). */
const CONTROLS = /[\x00-\x08\x0b-\x1f\x7f]/g

/**
 * One raw line as a person reads it: escapes gone, a carriage return's
 * overwrite applied (a progress bar keeps only its last state), and every
 * other control character dropped.
 */
export function cleanLine(raw: string): string {
  const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw
  const cr = line.lastIndexOf('\r')
  const shown = cr === -1 ? line : line.slice(cr + 1)
  return stripAnsi(shown).replace(ESC_REST, '').replace(CONTROLS, '')
}

/** At most this often a terminal's lines go out, and at most this much is held between. */
export const LINES_EVERY_MS = 250
const HOLD_MAX = VALUE_LIMITS.text * 2

/**
 * A terminal's output as `text` values: whole lines only (the partial line
 * waits for its newline), cleaned, gated (`outward`: pane text leaving for
 * another surface), batched, and sent at most every LINES_EVERY_MS. A batch
 * over the text limit keeps its end, the newest lines.
 */
export class LineGate {
  private partial = ''
  private clipped = false
  private lines: string[] = []
  private held = 0
  private last = 0
  constructor(private readonly source: string, private readonly everyMs = LINES_EVERY_MS) {}

  push(chunk: string): void {
    const parts = (this.partial + chunk).split('\n'), wasClipped = this.clipped
    this.partial = parts.pop() ?? ''
    if (parts.length > 0) this.clipped = false
    // A line that never ends (a progress bar's carriage returns) still cannot grow without bound.
    if (this.partial.length > VALUE_LIMITS.text) {
      this.partial = this.partial.slice(this.partial.length - VALUE_LIMITS.text)
      this.clipped = true
    }
    for (const [i, raw] of parts.entries()) {
      // M1401. A line that lost its start may start inside a key.
      const line = i === 0 && wasClipped ? outward(cleanLine(raw), this.source, { start: 'word' }).text : cleanLine(raw)
      this.lines.push(line)
      this.held += line.length + 1
    }
    while (this.held > HOLD_MAX && this.lines.length > 1) this.held -= (this.lines.shift() as string).length + 1
  }

  /** The batch to send now, or null (nothing whole yet, or too soon since the last). */
  take(now: number): string | null {
    if (this.lines.length === 0 || now - this.last < this.everyMs) return null
    this.last = now
    let text = this.lines.join('\n')
    this.lines = []
    this.held = 0
    const long = text.length > VALUE_LIMITS.text
    if (long) text = text.slice(text.length - VALUE_LIMITS.text)
    return outward(text, this.source, { start: long ? 'word' : 'line' }).text.slice(-VALUE_LIMITS.text)
  }

  /** Drop what is held (the wire went, or the panel paused): stale lines are not sent later. */
  clear(): void { this.partial = ''; this.clipped = false; this.lines = []; this.held = 0 }
}

// ── The agents table ───────────────────────────────────────────────────────

/**
 * The columns, in order. A row is `[kind, task, folder, state, waited]`;
 * `waited` is whole seconds since the agent entered its state (for a row in
 * wants-you, how long it has waited on you). There is no header row, and no
 * column for money or tokens: the table says who is doing what, never what
 * it costs.
 */
export const AGENTS_COLUMNS = ['kind', 'task', 'folder', 'state', 'waited'] as const
export type AgentsRow = [kind: string, task: string, folder: string, state: string, waited: number]

const CELL_MAX = 120

/** One row per agent from the Command page's cards. A plain shell is not an agent and has no row. */
export function agentsTable(cards: readonly Pick<CommandCard, 'agent' | 'task' | 'folder' | 'state' | 'since'>[], now: number): AgentsRow[] {
  const rows: AgentsRow[] = []
  for (const c of cards) {
    if (c.agent === 'shell' || c.agent === 'task') continue
    const waited = Number.isFinite(c.since) && c.since > 0 ? Math.max(0, Math.floor((now - c.since) / 1000)) : 0
    rows.push([c.agent.slice(0, CELL_MAX), c.task.slice(0, CELL_MAX), c.folder.slice(0, CELL_MAX), String(c.state), waited])
    if (rows.length >= VALUE_LIMITS.tableRows) break
  }
  return rows
}
