/**
 * M703. The wire layer's judging, pure over the panels and a kit reader, so
 * the canvas's drag, `tc wire add` and verify:app-wires all go through the
 * same code: which ports a panel has, what a panel is called in a refusal,
 * which panels run, and whether a wire may be added (wires.ts's rules).
 */
import { addWire, runningSet, type PortRef, type Wire, type WireResult } from '@shared/studio/wires'
import { graphOf, wireNodes } from '@shared/studio/panel-wires'
import { isKitPanel, isNotePanel, type Panel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import { portsOfPanel, type KitPorts, type Ports } from './wire-ports'

const TITLE_MAX = 32

/** What a refusal calls a panel: a kit by its title, an untitled note "the note", the rest as the palette names them. */
export function titleIn(panels: readonly Panel[], id: string, kits: KitPorts): string {
  const p = panels.find((x) => x.rect.id === id)
  if (p === undefined) return id
  const t = isKitPanel(p) ? p.title ?? kits.manifest(p.kitName)?.title ?? p.kitName : isNotePanel(p) && p.title === undefined ? 'the note' : panelName(p)
  return t.length > TITLE_MAX ? `${t.slice(0, TITLE_MAX - 1)}…` : t
}

export function portsIn(panels: readonly Panel[], kits: KitPorts): (id: string) => Ports | null {
  const byId = new Map(panels.map((p) => [p.rect.id, p]))
  return (id) => {
    const p = byId.get(id)
    return p === undefined ? null : portsOfPanel(p, kits)
  }
}

/** The running set: a kit by its own dormancy, every built-in source dormant always (it runs only while something downstream does). */
export function runningIn(panels: readonly Panel[], graph: readonly Wire[], kits: KitPorts, dormant: (id: string) => boolean): Set<string> {
  const kinds = new Map(panels.map((p) => [p.rect.id, isKitPanel(p)]))
  const nodes = wireNodes(panels, portsIn(panels, kits), (id) => id, (id) => (kinds.get(id) === true ? dormant(id) : true))
  return runningSet(graph, nodes)
}

/** Whether `from` may feed `to` on these panels, and the graph if so: wires.ts's addWire with the panels' own ports and titles. */
export function judgeAdd(panels: readonly Panel[], kits: KitPorts, from: PortRef, to: PortRef, opts: { id: string; by?: string; replace?: boolean }): WireResult {
  const nodes = wireNodes(panels, portsIn(panels, kits), (id) => titleIn(panels, id, kits), () => false)
  return addWire(graphOf(panels), nodes, from, to, { id: opts.id, ...(opts.by === undefined ? {} : { by: opts.by }), ...(opts.replace === true ? { replace: true } : {}) })
}
