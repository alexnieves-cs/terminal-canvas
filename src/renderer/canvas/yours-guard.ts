import type { Room } from '@shared/rooms'

/** Listed as the person's in a room, and not since hired as an agent there. */
export const keptAsYours = (rooms: readonly Room[], panelId: string): boolean =>
  rooms.some((r) => r.yours?.includes(panelId)) && !rooms.some((r) => r.team.some((s) => s.panelId === panelId))

/**
 * M1303. Why this panel is not to be reached into, or null when it may be.
 * It stands here and not in `one/`, because the current app asks it too and may not load the new window.
 * For what arrives from OUTSIDE the person's own hands (`tc`, MCP, a workflow
 * step, a wire an agent asks for); the person's own palette never asks.
 *
 * The rooms of EVERY workspace are read, and again each time. One plan can
 * change the workspace and then name a panel of the one it left, and a
 * terminal brought in a moment ago is already covered. Rooms that cannot be
 * read refuse: "nobody knows" is not "it is not yours". It does not look at
 * `labs.oneZoom`, because an agent can set a setting, and could otherwise
 * switch the rule off before it reads.
 */
export async function yoursRefusal(panelIds: readonly string[]): Promise<string | null> {
  const door = window.canvas?.room
  if (door === undefined) return null // No rooms in this window at all: a page that has no main behind it.
  try {
    // All together: one hired in another workspace's room is an agent, whatever the room it came from still lists.
    const rooms = (await Promise.all((await window.canvas.workspace.list()).map((w) => door.list(w.id)))).flat()
    const id = panelIds.find((p) => keptAsYours(rooms, p))
    return id === undefined ? null : `${id} is a terminal the person keeps for themselves in a room, so only they read it or type in it. They can take it out of the room first`
  } catch (e) {
    return `the rooms could not be read, so nobody can say whether that is the person's own: ${e instanceof Error ? e.message : String(e)}`
  }
}

/**
 * M1303. Every panel a room names, closed ones too. A room goes on naming a
 * closed panel, so a counter that starts below it would give that id to a new
 * one, and the new one would stand in the room as if it had been brought in.
 */
export async function namedInRooms(workspaceIds: readonly string[]): Promise<string[]> {
  const door = window.canvas?.room
  if (door === undefined) return []
  const rooms = (await Promise.all(workspaceIds.map((id) => door.list(id)))).flat()
  return rooms.flatMap((r) => [...(r.yours ?? []), ...r.team.flatMap((s) => s.panelId ?? [])])
}
