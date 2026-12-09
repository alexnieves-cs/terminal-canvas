import type { AgentEvent, AgentStatus } from '@shared/world-events'
import type { JournalEntry } from './world-replay'
import { isEditTool, toolActivity, type Activity } from './world-activity'

/**
 * M706, M708–M710. Where every token stands in each lens — the facts the
 * lenses share, and one pure layout per lens, so `verify:world-lens` checks
 * them in plain node and the scene (`WorldLenses.tsx`) only uploads the
 * numbers and morphs between them.
 *
 * The tokens are the same in every lens, in one fixed order (agents, then
 * files, then finished things), so a token's slot in the morph buffer is its
 * identity: the star in the Web IS the drone in the City.
 *
 * Every layout is seeded and deterministic: the same facts give the same
 * picture, so a golden can pin it and the room never jumps on a re-layout.
 */

// ── the facts ────────────────────────────────────────────────────────────────

export interface LensAgent {
  id: string
  name: string
  status: AgentStatus
  /** The task (board item) it is on, or null. */
  taskId: string | null
}

export interface LensTouch {
  agentId: string
  at: number
  write: boolean
}

export interface LensFile {
  path: string
  name: string
  /** Top folder: the City's district. Empty for a file at the root. */
  district: string
  touches: readonly LensTouch[]
  /** Two or more agents wrote it: the conflict. */
  conflict: boolean
  /** Lines changed this session, when the repo shape said (P3); else null and edits stand in. */
  lines: number | null
}

export interface LensDone {
  id: string
  title: string
  members: readonly string[]
  /** How many files its members wrote in the window: the crystal's facets. */
  files: number
  /** Edits its members made: the crystal's height. */
  edits: number
  /** When it reached done, as far as the room knows (the newest member event). */
  at: number
}

export interface LensEvent {
  agentId: string
  at: number
  activity: Activity
}

export interface LensGate {
  agentId: string
  /** The wait started and (if it has) ended. */
  from: number
  to: number | null
}

export interface LensFacts {
  agents: readonly LensAgent[]
  files: readonly LensFile[]
  done: readonly LensDone[]
  events: readonly LensEvent[]
  gates: readonly LensGate[]
  handoffs: readonly { from: string; to: string; firedAt: number | null }[]
  now: number
}

/** The most file tokens the lenses carry; the most-touched win, a conflict always. */
export const FILE_TOKENS_MAX = 160
/** The most finished things the Hall shows as crystals. */
export const DONE_MAX = 200

const nameOf = (path: string): string => path.split('/').filter(Boolean).pop() ?? path
const districtOf = (path: string): string => {
  const parts = path.split('/').filter(Boolean)
  return parts.length > 1 ? parts[0]! : ''
}

export interface FactsInput {
  agents: readonly LensAgent[]
  journal: readonly JournalEntry[]
  tasks: readonly { id: string; title: string; state: string; members: readonly string[] }[]
  handoffs: readonly { from: string; to: string; firedAt: number | null }[]
  /** Lines changed per path, when the repo shape is known. */
  lines?: ReadonlyMap<string, number>
  /** The repository root: an absolute path under it is made relative, so it lands on the City's lot. */
  root?: string | null
  now: number
}

/** A path under `root` made relative to it; anything else as it came. */
export function relativeTo(path: string | undefined, root: string | null): string | undefined {
  if (path === undefined || root === null || root === '') return path
  const base = root.endsWith('/') ? root : `${root}/`
  return path.startsWith(base) ? path.slice(base.length) : path
}

/** The lenses' facts, folded from the journal (the last hour) and the board. */
export function lensFacts(input: FactsInput): LensFacts {
  const known = new Set(input.agents.map((a) => a.id))
  const files = new Map<string, LensTouch[]>()
  const events: LensEvent[] = []
  const gates: LensGate[] = []
  const open = new Map<string, number>()
  for (const { at, event } of input.journal) {
    if (!known.has(event.agentId)) continue
    if (event.type === 'tool_call' && event.payload.status === 'started') {
      events.push({ agentId: event.agentId, at, activity: toolActivity(event.payload.tool, event.payload.summary) })
      const path = relativeTo(event.payload.path, input.root ?? null)
      if (path !== undefined && path !== '') {
        const list = files.get(path) ?? []
        list.push({ agentId: event.agentId, at, write: isEditTool(event.payload.tool) })
        files.set(path, list)
      }
    } else if (event.type === 'status') {
      const waiting = open.get(event.agentId)
      if (event.payload === 'waiting_approval') {
        if (waiting === undefined) open.set(event.agentId, at)
      } else if (waiting !== undefined) {
        gates.push({ agentId: event.agentId, from: waiting, to: at })
        open.delete(event.agentId)
      }
      if (event.payload === 'error') events.push({ agentId: event.agentId, at, activity: 'stuck' })
    } else if (event.type === 'message') {
      events.push({ agentId: event.agentId, at, activity: 'talk' })
    }
  }
  for (const [agentId, from] of open) gates.push({ agentId, from, to: null })
  const fileList: LensFile[] = [...files].map(([path, touches]) => {
    const writers = new Set(touches.filter((t) => t.write).map((t) => t.agentId))
    return { path, name: nameOf(path), district: districtOf(path), touches, conflict: writers.size >= 2, lines: input.lines?.get(path) ?? null }
  })
  fileList.sort((a, b) => Number(b.conflict) - Number(a.conflict) || b.touches.length - a.touches.length || a.path.localeCompare(b.path))
  const kept = fileList.slice(0, FILE_TOKENS_MAX).sort((a, b) => a.path.localeCompare(b.path))
  const done: LensDone[] = input.tasks.filter((t) => FINISHED.has(t.state)).slice(0, DONE_MAX).map((t) => {
    const members = new Set(t.members)
    const wrote = kept.filter((f) => f.touches.some((x) => x.write && members.has(x.agentId)))
    const edits = wrote.reduce((n, f) => n + f.touches.filter((x) => x.write && members.has(x.agentId)).length, 0)
    const at = Math.max(0, ...kept.flatMap((f) => f.touches.filter((x) => members.has(x.agentId)).map((x) => x.at)))
    return { id: t.id, title: t.title, members: t.members, files: wrote.length, edits, at }
  })
  return { agents: input.agents, files: kept, done, events, gates, handoffs: input.handoffs, now: input.now }
}

/** The board's columns whose work an agent has finished: done, and waiting on a review of it. */
const FINISHED: ReadonlySet<string> = new Set(['done', 'review'])

// ── the token buffer ─────────────────────────────────────────────────────────

/** One token's place: position, a uniform scale (0 = hidden in this lens) and a y stretch (1 when absent). */
export interface Place {
  x: number
  y: number
  z: number
  s: number
  t?: number
}

export interface Layout {
  agents: Place[]
  files: Place[]
  done: Place[]
  /** The layout's half-extent on the floor, for the camera's framing. */
  span: number
}

const HIDDEN: Place = { x: 0, y: -2, z: 0, s: 0 }

/** A seeded unit random from a string: the same id lands in the same place every time. */
export function seeded(text: string, salt = 0): number {
  let h = 2166136261 ^ salt
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

// ── Web (M708) ───────────────────────────────────────────────────────────────

export interface WebEdge {
  /** Agent index and file index into the facts. */
  agent: number
  file: number
  /** 0…1, the touches in the last hour with a 10-minute half-life. */
  weight: number
  /** The last action's direction: a write flows agent → file, a read file → agent. */
  write: boolean
}

export const WEB_HALF_LIFE_MS = 10 * 60_000

export function webEdges(facts: LensFacts): WebEdge[] {
  const index = new Map(facts.agents.map((a, i) => [a.id, i]))
  const out: WebEdge[] = []
  facts.files.forEach((f, fi) => {
    const per = new Map<string, { w: number; last: LensTouch }>()
    for (const t of f.touches) {
      const w = 0.5 ** ((facts.now - t.at) / WEB_HALF_LIFE_MS)
      const prev = per.get(t.agentId)
      per.set(t.agentId, { w: (prev?.w ?? 0) + w, last: prev === undefined || t.at >= prev.last.at ? t : prev.last })
    }
    for (const [agentId, { w, last }] of per) {
      const ai = index.get(agentId)
      if (ai === undefined) continue
      out.push({ agent: ai, file: fi, weight: Math.min(1, w / 3), write: last.write })
    }
  })
  return out
}

/**
 * A seeded 3D force layout: springs along the edges, repulsion between every
 * pair, a pull of each agent toward its task's centre (so a task reads as a
 * cluster) and a weak pull to the origin. O(n²) per iteration — fine under the
 * 300-node budget. Warm-started from `previous` so a re-layout drifts instead
 * of jumping. Returns positions for agents then files.
 */
export function webLayout(facts: LensFacts, previous?: ReadonlyMap<string, { x: number; y: number; z: number }>, iterations = 200): Layout {
  const ids = [...facts.agents.map((a) => `a:${a.id}`), ...facts.files.map((f) => `f:${f.path}`)]
  const n = ids.length
  const px = new Float64Array(n), py = new Float64Array(n), pz = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const p = previous?.get(ids[i]!)
    if (p !== undefined) { px[i] = p.x; py[i] = p.y; pz[i] = p.z; continue }
    const r = 4 + seeded(ids[i]!, 1) * 4
    const a = seeded(ids[i]!, 2) * Math.PI * 2
    px[i] = Math.cos(a) * r; pz[i] = Math.sin(a) * r; py[i] = 2 + (seeded(ids[i]!, 3) - 0.5) * 4
  }
  const na = facts.agents.length
  const edges = webEdges(facts)
  const tasks = new Map<string, number[]>()
  facts.agents.forEach((a, i) => { if (a.taskId !== null) tasks.set(a.taskId, [...(tasks.get(a.taskId) ?? []), i]) })
  const fx = new Float64Array(n), fy = new Float64Array(n), fz = new Float64Array(n)
  for (let it = 0; it < iterations; it++) {
    const cool = 0.12 * (1 - it / iterations) + 0.01
    fx.fill(0); fy.fill(0); fz.fill(0)
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = px[i]! - px[j]!, dy = py[i]! - py[j]!, dz = pz[i]! - pz[j]!
        const d2 = Math.max(0.04, dx * dx + dy * dy + dz * dz)
        const big = (i < na ? 2.2 : 1) * (j < na ? 2.2 : 1)
        const f = (big * 1.6) / d2
        fx[i] += dx * f; fy[i] += dy * f; fz[i] += dz * f
        fx[j] -= dx * f; fy[j] -= dy * f; fz[j] -= dz * f
      }
    }
    for (const e of edges) {
      const i = e.agent, j = na + e.file
      const dx = px[j]! - px[i]!, dy = py[j]! - py[i]!, dz = pz[j]! - pz[i]!
      const d = Math.hypot(dx, dy, dz) || 1
      const f = ((d - 2.2) / d) * (0.25 + e.weight * 0.6)
      fx[i] += dx * f; fy[i] += dy * f; fz[i] += dz * f
      fx[j] -= dx * f; fy[j] -= dy * f; fz[j] -= dz * f
    }
    for (const members of tasks.values()) {
      let cx = 0, cy = 0, cz = 0
      for (const i of members) { cx += px[i]!; cy += py[i]!; cz += pz[i]! }
      cx /= members.length; cy /= members.length; cz /= members.length
      for (const i of members) { fx[i] += (cx - px[i]!) * 0.08; fy[i] += (cy - py[i]!) * 0.08; fz[i] += (cz - pz[i]!) * 0.08 }
    }
    for (let i = 0; i < n; i++) {
      fx[i] -= px[i]! * 0.02; fy[i] -= (py[i]! - 2.5) * 0.04; fz[i] -= pz[i]! * 0.02
      const m = Math.hypot(fx[i]!, fy[i]!, fz[i]!)
      const step = Math.min(m, 1.5) * cool * 4
      if (m > 0) { px[i] += (fx[i]! / m) * step; py[i] += (fy[i]! / m) * step; pz[i] += (fz[i]! / m) * step }
      py[i] = Math.max(0.6, py[i]!)
    }
  }
  let span = 4
  const place = (i: number, s: number): Place => {
    span = Math.max(span, Math.abs(px[i]!), Math.abs(pz[i]!))
    return { x: px[i]!, y: py[i]!, z: pz[i]!, s }
  }
  const agents = facts.agents.map((_, i) => place(i, 1.3))
  const files = facts.files.map((f, i) => place(na + i, f.conflict ? 0.6 : 0.3 + Math.min(0.35, f.touches.length * 0.03)))
  return { agents, files, done: facts.done.map(() => HIDDEN), span }
}

/** Positions keyed the way `webLayout` warm-starts from. */
export function webMemory(facts: LensFacts, layout: Layout): Map<string, { x: number; y: number; z: number }> {
  const m = new Map<string, { x: number; y: number; z: number }>()
  facts.agents.forEach((a, i) => m.set(`a:${a.id}`, layout.agents[i]!))
  facts.files.forEach((f, i) => m.set(`f:${f.path}`, layout.files[i]!))
  return m
}

// ── City (M709) ──────────────────────────────────────────────────────────────

export interface Rect { x: number; z: number; w: number; d: number }

/**
 * Squarified treemap (Bruls, Huizing, van Wijk): lay `weights` into `rect`
 * keeping each cell as close to square as the row allows. Returns one rect per
 * weight, in input order. Zero and negative weights get an empty rect.
 */
export function squarify(weights: readonly number[], rect: Rect): Rect[] {
  const out: Rect[] = weights.map(() => ({ x: rect.x, z: rect.z, w: 0, d: 0 }))
  const items = weights.map((w, i) => ({ w: Math.max(0, w), i })).filter((v) => v.w > 0).sort((a, b) => b.w - a.w)
  const total = items.reduce((s, v) => s + v.w, 0)
  if (total <= 0) return out
  const scale = (rect.w * rect.d) / total
  let free = { ...rect }
  let row: { w: number; i: number }[] = []
  const worst = (r: { w: number }[], side: number): number => {
    const s = r.reduce((a, v) => a + v.w * scale, 0)
    const mx = Math.max(...r.map((v) => v.w * scale)), mn = Math.min(...r.map((v) => v.w * scale))
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn))
  }
  const layRow = (r: { w: number; i: number }[]): void => {
    const s = r.reduce((a, v) => a + v.w * scale, 0)
    if (free.w >= free.d) {
      const w = s / free.d
      let z = free.z
      for (const v of r) { const d = (v.w * scale) / w; out[v.i] = { x: free.x, z, w, d }; z += d }
      free = { x: free.x + w, z: free.z, w: free.w - w, d: free.d }
    } else {
      const d = s / free.w
      let x = free.x
      for (const v of r) { const w = (v.w * scale) / d; out[v.i] = { x, z: free.z, w, d }; x += w }
      free = { x: free.x, z: free.z + d, w: free.w, d: free.d - d }
    }
  }
  for (const item of items) {
    const side = Math.min(free.w, free.d)
    if (row.length === 0 || worst([...row, item], side) <= worst(row, side)) row.push(item)
    else { layRow(row); row = [item] }
  }
  if (row.length > 0) layRow(row)
  return out
}

/** A building's height: lines changed when known, else edits; a file only read is a low block. */
export function buildingHeight(f: Pick<LensFile, 'lines' | 'touches'>): number {
  const edits = f.touches.filter((t) => t.write).length
  const basis = f.lines !== null ? Math.log2(1 + f.lines) * 0.55 : Math.log2(1 + edits) * 1.3
  return Math.min(6, Math.max(0.35, basis))
}

export interface CityPlan {
  districts: { name: string; rect: Rect }[]
  /**
   * Untouched files from the repo shape, as low dormant blocks (scenery). M714: `h` is the block's
   * height — a hair for a file unchanged since the last commit, taller by the log of its changed
   * lines for one changed earlier and not touched this hour — so the skyline has a real texture.
   */
  footprints: (Rect & { h: number; lines: number; path: string })[]
  layout: Layout
}

/** The district a path lives in, for the city's footprints. */
export interface RepoFile { path: string; lines: number }

/**
 * The repository as a city. Districts are top folders, sized by file count;
 * inside a district, files sit on a grid of square lots in path order, so the
 * same repo is the same city every time. Touched files are buildings (tokens);
 * the rest are footprints. Agents hover as drones over the file they touched last.
 */
/** M714. A dormant block's height: 0.1 unchanged, growing with the log of its changed lines, below any building's floor. */
export function dormantHeight(lines: number): number {
  return lines > 0 ? Math.min(0.6, 0.1 + Math.log2(1 + lines) * 0.06) : 0.1
}

export function cityLayout(facts: LensFacts, repo: readonly RepoFile[] = []): CityPlan {
  const all = new Map<string, number>()
  for (const r of repo) all.set(r.path, r.lines)
  for (const f of facts.files) if (!all.has(f.path)) all.set(f.path, 0)
  const paths = [...all.keys()].sort()
  const byDistrict = new Map<string, string[]>()
  for (const p of paths) {
    const d = districtOf(p)
    byDistrict.set(d, [...(byDistrict.get(d) ?? []), p])
  }
  const names = [...byDistrict.keys()].sort()
  const lot = 1.3
  const area = Math.max(1, paths.length) * lot * lot * 1.6
  const side = Math.sqrt(area)
  const rects = squarify(names.map((n) => byDistrict.get(n)!.length), { x: -side / 2, z: -side / 2, w: side, d: side })
  const lotOf = new Map<string, { x: number; z: number; size: number }>()
  names.forEach((name, i) => {
    const r = rects[i]!
    const files = byDistrict.get(name)!
    const inner = { x: r.x + 0.35, z: r.z + 0.35, w: Math.max(0.1, r.w - 0.7), d: Math.max(0.1, r.d - 0.7) }
    const cols = Math.max(1, Math.round(Math.sqrt((files.length * inner.w) / inner.d)))
    const rows = Math.ceil(files.length / cols)
    const cw = inner.w / cols, cd = inner.d / Math.max(1, rows)
    const size = Math.max(0.15, Math.min(cw, cd) * 0.78)
    files.forEach((p, k) => {
      lotOf.set(p, { x: inner.x + ((k % cols) + 0.5) * cw, z: inner.z + (Math.floor(k / cols) + 0.5) * cd, size })
    })
  })
  const touched = new Set(facts.files.map((f) => f.path))
  const footprints = paths.filter((p) => !touched.has(p)).map((p) => {
    const l = lotOf.get(p)!
    const lines = all.get(p) ?? 0
    return { x: l.x, z: l.z, w: l.size, d: l.size, h: dormantHeight(lines), lines, path: p }
  })
  const files = facts.files.map((f): Place => {
    const l = lotOf.get(f.path)!
    const h = buildingHeight(f)
    // A unit cube scaled to the lot, stretched to its height; y is its middle.
    return { x: l.x, y: h / 2, z: l.z, s: l.size, t: h / l.size }
  })
  const agents = facts.agents.map((a, i): Place => {
    let bestAt = -Infinity
    let bestI = -1
    facts.files.forEach((f, fi) => {
      for (const t of f.touches) if (t.agentId === a.id && t.at > bestAt) { bestAt = t.at; bestI = fi }
    })
    if (bestI < 0) {
      // Not on a file yet: parked in a ring outside the city.
      const ang = (i / Math.max(1, facts.agents.length)) * Math.PI * 2
      return { x: Math.cos(ang) * (side / 2 + 2), y: 1.6, z: Math.sin(ang) * (side / 2 + 2), s: 0.45 }
    }
    const b = files[bestI]!
    return { x: b.x, y: b.s * (b.t ?? 1) + 1.5, z: b.z, s: 0.45 }
  })
  return {
    districts: names.map((name, i) => ({ name: name === '' ? '(root)' : name, rect: rects[i]! })),
    footprints,
    layout: { agents, files, done: facts.done.map(() => HIDDEN), span: side / 2 + 2 }
  }
}

/** One agent's route through the city this hour: the lots it touched, in order, repeats folded. */
export function cityTrail(facts: LensFacts, plan: CityPlan, agentId: string): { x: number; z: number }[] {
  const touches: { at: number; i: number }[] = []
  facts.files.forEach((f, i) => { for (const t of f.touches) if (t.agentId === agentId) touches.push({ at: t.at, i }) })
  touches.sort((a, b) => a.at - b.at)
  const out: { x: number; z: number }[] = []
  let last = -1
  for (const t of touches) {
    if (t.i === last) continue
    last = t.i
    const b = plan.layout.files[t.i]!
    out.push({ x: b.x, z: b.z })
  }
  return out
}

// ── River (M710) ─────────────────────────────────────────────────────────────

/** Metres of river per minute for the recent stretch, and how long that stretch is. */
export const RIVER_M_PER_MIN = 1
export const RIVER_LINEAR_MS = 15 * 60_000
export const RIVER_LANE_GAP = 1.5
/** Events per lane are bucketed this finely, so the hour's journal is at most a few thousand glyphs. */
export const RIVER_BUCKET_MS = 10_000

/** How far upstream (−z) a moment `ageMs` ago sits: linear for 15 minutes, then log-compressed. */
export function riverZ(ageMs: number): number {
  const age = Math.max(0, ageMs)
  const min = age / 60_000
  if (age <= RIVER_LINEAR_MS) return -min * RIVER_M_PER_MIN
  const base = (RIVER_LINEAR_MS / 60_000) * RIVER_M_PER_MIN
  return -(base + Math.log1p(min - RIVER_LINEAR_MS / 60_000) * 3.4)
}

export function laneX(index: number, count: number): number {
  return (index - (count - 1) / 2) * RIVER_LANE_GAP
}

export interface RiverGlyph { x: number; z: number; activity: Activity; count: number; agent: number }

/** The journal's events as glyphs: one per agent, per kind, per `RIVER_BUCKET_MS`. */
export function riverGlyphs(facts: LensFacts): RiverGlyph[] {
  const index = new Map(facts.agents.map((a, i) => [a.id, i]))
  const buckets = new Map<string, RiverGlyph>()
  for (const e of facts.events) {
    const ai = index.get(e.agentId)
    if (ai === undefined) continue
    const b = Math.floor(e.at / RIVER_BUCKET_MS)
    const key = `${ai}|${e.activity}|${b}`
    const prev = buckets.get(key)
    if (prev !== undefined) { prev.count++; continue }
    buckets.set(key, { x: laneX(ai, facts.agents.length), z: riverZ(facts.now - b * RIVER_BUCKET_MS), activity: e.activity, count: 1, agent: ai })
  }
  return [...buckets.values()]
}

/** A wait as a gate across the lane: its depth along the river is how long the agent waited for a person. */
export function riverGates(facts: LensFacts): { x: number; z0: number; z1: number; open: boolean }[] {
  const index = new Map(facts.agents.map((a, i) => [a.id, i]))
  return facts.gates.flatMap((g) => {
    const ai = index.get(g.agentId)
    if (ai === undefined) return []
    const z0 = riverZ(facts.now - g.from)
    const z1 = riverZ(facts.now - (g.to ?? facts.now))
    return [{ x: laneX(ai, facts.agents.length), z0, z1, open: g.to === null }]
  })
}

export function riverLayout(facts: LensFacts): Layout {
  const n = facts.agents.length
  const agents = facts.agents.map((_, i): Place => ({ x: laneX(i, n), y: 0.2, z: 1.2, s: 0.55 }))
  const index = new Map(facts.agents.map((a, i) => [a.id, i]))
  const files = facts.files.map((f, i): Place => {
    const last = f.touches[f.touches.length - 1]
    const ai = last === undefined ? undefined : index.get(last.agentId)
    if (last === undefined || ai === undefined) return HIDDEN
    return { x: laneX(ai, n) + (seeded(f.path, i) - 0.5) * 0.6, y: 0.5, z: riverZ(facts.now - last.at), s: f.conflict ? 0.34 : 0.2 }
  })
  const done = facts.done.map((d, i): Place => ({ x: (i % 2 === 0 ? -1 : 1) * ((n / 2) * RIVER_LANE_GAP + 1.6), y: 0.4, z: riverZ(facts.now - d.at), s: 0.35 }))
  return { agents, files, done, span: Math.max(6, (n / 2) * RIVER_LANE_GAP + 3, -riverZ(60 * 60_000) / 2) }
}

// ── Hall (M710) ──────────────────────────────────────────────────────────────

export interface Crystal {
  /** Height in metres: the change. */
  height: number
  /** Radius: the files touched. */
  radius: number
  /** Facets for the seeded icosahedron's detail and twist. */
  facets: number
  /** Seed for the shape, from the id, so a crystal always looks the same. */
  seed: number
}

export function crystalOf(d: Pick<LensDone, 'id' | 'edits' | 'files'>): Crystal {
  return {
    height: Math.min(4.5, 0.9 + Math.log2(1 + d.edits) * 0.7),
    radius: Math.min(0.9, 0.35 + Math.log2(1 + d.files) * 0.14),
    facets: Math.max(4, Math.min(20, 4 + d.files)),
    seed: seeded(d.id, 7)
  }
}

/** A spiral garden, newest at the front; agents stand in an arc behind it, files fold into the crystal they made. */
export function hallLayout(facts: LensFacts): Layout {
  const order = facts.done.map((d, i) => ({ d, i })).sort((a, b) => b.d.at - a.d.at || a.d.id.localeCompare(b.d.id))
  const done: Place[] = facts.done.map(() => HIDDEN)
  let span = 5
  order.forEach(({ d, i }, k) => {
    const a = k * 0.92 + Math.PI / 2
    const r = 2.2 + k * 0.58
    const c = crystalOf(d)
    done[i] = { x: Math.cos(a) * r, y: 0.25 + c.height / 2, z: Math.sin(a) * r * 0.8, s: c.radius, t: c.height / c.radius }
    span = Math.max(span, r + 1)
  })
  const n = facts.agents.length
  const agents = facts.agents.map((_, i): Place => {
    const a = Math.PI * (0.15 + (0.7 * i) / Math.max(1, n - 1))
    return { x: -Math.cos(a) * (span + 2), y: 0.4, z: -Math.sin(a) * (span * 0.6) - 1, s: 0.6 }
  })
  const owner = new Map<string, number>()
  facts.done.forEach((d, i) => d.members.forEach((m) => owner.set(m, i)))
  const files = facts.files.map((f): Place => {
    const writer = f.touches.find((t) => t.write)
    const di = writer === undefined ? undefined : owner.get(writer.agentId)
    if (di === undefined) return HIDDEN
    const c = done[di]!
    return { x: c.x, y: c.y, z: c.z, s: 0.001 }
  })
  return { agents, files, done, span }
}

/** The lens's layout, by name: the scene's one entry point. Studio is the caller's (the robots' own places). */
export function layoutFor(lens: 'web' | 'city' | 'river' | 'hall', facts: LensFacts, repo: readonly RepoFile[], web?: ReadonlyMap<string, { x: number; y: number; z: number }>): Layout {
  switch (lens) {
    case 'web': return webLayout(facts, web)
    case 'city': return cityLayout(facts, repo).layout
    case 'river': return riverLayout(facts)
    default: return hallLayout(facts)
  }
}

/** An event's type, re-exported so the scene does not import the event module for a type alone. */
export type { AgentEvent }

/**
 * M714. Where the activity is: the centre and half-extent of every place drawn (s > 0). The City
 * frames this rather than the whole repository — a real repo's dormant blocks run past what the
 * room's camera may pull back to see, and the question the City answers is where the work IS.
 */
export function activeFrame(places: readonly Place[]): { x: number; z: number; span: number } | null {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const p of places) {
    if (p.s <= 0) continue
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z)
  }
  if (minX === Infinity) return null
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, span: Math.max(maxX - minX, maxZ - minZ) / 2 + 3 }
}
