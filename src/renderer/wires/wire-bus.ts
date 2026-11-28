/**
 * M703. The wire bus's one rule, pure: a value a source sends on `from`
 * goes along every wire that may carry it now (`liveTargets`: flowing, and
 * into a panel in the running set), and only when it has the shape the
 * source's output type promises. The input side is checked again by the
 * receiver (`deliverToKit` checks the kit's declared input type), so a value
 * of the wrong type is stopped on both sides and never reaches a kit.
 */
import { checkValue, type PortType } from '@shared/studio/port-types'
import { liveTargets, type Graph, type PortRef } from '@shared/studio/wires'

export type Delivered = 'sent' | 'refused' | 'no such input' | 'not running'
export type Deliver = (panel: string, port: string, v: unknown) => Delivered

export interface SendResult {
  /** Wire ids the value went along. */
  sent: string[]
  /** Wire ids it was stopped on (either side's type check). */
  refused: string[]
  /** Wire ids whose receiver could not take it now (paused, starting, gone). */
  idle: string[]
}

export function sendAlong(graph: Graph, running: ReadonlySet<string>, from: PortRef, type: PortType | undefined, v: unknown, deliver: Deliver, only?: (wireId: string) => boolean): SendResult {
  const targets = liveTargets(graph, running, from).filter((w) => only === undefined || only(w.id))
  const out: SendResult = { sent: [], refused: [], idle: [] }
  if (targets.length === 0) return out
  if (type === undefined || !checkValue(type, v)) { out.refused.push(...targets.map((w) => w.id)); return out }
  for (const w of targets) {
    const r = deliver(w.to.panel, w.to.port, v)
    if (r === 'sent') out.sent.push(w.id)
    else if (r === 'refused' || r === 'no such input') out.refused.push(w.id)
    else out.idle.push(w.id)
  }
  return out
}
