import { browserHost } from '../browser-panel'
import { shapeSummary } from '../flowchart'
import type { LayoutSnapshot, PersistedPanel, Workspace } from '../layout-schema'
import { noteSummary } from '../notes'
import { oneLine } from './words'

/**
 * M1300. EVERYTHING A PERSON MADE that a saved layout holds, named one by one,
 * so that a move can be counted and nothing goes missing without a word.
 *
 * The three tables below are typed by the keys of the layout, of a workspace and
 * of a panel. A field added to any of those does not compile until somebody says
 * here what it holds: that is the point of them, and a cast or an optional entry
 * would undo it. A list deeper inside one of a panel's fields is not covered.
 *
 * Pure, like everything in this folder. `verify-one-moving.cjs`.
 */

export type Sort =
  | 'panel' | 'task' | 'teammate' | 'receipt' | 'link' | 'connector' | 'wire' | 'group' | 'run' | 'pin' | 'bookmark'
  | 'command' | 'workflow' | 'prompt' | 'routine' | 'shelf' | 'folder'

export interface Thing {
  /** `<sort>:<id>`, and different for every thing in one inventory even when a file holds one id twice. */
  ref: string
  sort: Sort
  /** Its own id: a panel's, a task's, a teammate's. */
  id: string
  /** What the person calls it, or the plainest true words for it. */
  name: string
  /** A panel's kind. */
  kind?: PanelKind
  /** The panel it hangs from, or the first one it holds. */
  on?: string
  /** The app holds it, for every workspace. */
  wide?: true
}

export const refTo = (sort: Sort, id: string): string => `${sort}:${id}`

export type PanelKind = NonNullable<PersistedPanel['kind']>
export const kindOf = (p: PersistedPanel): PanelKind => p.kind ?? 'terminal'

const baseOf = (path: string): string => path.replace(/\/+$/, '').split('/').pop() || path
const or = (...names: (string | undefined)[]): string => names.map((n) => oneLine((n ?? '').split('\n').find((l) => l.trim() !== '') ?? '', 60)).find((n) => n !== '') ?? 'no name'
const at = (cwd: string): string => (cwd.trim() === '~' ? 'home' : baseOf(cwd))

/** Plain words for a panel, like the ones the current app lists it by. Not the same ones: `panelName` lives in the window, takes a live panel, and numbers the terminals it has open. */
export function panelNameOf(p: PersistedPanel, taskTitle?: (itemId: string) => string | undefined, mateName?: (teammateId: string) => string | undefined): string {
  if (p.title !== undefined && p.title.trim() !== '') return or(p.title)
  switch (p.kind) {
    case undefined:
    case 'terminal': {
      const command = p.command === undefined ? '' : baseOf(p.command)
      return or([command, at(p.cwd)].filter((x) => x !== '').join(' in '), 'terminal')
    }
    case 'chat': {
      const mate = p.chat.teammateId === undefined ? undefined : mateName?.(p.chat.teammateId)
      const place = p.chat.sandbox === true ? '' : at(p.chat.cwd)
      return or([mate ?? 'chat', place].filter((x) => x !== '').join(' in '))
    }
    case 'review': return or(`review: ${p.subject.label}`)
    case 'file': return or(baseOf(p.source.path))
    case 'github': return 'GitHub work'
    case 'toolbox': return or(`toolbox: ${p.source.label}`)
    case 'memory': return or(`memory: ${baseOf(p.source.root)}`)
    case 'watcher': return or(`watcher: ${[baseOf(p.watch.command), ...p.watch.args].join(' ')}`)
    case 'browser': return or(`page: ${browserHost(p.url)}`)
    case 'work': return or(`card: ${taskTitle?.(p.work.itemId) ?? 'a task no longer on the board'}`)
    case 'skill': return or(`skill: ${p.skill.name}`)
    case 'workflow': return 'workflow'
    case 'image': return or(`picture: ${baseOf(p.image.path)}`)
    case 'note': return or(p.note.text, noteSummary('', p.note.form))
    case 'shape': return or(p.shape.text, shapeSummary('', p.shape.form))
    case 'kit': return or(`kit: ${p.kitName}`)
    case 'agents': return 'Agents'
  }
}

type Made = Omit<Thing, 'ref' | 'wide'>
const NOTHING = (): Made[] => []

type KeysOf<T> = T extends unknown ? keyof T : never
type Named = (panelId: string) => string
const between = (named: Named, from: string, to: string): string => `“${named(from)}” to “${named(to)}”`

/** What hangs from a panel. The rest of its fields are the panel. */
const PANEL: { [K in KeysOf<PersistedPanel>]: (p: PersistedPanel, named: Named) => Made[] } = {
  id: NOTHING, x: NOTHING, y: NOTHING, w: NOTHING, h: NOTHING, z: NOTHING, title: NOTHING, kind: NOTHING,
  locked: NOTHING, pinned: NOTHING, maximised: NOTHING, templateBinding: NOTHING, skillTrail: NOTHING, fontSize: NOTHING, device: NOTHING,
  // What each kind of panel is of.
  cwd: NOTHING, command: NOTHING, args: NOTHING, env: NOTHING, agent: NOTHING, agentOptions: NOTHING, worktree: NOTHING, chat: NOTHING, subject: NOTHING, source: NOTHING, watch: NOTHING,
  url: NOTHING, preview: NOTHING, work: NOTHING, skill: NOTHING, workflow: NOTHING, note: NOTHING, shape: NOTHING, image: NOTHING, kitName: NOTHING,
  links: (p, named) => (p.links ?? []).map((l) => ({ sort: 'link', id: `${p.id}>${l.to}`, on: p.id, name: between(named, p.id, l.to) })),
  connectors: (p, named) => (p.connectors ?? []).map((c) => ({ sort: 'connector', id: c.id, on: p.id, name: between(named, p.id, c.to) })),
  wires: (p, named) => (p.wires ?? []).map((w) => ({ sort: 'wire', id: w.id, on: p.id, name: between(named, w.from.panel, p.id) }))
}

const WORKSPACE: { [K in keyof Required<Workspace>]: (ws: Workspace, layout: LayoutSnapshot) => Made[] } = {
  id: NOTHING, name: NOTHING, camera: NOTHING, selectedId: NOTHING, focusedId: NOTHING,
  // The rooms themselves, how the current app arranged one page, the starter's own marks, and a shared canvas's plumbing.
  rooms: NOTHING, orchestrate: NOTHING, starter: NOTHING, share: NOTHING, crdt: NOTHING,
  panels: (ws, layout) => {
    const named = namesIn(ws, layout)
    return [
      ...ws.panels.map((p): Made => ({ sort: 'panel', id: p.id, kind: kindOf(p), name: named(p.id) })),
      ...Object.values(PANEL).flatMap((list) => ws.panels.flatMap((p) => list(p, named)))
    ]
  },
  workItems: (ws) => (ws.workItems ?? []).map((i) => ({ sort: 'task', id: i.id, name: or(i.title) })),
  retainedOutcomes: (ws) => (ws.retainedOutcomes ?? []).map((o) => ({ sort: 'receipt', id: o.id, name: or(o.title) })),
  groups: (ws) => ws.groups.map((g) => ({ sort: 'group', id: g.id, name: or(g.label), ...(g.panelIds[0] === undefined ? {} : { on: g.panelIds[0] }) })),
  runs: (ws) => ws.runs.map((r) => ({ sort: 'run', id: r.id, name: or(r.name) })),
  annotations: (ws) => (ws.annotations ?? []).map((a) => ({ sort: 'pin', id: a.id, name: or(a.text, a.ink === undefined ? 'a pin with no words' : 'a drawing'), ...(a.anchor.kind === 'panel' ? { on: a.anchor.panelId } : {}) })),
  bookmarks: (ws) => ws.bookmarks.map((b) => ({ sort: 'bookmark', id: b.id, name: or(b.name) }))
}

const WIDE: { [K in keyof Required<LayoutSnapshot>]: (layout: LayoutSnapshot) => Made[] } = {
  version: NOTHING, activeWorkspaceId: NOTHING, workspaces: NOTHING,
  // What the person set, and what the app remembers for a panel it already counts.
  settings: NOTHING, preferences: NOTHING, defaultPresetId: NOTHING, baselines: NOTHING, sessions: NOTHING, recentDirectories: NOTHING, recentDirectoryUsed: NOTHING,
  presets: (l) => l.presets.map((p) => ({ sort: 'command', id: p.id, name: or(p.name) })),
  templates: (l) => l.templates.map((t) => ({ sort: 'workflow', id: t.id, name: or(t.name) })),
  prompts: (l) => l.prompts.map((p) => ({ sort: 'prompt', id: p.id, name: or(p.name) })),
  teammates: (l) => l.teammates.map((t) => ({ sort: 'teammate', id: t.id, name: or(t.name) })),
  routines: (l) => l.routines.map((r) => ({ sort: 'routine', id: r.id, name: or(r.name) })),
  shelf: (l) => l.shelf.columns.map((c) => ({ sort: 'shelf', id: c.id, name: or(c.title) })),
  worktrees: (l) => l.worktrees.map((w) => ({ sort: 'folder', id: w.id, name: or(w.branch) }))
}

/** What each panel of a workspace is called. */
export function namesIn(ws: Workspace, layout: LayoutSnapshot): (panelId: string) => string {
  const titles = new Map((ws.workItems ?? []).map((i) => [i.id, i.title]))
  const mates = new Map(layout.teammates.map((t) => [t.id, t.name]))
  const names = new Map(ws.panels.map((p) => [p.id, panelNameOf(p, (id) => titles.get(id), (id) => mates.get(id))]))
  return (id) => names.get(id) ?? 'a panel that is gone'
}

/** Everything in this workspace, and everything the app holds for all of them. */
export function thingsIn(layout: LayoutSnapshot, ws: Workspace): Thing[] {
  const seen = new Set<string>()
  const refOf = (m: Made): string => {
    let ref = refTo(m.sort, m.id)
    for (let n = 2; seen.has(ref); n += 1) ref = `${refTo(m.sort, m.id)}#${n}`
    seen.add(ref)
    return ref
  }
  return [
    ...Object.values(WORKSPACE).flatMap((list) => list(ws, layout)).map((m): Thing => ({ ...m, ref: refOf(m) })),
    ...Object.values(WIDE).flatMap((list) => list(layout)).map((m): Thing => ({ ...m, ref: refOf(m), wide: true }))
  ]
}
