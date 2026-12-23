import { handoverState, recordHandover, type AgentId } from '@shared/rooms'
import { sameReviewIdentity, type ReviewIdentity } from '@shared/review-identity'
import type { OneEngine } from '../contract'

/**
 * M1122. TELLING THE ROOM that a person changed the work themselves. Only work
 * that was already handed over can go stale: what somebody broke, read or put in
 * front of you is no longer what is there, so it goes back to be checked. While
 * an agent is still building, an edit is part of the building.
 *
 * Kept here and not in the full screen, which is gone the moment somebody steps
 * out while they still have the controls.
 */
type Rooms = OneEngine['rooms']
interface Look { rooms: Rooms; itemId: string; roomId: string; root: string; was: ReviewIdentity }

const STAGES = new Set(['breaking', 'reading', 'deciding'])
const looks = new Map<string, Promise<Look[]>>()

/** The person has it from now on: what the folder holds at this moment is not theirs. A second call changes nothing. */
export function began(rooms: Rooms, panelId: string, agentId: AgentId, root: string): void {
  if (!looks.has(panelId)) looks.set(panelId, lookAt(rooms, agentId, root))
}

/** Every piece of this agent's work that is being checked, and git can say what it is. */
async function lookAt(rooms: Rooms, agentId: AgentId, root: string): Promise<Look[]> {
  const out: Look[] = []
  for (const room of rooms.get() ?? []) for (const h of room.handovers) {
    const s = handoverState(h)
    if (!STAGES.has(s.stage) || s.change === undefined || (s.agent !== agentId && s.builder !== agentId)) continue
    const was = await window.canvas.review.identity({ root, base: s.change.base }).catch(() => null)
    if (was !== null) out.push({ rooms, itemId: h.itemId, roomId: room.id, root, was })
  }
  return out
}

/** Taken anew: a start left by a conversation that was closed while it was somebody's says nothing about now. */
export function forget(panelId: string): void { looks.delete(panelId) }

/**
 * What is different, read before the agent moves again. The answer forgets the
 * start and tells the room, and is true when it was told: ask it only once the
 * agent really was handed back.
 */
export async function ended(panelId: string, touched: boolean): Promise<() => Promise<boolean>> {
  const start = looks.get(panelId)
  const moved: { look: Look; change: ReviewIdentity }[] = []
  for (const look of touched ? await start ?? [] : []) {
    const change = await window.canvas.review.identity({ root: look.root, base: look.was.base }).catch(() => null)
    if (change !== null && !sameReviewIdentity(look.was, change)) moved.push({ look, change })
  }
  const at = Date.now()
  return async () => {
    if (looks.get(panelId) === start) looks.delete(panelId)
    let told = false
    for (const { look, change } of moved) {
      const answer = await look.rooms.change((rooms) => {
        const room = rooms.find((r) => r.id === look.roomId)
        if (room === undefined) return { ok: false, reason: 'The room is gone' }
        const next = recordHandover(room, look.itemId, { kind: 'changed', at, change, by: 'you' }, [])
        return next.ok ? { ok: true, value: rooms.map((r) => (r === room ? next.value : r)) } : next
      })
      told ||= answer.ok
    }
    return told
  }
}
