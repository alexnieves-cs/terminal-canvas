import { panelName, panelPath, shortPath } from '@renderer/palette/panel-name'
import { isTerminalPanel, type Panel, type TerminalPanel } from '@renderer/panels/panels'
import { runsAgent } from '@shared/moving'
import type { Room } from '@shared/rooms'

/** M1303. Which panels are the person's own: a terminal that was not started as an agent. */
export const isOwn = (p: Panel): p is TerminalPanel => isTerminalPanel(p) && !runsAgent(p.spec)

/** A room lists a panel that was closed until it is taken out, so only those still open. In the room's order. */
export const yoursIn = (room: Room, panels: readonly Panel[]): TerminalPanel[] =>
  (room.yours ?? []).flatMap((id) => { const p = panels.find((x) => x.rect.id === id); return p !== undefined && isOwn(p) ? [p] : [] })

/** What could come in from the canvas: in no room yet, as the person's or as an agent's. */
export function outside(rooms: readonly Room[], panels: readonly Panel[]): TerminalPanel[] {
  const taken = new Set(rooms.flatMap((r) => [...(r.yours ?? []), ...r.team.flatMap((s) => s.panelId ?? [])]))
  return panels.filter(isOwn).filter((p) => !taken.has(p.rect.id))
}

export const nameOf = (p: Panel): string => panelName(p)
export const placeOf = (p: Panel): string => shortPath(panelPath(p) ?? '', 3)
