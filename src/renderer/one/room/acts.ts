import { answerRequest } from '@renderer/chat/ChatConversation'
import { toolArgument } from '@renderer/chat/chat-model'
import { getChat } from '@renderer/chat/chat-store'
import { handoverOpen, handoverState, independenceProblem, busyWith, makeMove, recordHandover, waitingFor, whoCouldTake, workingHere, type AgentId, type HandoverEvent, type Room, type RoomResult, type RoomRule } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { roomFacts } from './facts'

/**
 * M1112. What a person does in a room. Each answers null when it was done, or
 * the sentence that says why not, and each is judged on the room as it is
 * stored: an agent may have moved on while the person was reading.
 */
export type Did = Promise<string | null>

const said = (r: RoomResult<unknown>): string | null => (r.ok ? null : r.reason)
const swap = (rooms: Room[], room: Room, next: RoomResult<Room>): RoomResult<Room[]> => (next.ok ? { ok: true, value: rooms.map((r) => (r === room ? next.value : r)) } : next)

async function onRoom(engine: OneEngine, roomId: string, make: (room: Room) => RoomResult<Room>): Did {
  return said(await engine.rooms.change((rooms) => {
    const room = rooms.find((r) => r.id === roomId)
    return room === undefined ? { ok: false, reason: 'That room is not here' } : swap(rooms, room, make(room))
  }))
}

const record = (engine: OneEngine, roomId: string, itemId: string, event: HandoverEvent): Did =>
  onRoom(engine, roomId, (room) => recordHandover(room, itemId, event, waitingFor(room, roomFacts(room))))

/** Ends the turn an agent is in. It is not told why: whoever gets the work next is. */
async function hush(room: Room | undefined, agent: AgentId | undefined): Promise<void> {
  const panelId = room?.team.find((s) => s.agentId === agent)?.panelId
  if (panelId === undefined) return
  const now = getChat(panelId).snapshot
  if (now !== null && (now.status === 'streaming' || now.pending.length > 0)) await window.canvas.agentSession.interrupt(panelId).catch(() => false)
}

export const sendBack = (engine: OneEngine, roomId: string, itemId: string, words: string): Did =>
  record(engine, roomId, itemId, { kind: 'sent-back', at: Date.now(), by: 'you', words })

export const drop = async (engine: OneEngine, roomId: string, itemId: string): Did => {
  const room = engine.rooms.get()?.find((r) => r.id === roomId)
  const had = handoverState(room?.handovers.find((h) => h.itemId === itemId)).agent
  const no = await record(engine, roomId, itemId, { kind: 'dropped', at: Date.now(), by: 'you', why: 'You dropped it' })
  if (no === null) await hush(room, had)
  return no
}

export interface Taker { agentId: AgentId; /** Absent: it may have it. */ no?: string }

/** Everybody who works here, and why the ones who may not have this may not. Best first. */
export function takersOf(rooms: readonly Room[], room: Room, itemId: string): Taker[] {
  const s = handoverState(room.handovers.find((h) => h.itemId === itemId))
  const here = workingHere(room), may = whoCouldTake(s, here)
  const busy = (a: AgentId): string | undefined => {
    const where = rooms.find((r) => { const has = busyWith(r, a); return has !== undefined && has !== itemId })
    return where === undefined ? undefined : where.id === room.id ? 'It has other work in its hands' : `It has work in its hands in ${where.name}`
  }
  const all = [...may, ...here.filter((a) => !may.includes(a))].map((agentId): Taker => {
    const no = independenceProblem(s, agentId) ?? (s.agent === agentId && s.blocked === undefined ? 'It has this now' : undefined) ?? busy(agentId)
    return no === undefined ? { agentId } : { agentId, no }
  })
  return [...all.filter((t) => t.no === undefined), ...all.filter((t) => t.no !== undefined)]
}

/** Whoever had it when it stopped, if they may have it again; else the best of the rest. */
export function againBy(rooms: readonly Room[], room: Room, itemId: string): AgentId | undefined {
  const free = takersOf(rooms, room, itemId).filter((t) => t.no === undefined)
  const last = [...(room.handovers.find((h) => h.itemId === itemId)?.events ?? [])].reverse().find((e) => e.kind === 'assigned')
  return (free.find((t) => last?.kind === 'assigned' && t.agentId === last.agent) ?? free[0])?.agentId
}

/** On your word: it goes on even when it was stuck, or stopped, or more waits for you. */
export async function giveTo(engine: OneEngine, roomId: string, itemId: string, agent: AgentId): Did {
  const room = engine.rooms.get()?.find((r) => r.id === roomId)
  const had = handoverState(room?.handovers.find((h) => h.itemId === itemId)).agent
  // First it stops, then somebody else begins: two agents never write in one folder at once.
  if (had !== undefined && had !== agent) await hush(room, had)
  return record(engine, roomId, itemId, { kind: 'assigned', at: Date.now(), agent, by: 'you' })
}

export async function setRule(engine: OneEngine, roomId: string, rule: RoomRule): Did {
  return said(await engine.rooms.change((rooms) => makeMove(rooms, { kind: 'rule', roomId, rule }, { id: crypto.randomUUID(), at: Date.now(), by: 'you' })))
}

/** Everybody at once. It is written down first, so that a turn that ends a moment later starts nothing. */
export async function stopRoom(engine: OneEngine, roomId: string): Did {
  const no = await onRoom(engine, roomId, (room) => ({ ok: true, value: { ...room, stopped: Date.now() } }))
  if (no !== null) return no
  const room = engine.rooms.get()?.find((r) => r.id === roomId)
  await Promise.all((room?.team ?? []).map((s) => hush(room, s.agentId)))
  return null
}

/** Whoever had work gets it again: its turn was cut short, and a message is what starts the next one. */
export async function goOnRoom(engine: OneEngine, roomId: string): Did {
  return onRoom(engine, roomId, (room) => {
    const { stopped: _stopped, ...rest } = room
    let next: Room = rest
    for (const h of room.handovers) {
      const s = handoverState(h)
      if (s.agent === undefined || !handoverOpen(s) || !room.plan.some((w) => w.itemId === h.itemId)) continue
      const r = recordHandover(next, h.itemId, { kind: 'assigned', at: Date.now(), agent: s.agent, by: 'you' }, [])
      if (!r.ok) return r
      next = r.value
    }
    return { ok: true, value: next }
  })
}

/** Your answer to what an agent asks, through the one door every surface answers by, and kept on the task as yours. */
export function answerAsk(panelId: string, requestId: string, allow: boolean, agent: string, itemId: string | undefined): void {
  const { snapshot } = getChat(panelId)
  const asked = snapshot?.pending.find((p) => p.requestId === requestId)
  if (asked !== undefined) answerRequest(panelId, snapshot, agent, requestId, allow, undefined, { ...(itemId === undefined ? {} : { itemId }), toolName: asked.toolName, argument: toolArgument(asked.input) })
}
