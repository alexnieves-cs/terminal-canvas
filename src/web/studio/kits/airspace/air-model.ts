/* Airspace kit (M704): the plan both views draw from. Pure: no DOM, no
   three.js, so verify:app-kits runs it in plain node.

   The input is the Agents table (src/renderer/wires/wire-sources.ts): one
   row per agent, `[kind, task, folder, state, waited]`, no header, no money
   or tokens. Each folder becomes a block of towers (made up from the folder's
   name, so the same folder always looks the same), and each agent a craft
   over its folder: amber when it wants you, cyan while it works, grey and
   landed when it is idle. An exited agent has no craft. The table has no
   review column, so there is no review lane here. */

export type AirLane = 'needs' | 'working' | 'idle'
export interface AirRow { kind: string; task: string; folder: string; lane: AirLane; waited: number }
export interface Tower { x: number; z: number; w: number; d: number; h: number }
export interface Block { folder: string; x: number; z: number; size: number; towers: Tower[]; top: number }
export interface Craft { key: string; row: AirRow; block: number; x: number; z: number; alt: number }
export interface Plan { blocks: Block[]; crafts: Craft[]; counts: Record<AirLane, number>; hidden: number; cx: number; cz: number; reach: number }

export const MAX_FOLDERS = 16
export const MAX_CRAFTS = 48
export const BLOCK = 26
const GAP = 12
const CELL = 6

/** The lane a state puts an agent in; null for an agent with no craft (exited) or a state the table never sends. */
export function laneOfState(state: string): AirLane | null {
  if (state === 'wants-you') return 'needs'
  if (state === 'busy' || state === 'starting') return 'working'
  if (state === 'idle') return 'idle'
  return null
}

const STATES = new Set(['starting', 'busy', 'idle', 'wants-you', 'exited'])
const cell = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 120) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')

/**
 * The rows of an Agents table. `skipped` counts rows that are not agent rows
 * (too short, or a state the table never sends), so a kit wired to some other
 * table can say so instead of drawing an empty sky.
 */
export function readRows(v: unknown): { rows: AirRow[]; skipped: number; exited: number } {
  const rows: AirRow[] = []
  let skipped = 0
  let exited = 0
  if (!Array.isArray(v)) return { rows, skipped: 0, exited: 0 }
  for (const r of v) {
    if (!Array.isArray(r) || r.length < 5 || typeof r[3] !== 'string' || !STATES.has(r[3])) { skipped++; continue }
    const lane = laneOfState(r[3])
    if (!lane) { exited++; continue }
    const waited = typeof r[4] === 'number' && Number.isFinite(r[4]) && r[4] > 0 ? Math.floor(r[4]) : 0
    rows.push({ kind: cell(r[0]) || 'agent', task: cell(r[1]), folder: cell(r[2]), lane, waited })
  }
  return { rows, skipped, exited }
}

/** A 32-bit hash of a string (FNV-1a), the seed for a folder's towers. */
export function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}

function rng(seed: number): () => number {
  let a = seed || 1
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

/** A folder's towers: a 4 by 4 grid with a few lots empty, heights from the folder's name. */
export function towersOf(folder: string, x0: number, z0: number): Tower[] {
  const r = rng(hash(folder || '(no folder)'))
  const out: Tower[] = []
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (r() < 0.22) continue
      const w = 3 + r() * 1.6, d = 3 + r() * 1.6
      out.push({ x: x0 + 1 + CELL * i + CELL / 2, z: z0 + 1 + CELL * j + CELL / 2, w, d, h: 1.2 + Math.pow(r(), 1.8) * 13 })
    }
  }
  return out
}

/** Who matters most first: wants you (longest wait first), then working, then idle. */
export function order(rows: readonly AirRow[]): AirRow[] {
  const rank: Record<AirLane, number> = { needs: 0, working: 1, idle: 2 }
  return [...rows].sort((a, b) => rank[a.lane] - rank[b.lane] || (a.lane === 'needs' ? b.waited - a.waited : 0) || a.folder.localeCompare(b.folder) || a.kind.localeCompare(b.kind) || a.task.localeCompare(b.task))
}

/**
 * The plan: blocks in a grid (folders in name order), crafts over them.
 * Only the first MAX_CRAFTS agents by order() get a craft and only the first
 * MAX_FOLDERS folders a block; `hidden` counts the agents left out, so the
 * counts always cover every row.
 */
export function plan(all: readonly AirRow[]): Plan {
  const counts: Record<AirLane, number> = { needs: 0, working: 0, idle: 0 }
  for (const r of all) counts[r.lane]++
  const shown: AirRow[] = []
  const folders: string[] = []
  for (const r of order(all)) {
    if (shown.length >= MAX_CRAFTS) break
    if (!folders.includes(r.folder)) { if (folders.length >= MAX_FOLDERS) continue; folders.push(r.folder) }
    shown.push(r)
  }
  folders.sort((a, b) => a.localeCompare(b))
  const cols = Math.max(1, Math.ceil(Math.sqrt(folders.length)))
  const rowsN = Math.max(1, Math.ceil(folders.length / cols))
  const step = BLOCK + GAP
  const blocks: Block[] = folders.map((folder, i) => {
    const x = (i % cols) * step, z = Math.floor(i / cols) * step
    const towers = towersOf(folder, x, z)
    return { folder, x, z, size: BLOCK, towers, top: towers.reduce((m, t) => Math.max(m, t.h), 0) }
  })
  const per = new Map<number, number>()
  const seen = new Map<string, number>()
  const crafts: Craft[] = shown.map((row) => {
    const b = folders.indexOf(row.folder)
    const blk = blocks[b]
    const n = per.get(b) ?? 0
    per.set(b, n + 1)
    const base = `${row.kind}|${row.folder}|${row.task}`
    const k = seen.get(base) ?? 0
    seen.set(base, k + 1)
    const ang = n * 2.4, rad = n === 0 ? 0 : 4 + 2.2 * Math.sqrt(n)
    const alt = row.lane === 'idle' ? 0.9 : blk.top + (row.lane === 'needs' ? 9 : 6)
    return { key: `${base}#${k}`, row, block: b, x: blk.x + BLOCK / 2 + Math.cos(ang) * rad, z: blk.z + BLOCK / 2 + Math.sin(ang) * rad, alt }
  })
  const W = cols * step - GAP, D = rowsN * step - GAP
  return { blocks, crafts, counts, hidden: all.length - shown.length, cx: W / 2, cz: D / 2, reach: Math.max(W, D, BLOCK) }
}

/** How long, in the words the Command page uses: 40 s, 4 min, 1 h 5 min. */
export function waitedText(s: number): string {
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.floor(s / 60)} min`
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60)
  return m ? `${h} h ${m} min` : `${h} h`
}

/** An agent's kind as a name: claude reads Claude. */
export function kindName(kind: string): string { return kind ? kind[0].toUpperCase() + kind.slice(1) : 'Agent' }

/** The header words. */
export function statusText(p: Plan | null, skipped: number): string {
  if (!p) return 'waiting for the Agents table'
  const total = p.counts.needs + p.counts.working + p.counts.idle
  if (total === 0) return skipped ? 'no agent rows in this table' : 'no agents right now'
  const parts = [p.counts.needs ? `${p.counts.needs} need you` : '', p.counts.working ? `${p.counts.working} working` : '', p.counts.idle ? `${p.counts.idle} idle` : ''].filter(Boolean)
  return parts.join(', ')
}

/** The craft a view of "needs" flies to: whoever has waited longest on you. */
export function longestAsk(p: Plan): Craft | null {
  let best: Craft | null = null
  for (const c of p.crafts) if (c.row.lane === 'needs' && (!best || c.row.waited > best.row.waited)) best = c
  return best
}
