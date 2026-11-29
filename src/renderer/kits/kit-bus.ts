/**
 * M702. The seam wires will plug into, and nothing more yet: deliver a value
 * to a kit panel's input, and read what a kit panel sent on its outputs.
 * Every value is checked against the kit's declared port type on both sides
 * (port-types.ts), so a later wire layer can only move values that already
 * passed. No wires are drawn or kept here.
 */
import { checkValue } from '@shared/studio/port-types'
import type { KitManifest } from '@shared/studio/kit-manifest'

export type KitSink = (port: string, v: unknown, transfer?: Transferable[]) => boolean
export interface KitOutput { panel: string; port: string; v: unknown; at: number }

const sinks = new Map<string, { kit: KitManifest; sink: KitSink }>()
const last = new Map<string, Map<string, KitOutput>>()
const listeners = new Set<(o: KitOutput) => void>()

/** The host registers its panel's input sink; null removes it. */
export function setKitSink(panel: string, kit: KitManifest | null, sink: KitSink | null): void {
  if (kit === null || sink === null) { sinks.delete(panel); last.delete(panel); return }
  sinks.set(panel, { kit, sink })
}

export type DeliverResult = 'sent' | 'refused' | 'no such input' | 'not running'

/** Deliver one value to a kit panel's input port. Refused unless it passes the port's type. */
export function deliverToKit(panel: string, port: string, v: unknown, transfer?: Transferable[]): DeliverResult {
  const s = sinks.get(panel)
  if (s === undefined) return 'not running'
  const type = s.kit.inputs[port]
  if (type === undefined) return 'no such input'
  // M703. canFeed's one widening: a number feeds a series input, which keeps
  // the numbers as they arrive. Nothing else is let through.
  if (!checkValue(type, v) && !(type === 'series' && checkValue('number', v))) return 'refused'
  return s.sink(port, v, transfer) ? 'sent' : 'not running'
}

/** The host publishes an output that already passed its declared type. */
export function publishKitOutput(panel: string, port: string, v: unknown): void {
  const o: KitOutput = { panel, port, v, at: Date.now() }
  let m = last.get(panel)
  if (m === undefined) { m = new Map(); last.set(panel, m) }
  m.set(port, o)
  for (const l of [...listeners]) l(o)
}

/** The last value each output port of a panel sent. */
export function kitOutputs(panel: string): readonly KitOutput[] {
  return [...(last.get(panel)?.values() ?? [])]
}

export function onKitOutput(l: (o: KitOutput) => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
