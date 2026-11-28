import type { PortType } from './port-types'
import { downstream, type PortRef, type Wire, type WireNode } from './wires'

/**
 * M703. Wires as the app keeps them: plain data on the INPUT side panel.
 *
 * wires.ts speaks a flat graph (a list of `Wire`); the canvas keeps each
 * wire on the panel it feeds, because undo is History<Panel[]>: a wire that
 * rides Panel gets undo, close-pruning, copy and save for free, the reason
 * links and connectors ride it too. An input takes one wire, so the record
 * is keyed by its own input `port` and names where it comes `from`.
 *
 * Absent means none, which is every layout.json ever written. Read through
 * `wiresOf`, never `p.wires` directly, so the absence is normalised once.
 */
export interface PanelWire {
  /** Minted by the canvas (`w<n>`). No dots: `tc wire rm <id>` must parse it. */
  id: string
  /** The input port on the panel that holds this record. */
  port: string
  from: PortRef
  /** Who made it, when it was not the person ("Claude"). Absent means the person drew it. */
  by?: string
  /** A wire into a node that leaves the canvas waits for a yes. No app node does yet; kept so a file can say it. */
  pending?: true
}

/** The same grammar tc-studio's PORT_REF reads, so every saved wire can be named on a `tc wire` line. */
export const WIRE_ID = /^[A-Za-z0-9_-]{1,64}$/
export const WIRE_PANEL = /^[A-Za-z0-9_-]{1,64}$/
export const WIRE_PORT = /^[a-z][a-zA-Z0-9]{0,23}$/
/** One per input port, and no panel has more ports than this. */
export const WIRES_MAX = 32
export const WIRE_BY_MAX = 40

export function wiresOf(p: { wires?: readonly PanelWire[] }): readonly PanelWire[] {
  return p.wires ?? []
}

/**
 * Parse one panel's `wires`, entry by entry, with parseConnectors' strictness:
 * a malformed list costs the field, a malformed entry costs the entry, and
 * every drop is a warning naming the panel. Absent stays absent; an
 * all-dropped list is absent too.
 */
export function parseWires(raw: unknown, warnings: string[], ownerId: string): PanelWire[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) {
    warnings.push(`panel ${ownerId}: wires is not a list — dropped`)
    return undefined
  }
  const out: PanelWire[] = []
  const ids = new Set<string>()
  const ports = new Set<string>()
  for (const item of raw) {
    if (out.length >= WIRES_MAX) {
      warnings.push(`panel ${ownerId}: more than ${WIRES_MAX} wires — the rest dropped`)
      break
    }
    if (typeof item !== 'object' || item === null || Array.isArray(item)) { warnings.push(`panel ${ownerId}: a wire that is not a record — dropped`); continue }
    const w = item as Record<string, unknown>
    const from = w.from as Record<string, unknown> | null | undefined
    if (typeof w.id !== 'string' || !WIRE_ID.test(w.id)) { warnings.push(`panel ${ownerId}: a wire with no usable id — dropped`); continue }
    if (typeof w.port !== 'string' || !WIRE_PORT.test(w.port)) { warnings.push(`panel ${ownerId}: wire ${w.id} names no input port — dropped`); continue }
    if (typeof from !== 'object' || from === null || Array.isArray(from) || typeof from.panel !== 'string' || !WIRE_PANEL.test(from.panel) || typeof from.port !== 'string' || !WIRE_PORT.test(from.port)) {
      warnings.push(`panel ${ownerId}: wire ${w.id} names no source — dropped`); continue
    }
    if (from.panel === ownerId) { warnings.push(`panel ${ownerId}: wire ${w.id} feeds its own panel — dropped`); continue }
    if (ids.has(w.id)) { warnings.push(`panel ${ownerId}: a second wire ${w.id} — dropped`); continue }
    if (ports.has(w.port)) { warnings.push(`panel ${ownerId}: a second wire into ${w.port} — dropped`); continue }
    ids.add(w.id)
    ports.add(w.port)
    const wire: PanelWire = { id: w.id, port: w.port, from: { panel: from.panel, port: from.port } }
    if (w.by !== undefined) {
      if (typeof w.by === 'string' && w.by.trim() !== '') wire.by = w.by.trim().slice(0, WIRE_BY_MAX)
      else warnings.push(`panel ${ownerId}: wire ${w.id} has a malformed by — dropped the field`)
    }
    if (w.pending !== undefined) {
      if (w.pending === true) wire.pending = true
      else warnings.push(`panel ${ownerId}: wire ${w.id} has a malformed pending — dropped the field`)
    }
    out.push(wire)
  }
  return out
}

interface Holder { rect: { id: string }; wires?: readonly PanelWire[] }

/** Every wire on the canvas in wires.ts's flat shape, `to` filled in from the holder. */
export function graphOf(panels: readonly Holder[]): Wire[] {
  const out: Wire[] = []
  for (const p of panels) {
    for (const w of wiresOf(p)) {
      out.push({ id: w.id, from: { ...w.from }, to: { panel: p.rect.id, port: w.port }, ...(w.pending ? { pending: true as const } : {}), ...(w.by ? { by: w.by } : {}) })
    }
  }
  return out
}

/** A panel with `list` as its wires; the key goes when the list is empty, so it saves like a panel that never had one. */
export function withWires<P extends Holder>(p: P, list: readonly PanelWire[]): P {
  if (list.length === 0) {
    if (p.wires === undefined) return p
    const { wires: _gone, ...rest } = p
    return rest as P
  }
  return { ...p, wires: [...list] }
}

/** Write a flat graph back onto the panels it names. A panel whose wires did not change keeps its identity. */
export function applyGraph<P extends Holder>(panels: readonly P[], graph: readonly Wire[]): P[] {
  const by = new Map<string, PanelWire[]>()
  for (const w of graph) {
    const list = by.get(w.to.panel) ?? []
    list.push({ id: w.id, port: w.to.port, from: { ...w.from }, ...(w.by ? { by: w.by } : {}), ...(w.pending ? { pending: true as const } : {}) })
    by.set(w.to.panel, list)
  }
  return panels.map((p) => {
    const next = by.get(p.rect.id) ?? []
    const was = wiresOf(p)
    const same = was.length === next.length && was.every((w, i) => {
      const n = next[i]
      return n.id === w.id && n.port === w.port && n.from.panel === w.from.panel && n.from.port === w.from.port && n.by === w.by && n.pending === w.pending
    })
    return same ? p : withWires(p, next)
  })
}

/** Drop the wires on `p` that come from panel `id` — the close-prune's half for the wires a closed panel FED. */
export function pruneWiresFrom<P extends Holder>(p: P, id: string): P {
  const list = wiresOf(p)
  if (!list.some((w) => w.from.panel === id)) return p
  return withWires(p, list.filter((w) => w.from.panel !== id))
}

/**
 * What a panel offers to wires. `null` means not known yet (a kit whose
 * manifest has not loaded, or a kit that is not installed): its wires are
 * kept as they are, never judged against an empty port list.
 */
export type PortsOf = (panelId: string) => { inputs: Record<string, PortType>; outputs: Record<string, PortType> } | null

/**
 * The load-drop: every wire whose source panel is gone, whose source port
 * is not an output there, or whose own port is not an input on its holder.
 * Pure; returns the same array when nothing goes, so a caller can tell.
 */
export function pruneDeadWires<P extends Holder>(panels: readonly P[], portsOf: PortsOf): { panels: P[]; dropped: { panel: string; wire: string; why: string }[] } {
  const ids = new Set(panels.map((p) => p.rect.id))
  const dropped: { panel: string; wire: string; why: string }[] = []
  let changed = false
  const next = panels.map((p) => {
    const list = wiresOf(p)
    if (list.length === 0) return p
    const own = portsOf(p.rect.id)
    const keep = list.filter((w) => {
      let why: string | null = null
      if (!ids.has(w.from.panel)) why = `no panel ${w.from.panel}`
      else if (own !== null && own.inputs[w.port] === undefined) why = `no input ${w.port}`
      else {
        const src = portsOf(w.from.panel)
        if (src !== null && src.outputs[w.from.port] === undefined) why = `no output ${w.from.panel}.${w.from.port}`
      }
      if (why !== null) dropped.push({ panel: p.rect.id, wire: w.id, why })
      return why === null
    })
    if (keep.length === list.length) return p
    changed = true
    return withWires(p, keep)
  })
  // A hand-edited file can close a loop that addWire would have refused.
  // Keep wires in file order and drop the one that closes each cycle.
  const kept: Wire[] = []
  const loops = new Set<string>()
  for (const w of graphOf(next)) {
    if (w.from.panel === w.to.panel || downstream(kept, w.to.panel).has(w.from.panel)) {
      loops.add(w.id)
      dropped.push({ panel: w.to.panel, wire: w.id, why: 'it closes a loop' })
    } else kept.push(w)
  }
  if (loops.size === 0) return { panels: changed ? next : (panels as P[]), dropped }
  return { panels: next.map((p) => (wiresOf(p).some((w) => loops.has(w.id)) ? withWires(p, wiresOf(p).filter((w) => !loops.has(w.id))) : p)), dropped }
}

/** wires.ts's node list from the same port reader, for addWire and runningSet. Unknown ports read as none. */
export function wireNodes(panels: readonly { rect: { id: string } }[], portsOf: PortsOf, titleOf: (id: string) => string, dormant: (id: string) => boolean): WireNode[] {
  return panels.map((p) => {
    const ports = portsOf(p.rect.id)
    return {
      id: p.rect.id,
      title: titleOf(p.rect.id),
      inputs: ports?.inputs ?? {},
      outputs: ports?.outputs ?? {},
      dormant: dormant(p.rect.id)
    }
  })
}
