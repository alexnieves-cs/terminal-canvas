import { canFeed, whyNot, type PortType } from './port-types'

/**
 * Stage 1 prototype (M703). Wires: panels pass typed data to each other.
 *
 * A wire joins one panel's output port to another's input port. The graph
 * is plain data (a list of wires) next to the panels it joins, and every
 * change is an op with an exact inverse, so undo is the canvas's own undo
 * and never a second history.
 *
 * The rules, each a refusal with a reason the person reads:
 * - the two ports exist, one is an output and the other an input;
 * - the types agree (`canFeed`);
 * - an input takes one wire (the caller may replace, never stack);
 * - no loops: a wire that would close a cycle is refused and names it;
 * - a wire into a node that leaves the canvas (a file write, a share, a
 *   post) starts PENDING and carries nothing until the person approves it.
 *
 * Panels compute in topological order, and a panel that nothing live needs
 * pauses: a dormant panel with no live consumer downstream does no work.
 */

export interface PortRef { panel: string; port: string }
export interface Wire {
  id: string
  from: PortRef
  to: PortRef
  /** Present on a wire into an outward node until the person says yes. */
  pending?: true
  /** Who made it, for the wire's tag ("Claude wired count to uCount"). */
  by?: string
}

export interface WireNode {
  id: string
  title: string
  inputs: Record<string, PortType>
  outputs: Record<string, PortType>
  /** This node sends what it receives off the canvas: a file outside the kit, a share, a post. */
  outward?: { what: string }
  /** Off-screen past the dormant tier, or paused by the person. */
  dormant?: boolean
}

export type Graph = readonly Wire[]

export type WireResult = { ok: true; wires: Wire[]; wire: Wire; replaced?: Wire } | { ok: false; reason: string }

const same = (a: PortRef, b: PortRef): boolean => a.panel === b.panel && a.port === b.port
export const portKey = (p: PortRef): string => `${p.panel}.${p.port}`

/** Panels reachable from `start` by following wires forward. */
export function downstream(wires: Graph, start: string): Set<string> {
  const seen = new Set<string>()
  const stack = [start]
  while (stack.length) {
    const n = stack.pop() as string
    for (const w of wires) if (w.from.panel === n && !seen.has(w.to.panel)) { seen.add(w.to.panel); stack.push(w.to.panel) }
  }
  return seen
}

/** A path of panel ids from `a` to `b` along wires, or null. */
function pathBetween(wires: Graph, a: string, b: string): string[] | null {
  const prev = new Map<string, string>()
  const queue = [a]
  const seen = new Set([a])
  while (queue.length) {
    const n = queue.shift() as string
    if (n === b) {
      const path = [b]
      let c = b
      while (prev.has(c)) { c = prev.get(c) as string; path.unshift(c) }
      return path
    }
    for (const w of wires) if (w.from.panel === n && !seen.has(w.to.panel)) { seen.add(w.to.panel); prev.set(w.to.panel, n); queue.push(w.to.panel) }
  }
  return null
}

/**
 * Add a wire, or say why not. `replace` lets the caller swap the wire an
 * input already has (the UI asks first); without it a busy input refuses.
 */
export function addWire(wires: Graph, nodes: readonly WireNode[], from: PortRef, to: PortRef, opts: { id: string; by?: string; replace?: boolean }): WireResult {
  const a = nodes.find((n) => n.id === from.panel)
  const b = nodes.find((n) => n.id === to.panel)
  if (!a || !b) return { ok: false, reason: 'That panel is gone' }
  const tf = a.outputs[from.port]
  const tt = b.inputs[to.port]
  if (tf === undefined) return { ok: false, reason: a.inputs[from.port] !== undefined ? `${from.port} on ${a.title} is an input; start a wire from an output` : `${a.title} has no output called ${from.port}` }
  if (tt === undefined) return { ok: false, reason: b.outputs[to.port] !== undefined ? `${to.port} on ${b.title} is an output; end a wire on an input` : `${b.title} has no input called ${to.port}` }
  if (a.id === b.id) return { ok: false, reason: 'A panel can\'t feed itself' }
  if (!canFeed(tf, tt)) return { ok: false, reason: `${whyNot(tf, tt)}: ${from.port} sends ${tf}, ${to.port} takes ${tt}` }
  if (wires.some((w) => same(w.from, from) && same(w.to, to))) return { ok: false, reason: 'Those two ports are already wired' }
  const loop = pathBetween(wires, b.id, a.id)
  if (loop) {
    const names = [...loop, b.id].map((id) => nodes.find((n) => n.id === id)?.title ?? id)
    return { ok: false, reason: `That would make a loop: ${names.join(' to ')}` }
  }
  const busy = wires.find((w) => same(w.to, to))
  if (busy && !opts.replace) return { ok: false, reason: `${to.port} on ${b.title} already has a wire; replace it instead` }
  const wire: Wire = { id: opts.id, from: { ...from }, to: { ...to }, ...(b.outward ? { pending: true as const } : {}), ...(opts.by ? { by: opts.by } : {}) }
  const rest = busy ? wires.filter((w) => w !== busy) : [...wires]
  return { ok: true, wires: [...rest, wire], wire, ...(busy ? { replaced: busy } : {}) }
}

export function removeWire(wires: Graph, id: string): Wire[] { return wires.filter((w) => w.id !== id) }

/** Approve a pending wire. Only an explicit approval clears `pending`; nothing else in this module does. */
export function approveWire(wires: Graph, id: string): Wire[] {
  return wires.map((w) => (w.id === id && w.pending ? (({ pending: _p, ...rest }) => rest)(w) : w))
}

/** A wire carries values only when it is not pending. */
export const flows = (w: Wire): boolean => !w.pending

/** The ops undo replays. Each has an exact inverse. */
export type WireOp = { op: 'add'; wire: Wire; replaced?: Wire } | { op: 'remove'; wire: Wire } | { op: 'approve'; wire: Wire }

export function applyOp(wires: Graph, op: WireOp): Wire[] {
  switch (op.op) {
    case 'add': return [...(op.replaced ? wires.filter((w) => w.id !== op.replaced?.id) : wires).filter((w) => w.id !== op.wire.id), op.wire]
    case 'remove': return wires.filter((w) => w.id !== op.wire.id)
    case 'approve': return approveWire(wires, op.wire.id)
  }
}

export function invertOp(wires: Graph, op: WireOp): Wire[] {
  switch (op.op) {
    case 'add': return [...wires.filter((w) => w.id !== op.wire.id), ...(op.replaced ? [op.replaced] : [])]
    case 'remove': return [...wires, op.wire]
    case 'approve': return wires.map((w) => (w.id === op.wire.id ? { ...w, pending: true as const } : w))
  }
}

/** Undo and redo over ops. Plain data: the canvas keeps one of these. */
export interface WireHistory { past: WireOp[]; future: WireOp[] }
export const EMPTY_HISTORY: WireHistory = { past: [], future: [] }
export function record(h: WireHistory, op: WireOp): WireHistory { return { past: [...h.past, op].slice(-200), future: [] } }
export function undo(wires: Graph, h: WireHistory): { wires: Wire[]; history: WireHistory } | null {
  const op = h.past[h.past.length - 1]
  if (!op) return null
  return { wires: invertOp(wires, op), history: { past: h.past.slice(0, -1), future: [op, ...h.future] } }
}
export function redo(wires: Graph, h: WireHistory): { wires: Wire[]; history: WireHistory } | null {
  const op = h.future[0]
  if (!op) return null
  return { wires: applyOp(wires, op), history: { past: [...h.past, op], future: h.future.slice(1) } }
}

/**
 * The order panels compute in: every panel after all the panels that feed
 * it. Ties break by id so the order is the same on every run. Pending wires
 * still order (they will carry once approved).
 */
export function computeOrder(wires: Graph, nodes: readonly WireNode[]): string[] {
  const ids = nodes.map((n) => n.id).sort()
  const indeg = new Map(ids.map((id) => [id, 0]))
  for (const w of wires) if (indeg.has(w.to.panel) && indeg.has(w.from.panel)) indeg.set(w.to.panel, (indeg.get(w.to.panel) as number) + 1)
  const ready = ids.filter((id) => indeg.get(id) === 0)
  const out: string[] = []
  while (ready.length) {
    ready.sort()
    const n = ready.shift() as string
    out.push(n)
    for (const w of wires) if (w.from.panel === n && indeg.has(w.to.panel)) {
      const d = (indeg.get(w.to.panel) as number) - 1
      indeg.set(w.to.panel, d)
      if (d === 0) ready.push(w.to.panel)
    }
  }
  return out
}

/**
 * Which panels do work this frame. A panel runs when it is not dormant, or
 * when a running panel downstream needs what it sends over a flowing wire.
 * So scrolling a chart off-screen pauses the vision kit feeding only it, and
 * the video feeding only that vision kit, while a live shader downstream of
 * the same video keeps the video running.
 */
export function runningSet(wires: Graph, nodes: readonly WireNode[]): Set<string> {
  const order = computeOrder(wires, nodes)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const runs = new Set<string>()
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i]
    const n = byId.get(id)
    if (!n) continue
    if (!n.dormant || wires.some((w) => flows(w) && w.from.panel === id && runs.has(w.to.panel))) runs.add(id)
  }
  return runs
}

/** The wires that may carry a value from `panel.port` right now: flowing, and into a running panel. */
export function liveTargets(wires: Graph, running: ReadonlySet<string>, from: PortRef): Wire[] {
  return wires.filter((w) => same(w.from, from) && flows(w) && running.has(w.to.panel))
}
