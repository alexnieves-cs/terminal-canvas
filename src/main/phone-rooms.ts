import { outward } from '../shared/outward'
import type { DecideItem, DecideRoom } from '../shared/decide'
import type { PhoneRoom, PhoneTask } from '../shared/phone-page'
import { handoverBegun, handoverState, waitingFor, type Room } from '../shared/rooms'
import type { Workspace } from '../shared/layout-schema/types'

/**
 * M1311. THE ROOMS AS A PHONE SEES THEM: read from what the app saved, never
 * asked of an agent, and nothing here changes anything.
 *
 * Only what is named here leaves: a room's name and goal, its tasks' titles and
 * where each stands, and why one waits. No path, no command, no agent's words, no
 * branch. Each string passes `outward` on its own, because a title is typed by
 * people and agents, and a key pasted into one would otherwise go with it.
 */
const TITLE_MAX = 200, GOAL_MAX = 600, WHY_MAX = 300
/** Far more than is ever shown, so that no title, however long, holds up the app while it is looked through. */
const READ_MAX = 20_000
const COLOUR = /\x1b\[[0-9;]{0,20}[a-z]/gi
/** The same colours, and line breaks, written out as JSON or a shell shows them. The last letter stands against a key that comes next and hides it. */
const WRITTEN = /\\(?:u001b|x1b|033|e)\[[0-9;]{0,20}[a-z]|\\(?:U[0-9a-f]{8}|u[0-9a-f]{4}|x[0-9a-f]{2}|[0-7]{1,3}|[abefnrtv])|%0[ad]/gi
/** Scrubbed first and cut after: half a key is not a shape the scrubber knows. */
export function said(text: string, max: number): string {
  const once = outward(text.slice(0, READ_MAX).replace(COLOUR, ' '), 'the phone')
  const again = outward(once.text.replace(WRITTEN, ' '), 'the phone')
  const clean = (again.redacted > 0 ? again : once).text.replace(/\s+/g, ' ').trim()
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`
}

export function phoneRoom(room: Room, titleOf: (itemId: string) => string | undefined): PhoneRoom {
  const waits = new Map(waitingFor(room, { requests: [], requestsOf: () => null }).flatMap((w) => {
    if (!('itemId' in w)) return []
    // What the agents did on the way is known in the window, not here, so the rule's own reason would be a guess.
    return [[w.itemId, w.kind !== 'decide' ? w.why : room.rule === 'ask' ? 'Finished. It is yours to decide.' : 'Finished. The room has not accepted it by its rule.'] as const]
  }))
  const tasks = room.plan.map(({ itemId }): PhoneTask => {
    const why = waits.get(itemId), h = room.handovers.find((x) => x.itemId === itemId), s = handoverState(h)
    return {
      title: said(titleOf(itemId) ?? 'A task no longer on the board', TITLE_MAX),
      stage: handoverBegun(h) ? s.stage : 'waiting', held: s.agent !== undefined,
      ...(why === undefined ? {} : { waits: said(why, WHY_MAX) })
    }
  })
  return {
    id: room.id, name: said(room.name, TITLE_MAX), goal: said(room.goal, GOAL_MAX),
    accepted: tasks.filter((t) => t.stage === 'accepted').length,
    tasks: [...tasks.filter((t) => t.waits !== undefined), ...tasks.filter((t) => t.waits === undefined)],
    ...(room.reviewed === false ? { unread: true as const } : {}),
    ...(room.stopped === undefined ? {} : { stopped: true as const })
  }
}

/**
 * The rooms of the workspace that is open on the Mac, the ones that wait for you first. What waits is the window's
 * word when it gave one, and what was last saved when it did not.
 */
export function phoneRooms(workspace: Workspace | undefined, live: { items: readonly DecideItem[]; rooms: readonly DecideRoom[] } | null): PhoneRoom[] {
  const titles = new Map((workspace?.workItems ?? []).map((w) => [w.id, w.title]))
  const states = new Map(live?.rooms.map((r) => [r.id, r.state]))
  const rooms = (workspace?.rooms ?? []).map((r): PhoneRoom => {
    const state = states.get(r.id)
    return { ...phoneRoom(r, (id) => titles.get(id)), ...(state === undefined ? {} : { state }) }
  })
  const waits = (r: PhoneRoom): boolean => (live === null ? r.tasks.some((t) => t.waits !== undefined) : live.items.some((i) => i.room?.id === r.id))
  return [...rooms.filter(waits), ...rooms.filter((r) => !waits(r))]
}
