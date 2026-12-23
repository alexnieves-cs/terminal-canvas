import { answerRequest } from '@renderer/chat/ChatConversation'
import { toolArgument } from '@renderer/chat/chat-model'
import { getChat } from '@renderer/chat/chat-store'
import { isChatPanel } from '@renderer/panels/panels'
import { handoverOpen, handoverState, independenceProblem, busyWith, makeMove, recordHandover, standingEvents, waitingFor, whoCouldTake, workingHere, type AgentId, type HandoverEvent, type Room, type RoomResult, type RoomRule } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { roomFacts } from './facts'
import { still } from './still'
import { inside } from './talk'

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

/**
 * Every conversation that writes in the folders of this work, whoever it belongs to now. By folder and not by seat: an
 * agent that went quiet may have been given something else since, and sit there, while its first turn goes on here.
 */
async function inFolders(engine: OneEngine, itemIds: readonly string[]): Promise<string[] | null> {
  const lanes = new Set(engine.workItemsRef.current.filter((i) => itemIds.includes(i.id)).flatMap((i) => i.worktreeId ?? []))
  if (lanes.size === 0) return []
  const all = await window.canvas.worktree.list().catch(() => null)
  if (all === null) return null
  const paths = all.filter((w) => lanes.has(w.id)).map((w) => w.path)
  return engine.panelsRef.current.filter(isChatPanel).filter((p) => paths.some((path) => inside(path, p.chat.cwd))).map((p) => p.rect.id)
}

/** Where the agents given this work last sit, unless they are at other work since: that is not this piece's to stop. A blocked piece is in nobody's hands, so it is not asked who has it. */
function seatsFor(rooms: readonly Room[], room: Room, itemIds: readonly string[]): string[] {
  const last = room.handovers.filter((h) => itemIds.includes(h.itemId)).flatMap((h) => { const e = [...h.events].reverse().find((x) => x.kind === 'assigned'); return e?.kind === 'assigned' ? [e.agent] : [] })
  return seats(rooms, room, (a) => last.includes(a), itemIds)
}
function seats(rooms: readonly Room[], room: Room, which: (agent: AgentId) => boolean, itemIds: readonly string[]): string[] {
  const elsewhere = (a: AgentId): boolean => rooms.some((r) => { const has = busyWith(r, a); return has !== undefined && !itemIds.includes(has) })
  return room.team.flatMap((s) => (s.panelId === undefined || s.lentTo !== undefined || !which(s.agentId) || elsewhere(s.agentId) ? [] : [s.panelId]))
}

/** Ends every turn on this work and waits until they are over. `next`: somebody else gets it then, so nobody may be missed. Null, or who has not stopped. It is not told why: whoever gets the work next is. */
async function hush(engine: OneEngine, room: Room | undefined, itemIds: readonly string[] | 'all', next = false): Promise<string | null> {
  if (room === undefined) return null
  const rooms = engine.rooms.get() ?? [], plan = room.plan.map((w) => w.itemId)
  const folders = await inFolders(engine, itemIds === 'all' ? plan : itemIds)
  // Before anybody is stopped: a no must not have cost them their turn. Only stopping goes on, blind or not.
  if (folders === null && next) return 'The app could not list the folders of this work, so it cannot tell who is at work in them. Try again'
  const all = [...new Set([...(itemIds === 'all' ? seats(rooms, room, () => true, plan) : seatsFor(rooms, room, itemIds)), ...folders ?? []])]
  const on = (await Promise.all(all.map(async (panelId) => ({ panelId, ended: await still(panelId) })))).filter((x) => !x.ended)
  if (on.length === 0) return folders === null ? 'Everybody the app could see has stopped. It could not list the folders of this work, so look whether another conversation is still going there' : null
  const names = [...new Set(on.map(({ panelId }) => {
    const chat = engine.panelsRef.current.filter(isChatPanel).find((p) => p.rect.id === panelId)?.chat.teammateId, seat = room.team.find((s) => s.panelId === panelId)?.agentId
    return engine.teammates?.find((t) => t.id === chat || `t:${t.id}` === seat)?.name ?? 'An agent'
  }))]
  return `${names.join(' and ')} ${names.length === 1 ? 'has' : 'have'} not stopped yet. Try again, or close the conversation`
}

export const sendBack = (engine: OneEngine, roomId: string, itemId: string, words: string): Did =>
  record(engine, roomId, itemId, { kind: 'sent-back', at: Date.now(), by: 'you', words })

export const drop = async (engine: OneEngine, roomId: string, itemId: string): Did => {
  const room = engine.rooms.get()?.find((r) => r.id === roomId)
  return await record(engine, roomId, itemId, { kind: 'dropped', at: Date.now(), by: 'you', why: 'You dropped it' }) ?? hush(engine, room, [itemId])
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

/** On your word: it goes on even when it was stuck, or stopped, or more waits for you. */
export async function giveTo(engine: OneEngine, roomId: string, itemId: string, agent: AgentId): Did {
  const room = engine.rooms.get()?.find((r) => r.id === roomId)
  const given = { kind: 'assigned', at: Date.now(), agent, by: 'you' } as const
  // Asked first: a no must not have cost anybody their turn.
  const no = room === undefined ? 'That room is not here' : said(recordHandover(room, itemId, given, waitingFor(room, roomFacts(room))))
  if (no !== null) return no
  // First it stops, then the next begins: two agents never write in one folder at once.
  const step = (r: Room | undefined): string => { const h = r?.handovers.find((x) => x.itemId === itemId); return `${handoverState(h).stage}/${h?.events.filter((e) => e.kind === 'assigned').length ?? 0}` }
  const was = step(room), late = await hush(engine, room, [itemId], true)
  if (late !== null) return late
  // It may have been finished and handed on while this waited. Then somebody else is at it, and you chose for a step that is over.
  return onRoom(engine, roomId, (now) => (step(now) === was ? recordHandover(now, itemId, { ...given, at: Date.now() }, waitingFor(now, roomFacts(now))) : { ok: false, reason: 'It has moved on while this waited. Look again' }))
}

/** Whether the last thing said about it is what blocks it. A full record blocks by itself, and taking a step back would then take back what an agent said. */
export const unblockable = (room: Room, itemId: string): boolean => standingEvents(room.handovers.find((h) => h.itemId === itemId)?.events ?? []).pop()?.kind === 'blocked'

/** What was in the way of finished work is put right: the block is taken back, and the app tries its step again. Nobody is given anything. */
export const unblock = (engine: OneEngine, roomId: string, itemId: string): Did =>
  // Only while it is blocked: a second press would take back what an agent said.
  onRoom(engine, roomId, (room) => (unblockable(room, itemId) ? recordHandover(room, itemId, { kind: 'undone', at: Date.now(), by: 'you' }, []) : { ok: true, value: room }))

export async function setRule(engine: OneEngine, roomId: string, rule: RoomRule): Did {
  return said(await engine.rooms.change((rooms) => makeMove(rooms, { kind: 'rule', roomId, rule }, { id: crypto.randomUUID(), at: Date.now(), by: 'you' })))
}

/** Everybody at once. It is written down first, so that a turn that ends a moment later starts nothing. */
export async function stopRoom(engine: OneEngine, roomId: string): Did {
  const no = await onRoom(engine, roomId, (room) => ({ ok: true, value: { ...room, stopped: Date.now() } }))
  if (no !== null) return no
  // One that is only starting has no conversation yet: the runner stops it.
  const room = engine.rooms.get()?.find((r) => r.id === roomId)
  return hush(engine, room, 'all')
}

/** Whoever had work gets it again: its turn was cut short, and a message is what starts the next one. */
export async function goOnRoom(engine: OneEngine, roomId: string): Did {
  // Whoever is still stopping would take the new message, and be ended with it.
  const now = engine.rooms.get()?.find((r) => r.id === roomId)
  const no = now?.stopped === undefined ? null : await hush(engine, now, 'all')
  if (no !== null) return no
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
