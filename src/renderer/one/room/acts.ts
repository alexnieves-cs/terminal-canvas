import { answerRequest } from '@renderer/chat/ChatConversation'
import { toolArgument } from '@renderer/chat/chat-model'
import { getChat } from '@renderer/chat/chat-store'
import { handoverOpen, handoverState, independenceProblem, busyWith, makeMove, recordHandover, waitingFor, whoCouldTake, workingHere, type AgentId, type HandoverEvent, type Room, type RoomResult, type RoomRule } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { roomFacts } from './facts'
import { still } from './still'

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

/** Whoever was given it last. A piece that is blocked is in nobody's hands, and its agent may be at it all the same. */
function lastOn(rooms: readonly Room[], room: Room | undefined, itemId: string): AgentId | undefined {
  const last = [...(room?.handovers.find((h) => h.itemId === itemId)?.events ?? [])].reverse().find((e) => e.kind === 'assigned')
  // At other work since: that is not this piece's to stop.
  return last?.kind !== 'assigned' || rooms.some((r) => { const has = busyWith(r, last.agent); return has !== undefined && has !== itemId }) ? undefined : last.agent
}

/** Ends the turn an agent is in, and waits until it is over. It is not told why: whoever gets the work next is. */
async function hush(room: Room | undefined, agent: AgentId | undefined): Promise<boolean> {
  const panelId = room?.team.find((s) => s.agentId === agent)?.panelId
  return panelId === undefined || still(panelId)
}

function goesOn(engine: OneEngine, agents: readonly AgentId[]): string {
  const names = agents.map((a) => engine.teammates?.find((t) => `t:${t.id}` === a)?.name ?? 'An agent')
  return `${names.join(' and ')} ${names.length === 1 ? 'has' : 'have'} not stopped yet. Try again, or close the conversation`
}

export const sendBack = (engine: OneEngine, roomId: string, itemId: string, words: string): Did =>
  record(engine, roomId, itemId, { kind: 'sent-back', at: Date.now(), by: 'you', words })

export const drop = async (engine: OneEngine, roomId: string, itemId: string): Did => {
  const rooms = engine.rooms.get() ?? [], room = rooms.find((r) => r.id === roomId)
  const had = lastOn(rooms, room, itemId)
  const no = await record(engine, roomId, itemId, { kind: 'dropped', at: Date.now(), by: 'you', why: 'You dropped it' })
  if (no === null && had !== undefined && !await hush(room, had)) return goesOn(engine, [had])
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
  const rooms = engine.rooms.get() ?? [], room = rooms.find((r) => r.id === roomId)
  const given = { kind: 'assigned', at: Date.now(), agent, by: 'you' } as const
  // Asked first: a no must not have cost anybody their turn.
  const no = room === undefined ? 'That room is not here' : said(recordHandover(room, itemId, given, waitingFor(room, roomFacts(room))))
  if (no !== null) return no
  const had = lastOn(rooms, room, itemId)
  // First it stops, then the next begins: two agents never write in one folder at once.
  if (had !== undefined && !await hush(room, had)) return goesOn(engine, [had])
  return record(engine, roomId, itemId, { ...given, at: Date.now() })
}

/** What was in the way of finished work is put right: the block is taken back, and the app tries its step again. Nobody is given anything. */
export const unblock = (engine: OneEngine, roomId: string, itemId: string): Did =>
  // Only while it is blocked: a second press would take back what an agent said.
  onRoom(engine, roomId, (room) => (handoverState(room.handovers.find((h) => h.itemId === itemId)).blocked === undefined ? { ok: true, value: room } : recordHandover(room, itemId, { kind: 'undone', at: Date.now(), by: 'you' }, [])))

export async function setRule(engine: OneEngine, roomId: string, rule: RoomRule): Did {
  return said(await engine.rooms.change((rooms) => makeMove(rooms, { kind: 'rule', roomId, rule }, { id: crypto.randomUUID(), at: Date.now(), by: 'you' })))
}

/** Everybody at once. It is written down first, so that a turn that ends a moment later starts nothing. */
export async function stopRoom(engine: OneEngine, roomId: string): Did {
  const no = await onRoom(engine, roomId, (room) => ({ ok: true, value: { ...room, stopped: Date.now() } }))
  if (no !== null) return no
  const rooms = engine.rooms.get() ?? [], room = rooms.find((r) => r.id === roomId)
  // One that is at work in another room is that room's to stop. One that is only starting has no seat yet: the runner stops it.
  const here = (room?.team ?? []).filter((s) => s.lentTo === undefined && !rooms.some((r) => r.id !== roomId && busyWith(r, s.agentId) !== undefined)).map((s) => s.agentId)
  const on = (await Promise.all(here.map(async (a) => ({ a, ended: await hush(room, a) })))).filter((x) => !x.ended).map((x) => x.a)
  return on.length === 0 ? null : goesOn(engine, on)
}

/** Whoever had work gets it again: its turn was cut short, and a message is what starts the next one. */
export async function goOnRoom(engine: OneEngine, roomId: string): Did {
  return onRoom(engine, roomId, (room) => {
    // Pressed twice, or in two windows: whoever is at work must not be told again.
    if (room.stopped === undefined) return { ok: true, value: room }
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
