/**
 * M703. `tc wire` between main and the renderer. Main parses the line and
 * resolves the caller from its token (never from a claimed panel id); the
 * renderer owns the panels, so it judges and writes the wire, as one undo
 * step, and tags it with who made it from the caller panel's engine.
 */
import type { PortRef } from './studio/wires'

export type WireAsk =
  | { op: 'list'; panel?: string }
  /** `caller`: the panel main resolved from the request's token; absent means no panel asked. */
  | { op: 'add'; from: PortRef; to: PortRef; replace?: boolean; caller?: string }
  | { op: 'rm'; id: string; caller?: string }

export interface WireListRow {
  id: string
  /** `panel.port`, as `tc wire add` takes it. */
  from: string
  to: string
  /** The type the wire carries: its output's. */
  type: string
  /** Who made it, as its tag reads ("Claude", "A script"); absent: drawn by hand. */
  by?: string
}

export type WireAnswer =
  | { kind: 'ok'; id?: string; wires?: WireListRow[]; said?: string }
  | { kind: 'refused'; reason: string }

/** `panel.port` into a PortRef, or null. The panel part may hold dots; the port is after the last one. */
export function splitPortRef(s: string): PortRef | null {
  const at = s.lastIndexOf('.')
  if (at <= 0 || at === s.length - 1) return null
  return { panel: s.slice(0, at), port: s.slice(at + 1) }
}

export function portRefText(r: PortRef): string {
  return `${r.panel}.${r.port}`
}
