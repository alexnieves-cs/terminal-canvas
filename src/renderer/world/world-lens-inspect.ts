import { useSyncExternalStore } from 'react'
import type { Lens } from './world-lens'
import type { LensFacts, LensFile } from './world-lens-layout'
import type { WorldAgentFacts } from './world-context-store'

/**
 * M714. Inspect, find and read the lenses (docs/build-log/m714-world-inspect.md).
 *
 * The lenses after M706 were good to look at and hard to USE: nothing in them
 * answered "what is that?" except the twelve labels a scenery chose to show.
 * This is the pure half of the answer — no three.js, no DOM:
 *
 *  - a PICK (one token: an agent, a file or a finished thing) and a FIND (text
 *    typed in the lens bar), each a module store so the scene, the bar and the
 *    inspector card cannot disagree;
 *  - `litKeys`: what stays lit while something is picked or found — a picked
 *    agent lights the files it touched and what it finished, a picked file the
 *    agents that touched it — and everything else dims, so a question asked of
 *    one token is answered by the whole picture;
 *  - `pickNearest`: the click test, in SCREEN space, because the tokens are
 *    placed by a vertex shader (their instance matrices are identity) and a
 *    three.js raycast against them would hit nothing;
 *  - `inspectRows`: what the inspector card says, in the room's own words
 *    (`statusWord`, never a spelled state — `state.2`);
 *  - `heatOf`: how recently a file was written, which lights a building's
 *    windows, so the City reads "where is the work NOW" and not only "where
 *    was it this hour";
 *  - `lensLegend`: what each lens's marks mean, the key under the lens bar.
 *
 * None of it is persisted: a reopened room is a fresh look (`world-select.ts`).
 */

export type PickKind = 'agent' | 'file' | 'done'
export interface LensPick { kind: PickKind; key: string }

/** A token's identity across the three sets: `agent:<id>`, `file:<path>`, `done:<task id>`. */
export const keyOf = (kind: PickKind, key: string): string => `${kind}:${key}`

let pick: LensPick | null = null
let find = ''
let version = 0
const listeners = new Set<() => void>()
const notify = (): void => { version++; for (const l of listeners) l() }

export function getPick(): LensPick | null { return pick }
export function setPick(next: LensPick | null): void {
  if (next === pick || (next !== null && pick !== null && next.kind === pick.kind && next.key === pick.key)) return
  pick = next
  notify()
}
export function getFind(): string { return find }
export function setFind(next: string): void {
  if (next === find) return
  find = next
  notify()
}
/** A counter that moves on every pick or find change: the scene re-lights its tokens when it moves. */
export function inspectVersion(): number { return version }
export function resetInspect(): void {
  if (pick === null && find === '') return
  pick = null
  find = ''
  notify()
}
function subscribe(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l) } }
export function usePick(): LensPick | null { return useSyncExternalStore(subscribe, getPick, getPick) }
export function useFind(): string { return useSyncExternalStore(subscribe, getFind, getFind) }

/** What a find matches: an agent by name, a file by path, a finished thing by title. Case and spacing ignored. */
export function findMatches(facts: LensFacts, query: string): Set<string> {
  const q = query.trim().toLowerCase()
  const out = new Set<string>()
  if (q === '') return out
  for (const a of facts.agents) if (a.name.toLowerCase().includes(q)) out.add(keyOf('agent', a.id))
  for (const f of facts.files) if (f.path.toLowerCase().includes(q)) out.add(keyOf('file', f.path))
  for (const d of facts.done) if (d.title.toLowerCase().includes(q)) out.add(keyOf('done', d.id))
  return out
}

/** The picked token and everything it is connected to in this hour's facts. */
export function related(facts: LensFacts, p: LensPick): Set<string> {
  const out = new Set<string>([keyOf(p.kind, p.key)])
  if (p.kind === 'agent') {
    for (const f of facts.files) if (f.touches.some((t) => t.agentId === p.key)) out.add(keyOf('file', f.path))
    for (const d of facts.done) if (d.members.includes(p.key)) out.add(keyOf('done', d.id))
    for (const h of facts.handoffs) {
      if (h.from === p.key) out.add(keyOf('agent', h.to))
      if (h.to === p.key) out.add(keyOf('agent', h.from))
    }
  } else if (p.kind === 'file') {
    const f = facts.files.find((x) => x.path === p.key)
    for (const t of f?.touches ?? []) out.add(keyOf('agent', t.agentId))
  } else {
    const d = facts.done.find((x) => x.id === p.key)
    const members = new Set(d?.members ?? [])
    for (const m of members) out.add(keyOf('agent', m))
    for (const f of facts.files) if (f.touches.some((t) => t.write && members.has(t.agentId))) out.add(keyOf('file', f.path))
  }
  return out
}

/**
 * What stays lit: null is everything (nothing asked). A pick wins over a find, because a pick is
 * the narrower question; a find that matches nothing lights nothing, which is the honest answer.
 */
export function litKeys(facts: LensFacts, p: LensPick | null, query: string): Set<string> | null {
  if (p !== null) return related(facts, p)
  if (query.trim() === '') return null
  return findMatches(facts, query)
}

/** A token's lit level for the shader: 0 dimmed, 1 lit, 2 the pick itself. */
export function litLevel(lit: Set<string> | null, p: LensPick | null, kind: PickKind, key: string): number {
  if (p !== null && p.kind === kind && p.key === key) return 2
  if (lit === null) return 1
  return lit.has(keyOf(kind, key)) ? 1 : 0
}

/** A file's heat: 1 written just now, halving every HEAT_HALF_MS since its last write; a file only read is cold. */
export const HEAT_HALF_MS = 10 * 60_000
export function heatOf(file: Pick<LensFile, 'touches'>, now: number): number {
  let last = -Infinity
  for (const t of file.touches) if (t.write && t.at > last) last = t.at
  if (last === -Infinity) return 0
  return Math.pow(0.5, Math.max(0, now - last) / HEAT_HALF_MS)
}

/** An agent's heat: how recently it did anything at all, on the same half-life. */
export function agentHeat(facts: Pick<LensFacts, 'events'>, agentId: string, now: number): number {
  let last = -Infinity
  for (const e of facts.events) if (e.agentId === agentId && e.at > last) last = e.at
  return last === -Infinity ? 0 : Math.pow(0.5, Math.max(0, now - last) / HEAT_HALF_MS)
}

export interface ScreenToken { kind: PickKind; key: string; x: number; y: number; r: number }

/** The token under a click: the nearest whose screen disc (plus a little slack) holds the point. */
export const PICK_SLACK_PX = 6
export function pickNearest(tokens: readonly ScreenToken[], x: number, y: number): LensPick | null {
  let best: ScreenToken | null = null
  let bestD = Infinity
  for (const t of tokens) {
    const d = Math.hypot(t.x - x, t.y - y)
    if (d <= Math.max(t.r, 8) + PICK_SLACK_PX && d - t.r < bestD) { best = t; bestD = d - t.r }
  }
  return best === null ? null : { kind: best.kind, key: best.key }
}

const ago = (ms: number): string => {
  const m = Math.round(ms / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`
}
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

export interface InspectRow { label: string; value: string; link?: LensPick }
export interface Inspection { kind: PickKind; title: string; subtitle: string; rows: InspectRow[] }

export interface InspectInput {
  facts: LensFacts
  /** The badge word for an agent (`statusWord`/`cardBadge`), supplied by the caller so no state is spelled here. */
  word: (agentId: string) => string
  /** The room's per-agent facts (model, spend, context), by id. */
  more: Readonly<Record<string, WorldAgentFacts>>
  /** Task titles by id. */
  tasks: ReadonlyMap<string, string>
}

/** What the inspector card says about the pick, or null when the pick is no longer in the facts. */
export function inspect(input: InspectInput, p: LensPick): Inspection | null {
  const { facts } = input
  const name = (id: string): string => facts.agents.find((a) => a.id === id)?.name ?? id
  if (p.kind === 'agent') {
    const a = facts.agents.find((x) => x.id === p.key)
    if (!a) return null
    const m = input.more[a.id] ?? {}
    const touched = facts.files.filter((f) => f.touches.some((t) => t.agentId === a.id))
    const wrote = touched.filter((f) => f.touches.some((t) => t.agentId === a.id && t.write))
    const shared = touched.filter((f) => new Set(f.touches.map((t) => t.agentId)).size > 1)
    const last = facts.events.filter((e) => e.agentId === a.id).pop()
    const rows: InspectRow[] = []
    if (a.taskId !== null) rows.push({ label: 'Task', value: input.tasks.get(a.taskId) ?? a.taskId })
    if (last) rows.push({ label: 'Last', value: `${last.activity}, ${ago(facts.now - last.at)}` })
    rows.push({ label: 'Files', value: touched.length === 0 ? 'none this hour' : `${plural(wrote.length, 'written')}, ${touched.length - wrote.length} only read` })
    if (shared.length > 0) rows.push({ label: 'Shared', value: plural(shared.length, 'file') + ' with other agents' })
    if (m.model) rows.push({ label: 'Model', value: m.model })
    if (m.contextPct !== undefined) rows.push({ label: 'Context', value: `${m.contextPct}% used` })
    if (m.spentUsd !== undefined) rows.push({ label: 'Spent', value: `$${m.spentUsd.toFixed(2)}${m.capUsd !== undefined ? ` of $${m.capUsd.toFixed(2)}` : ''}` })
    if (m.branch) rows.push({ label: 'Branch', value: m.branch })
    // The files it worked on hardest, each a link that moves the pick there.
    const top = [...wrote].sort((x, y) => y.touches.length - x.touches.length).slice(0, 4)
    for (const f of top) rows.push({ label: 'File', value: f.path, link: { kind: 'file', key: f.path } })
    return { kind: 'agent', title: a.name, subtitle: input.word(a.id), rows }
  }
  if (p.kind === 'file') {
    const f = facts.files.find((x) => x.path === p.key)
    if (!f) return null
    const rows: InspectRow[] = []
    if (f.lines !== null) rows.push({ label: 'Changed', value: plural(f.lines, 'line') + ' since the last commit' })
    const writes = f.touches.filter((t) => t.write).length
    rows.push({ label: 'Touches', value: `${plural(writes, 'write')}, ${plural(f.touches.length - writes, 'read')}` })
    const lastWrite = [...f.touches].reverse().find((t) => t.write)
    if (lastWrite) rows.push({ label: 'Last write', value: `${name(lastWrite.agentId)}, ${ago(facts.now - lastWrite.at)}` })
    if (f.conflict) rows.push({ label: 'Conflict', value: 'more than one agent wrote it' })
    const by = new Map<string, { w: number; r: number }>()
    for (const t of f.touches) {
      const c = by.get(t.agentId) ?? { w: 0, r: 0 }
      if (t.write) c.w++
      else c.r++
      by.set(t.agentId, c)
    }
    for (const [id, c] of by) rows.push({ label: 'Agent', value: `${name(id)}: ${c.w > 0 ? plural(c.w, 'write') : plural(c.r, 'read')}`, link: { kind: 'agent', key: id } })
    return { kind: 'file', title: f.name, subtitle: f.path, rows }
  }
  const d = facts.done.find((x) => x.id === p.key)
  if (!d) return null
  const rows: InspectRow[] = [
    { label: 'Finished', value: d.at > 0 ? ago(facts.now - d.at) : 'earlier' },
    { label: 'Work', value: `${plural(d.files, 'file')}, ${plural(d.edits, 'edit')}` }
  ]
  for (const m of d.members) rows.push({ label: 'Agent', value: name(m), link: { kind: 'agent', key: m } })
  return { kind: 'done', title: d.title, subtitle: 'finished', rows }
}

export interface LegendRow { mark: string; meaning: string }

/** What each lens's marks mean. The Studio's room explains itself; the four lenses each get a key. */
export function lensLegend(lens: Lens): readonly LegendRow[] {
  switch (lens) {
    case 'web':
      return [
        { mark: 'sphere', meaning: 'an agent, in its own colour' },
        { mark: 'cube', meaning: 'a file it read or wrote this hour' },
        { mark: 'dashes', meaning: 'the way the work went: agent to file is a write' },
        { mark: 'shell', meaning: 'agents on the same task' },
        { mark: 'red ring', meaning: 'a file more than one agent wrote' }
      ]
    case 'city':
      return [
        { mark: 'district', meaning: 'a top-level folder' },
        { mark: 'height', meaning: 'lines changed since the last commit' },
        { mark: 'lit windows', meaning: 'written recently; dark is older' },
        { mark: 'low blocks', meaning: 'files nobody touched this hour' },
        { mark: 'thread', meaning: 'an agent’s route through the code' },
        { mark: 'red cone', meaning: 'a file more than one agent wrote' }
      ]
    case 'river':
      return [
        { mark: 'lane', meaning: 'one agent, now at the front' },
        { mark: 'dot', meaning: 'one action; its colour is the kind' },
        { mark: 'gate', meaning: 'a wait for a person, as long as it lasted' }
      ]
    case 'hall':
      return [
        { mark: 'crystal', meaning: 'a finished task' },
        { mark: 'height', meaning: 'edits made for it' },
        { mark: 'width', meaning: 'files it changed' }
      ]
    default:
      return []
  }
}

/** A district's label in the City: its name, how many of its files were touched, and the lines changed in them. */
export function districtLabel(name: string, files: readonly Pick<LensFile, 'district' | 'lines'>[]): string {
  const mine = files.filter((f) => (f.district || '(root)') === (name || '(root)'))
  const lines = mine.reduce((n, f) => n + (f.lines ?? 0), 0)
  const label = name || '(root)'
  if (mine.length === 0) return label
  return lines > 0 ? `${label} · ${plural(mine.length, 'file')} · ${lines} lines` : `${label} · ${plural(mine.length, 'file')}`
}
