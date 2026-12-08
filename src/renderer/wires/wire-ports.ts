/**
 * M703. What each panel offers to wires: its input and output ports, typed
 * by port-types.ts. A kit says its own (kit.json); the built-in sources are
 * fixed here, and every other kind has none.
 *
 * The built-in sources, and why each port has the type it has:
 *
 * - A terminal's `lines` is `text`: complete lines the program printed,
 *   escape codes stripped and the gate applied (wire-sources.ts LineGate),
 *   sent in batches. Text, not `event`, because a batch can be long (up to
 *   VALUE_LIMITS.text) and an event is capped at 1024 characters.
 * - A note offers `text` (`text`), what it says as written, and `numbers`
 *   (`series`), every number in it in order. Series, not `number`, because a
 *   note holds a list ("3 5 8 13") and a chart reads a list whole; a series
 *   input still takes it, and nothing narrows a series to one number.
 * - The agents source's `table` is `table`: one row per agent, its columns
 *   fixed (AGENTS_COLUMNS) so a reader (a later Airspace kit) can index them.
 *
 * None of the built-ins has an input: they read the canvas, not wires.
 */
import type { PortType } from '@shared/studio/port-types'
import type { KitManifest } from '@shared/studio/kit-manifest'
import { isAgentsPanel, isKitPanel, isNotePanel, isTerminalPanel, type Panel } from '@renderer/panels/panels'

export interface Ports { inputs: Record<string, PortType>; outputs: Record<string, PortType> }

export const TERMINAL_PORTS: Ports = { inputs: {}, outputs: { lines: 'text' } }
export const NOTE_PORTS: Ports = { inputs: {}, outputs: { text: 'text', numbers: 'series' } }
export const AGENTS_PORTS: Ports = { inputs: {}, outputs: { table: 'table' } }
const NONE: Ports = { inputs: {}, outputs: {} }

/** How the kits are known right now: `loaded` false while main has not listed them. */
export interface KitPorts { loaded: boolean; manifest(name: string): KitManifest | null | undefined }

/**
 * A panel's ports, or null when they are not known yet: a kit before the
 * list arrives, a kit that is not installed, or one whose manifest fails its
 * checks. Null keeps a wire as it is; it never reads as "no such port".
 */
export function portsOfPanel(p: Panel, kits: KitPorts): Ports | null {
  if (isKitPanel(p)) {
    if (!kits.loaded) return null
    const m = kits.manifest(p.kitName)
    return m == null ? null : { inputs: { ...m.inputs }, outputs: { ...m.outputs } }
  }
  if (isNotePanel(p)) return NOTE_PORTS
  if (isAgentsPanel(p)) return AGENTS_PORTS
  if (isTerminalPanel(p)) return TERMINAL_PORTS
  return NONE
}
