import type { PanelStateWord } from '@renderer/panels/panel-state'
import { markOf, type Job, type Mark } from '@renderer/eight/palette'
import {
  busyWith, handoverState, roomPaused, standingEvents, waitingFor,
  type AgentId, type HandoverEvent, type HandoverStage, type Room, type RoomFacts, type WaitingItem
} from '@shared/rooms'

/**
 * M1101. WHAT THE FLOOR SAYS ABOUT A ROOM, worked out from what the app recorded
 * and nothing else.
 *
 * An agent's STATE is its panel's (`panel-state.ts`). Its WORK is the room's
 * record of who holds what. They are two facts and are said as two: an agent
 * that holds a task and is asleep holds a task and is asleep. Where a fact was
 * not recorded the words say so; nothing here fills a gap with a guess.
 *
 * Pure: `verify-one-floor.cjs` runs it in plain node.
 */
export interface FloorSource {
  /** The agent's name, or undefined when nobody by that id is known any more. */
  nameOf: (agentId: AgentId, panelId: string | undefined) => string | undefined
  /** Its panel's state, or undefined when it has no conversation open here. */
  stateOf: (panelId: string) => PanelStateWord | undefined
  titleOf: (itemId: string) => string | undefined
  /** The name of the room it is lent to or from. */
  roomNameOf: (roomId: string) => string | undefined
  factsOf: (room: Room) => RoomFacts
  /** The person has its controls: then nothing it asks is answered for them. */
  handsOn?: (panelId: string) => boolean
  /** You have answered this, and its agent has not heard it yet: until then `factsOf` still has it. By conversation too, because two can number their requests alike. */
  answered?: (panelId: string, requestId: string) => boolean
}

export interface FloorAgent {
  id: AgentId
  panelId?: string
  name: string
  mark: Mark
  /** The state word, from panel-state.ts. */
  word: string
  /** The task in its hands, as a phrase: `building “Refunds”`. Said alone only while it is at it: see `says`. */
  work?: string
  /** The same without the task, where there is no room for it. */
  doing?: string
  /** The task alone. */
  holds?: string
  itemId?: string
  /** It is in another room now; its outline stays so you can see who is out. */
  lentTo?: string
  /** It is on loan here. */
  from?: string
}

/** One line: who, and what. `who` is set apart so a surface can weigh it. */
export interface FloorLine { who?: string; text: string; at?: number }

export interface FloorRoom {
  id: string
  name: string
  goal: string
  agents: FloorAgent[]
  waiting: WaitingItem[]
  /** Agents whose own panel says they need you, for something the room has no record of: a terminal's question, say. */
  asking: FloorAgent[]
  /** Everything here that needs you: both of the above. */
  needs: number
  paused: boolean
  /** What waits for you first, or the last thing that happened. */
  line: FloorLine
  tasks: { accepted: number; total: number }
  /** An imported room nobody has read yet. */
  unread: boolean
}

export const UNKNOWN_AGENT = 'An agent no longer here'
export const UNKNOWN_TASK = 'a task no longer on the board'

const JOB: Partial<Record<HandoverStage, { job: Job; doing: string }>> = {
  building: { job: 'build', doing: 'building' },
  breaking: { job: 'break', doing: 'trying to break' },
  fixing: { job: 'fix', doing: 'fixing' },
  reading: { job: 'read', doing: 'reading' }
}

const quoted = (title: string | undefined): string => (title === undefined ? UNKNOWN_TASK : `“${title}”`)

export function floorAgents(room: Room, from: FloorSource): FloorAgent[] {
  return room.team.map((seat): FloorAgent => {
    const state = seat.panelId === undefined ? undefined : from.stateOf(seat.panelId)
    const itemId = seat.lentTo === undefined ? busyWith(room, seat.agentId) : undefined
    const at = itemId === undefined ? undefined : JOB[handoverState(room.handovers.find((h) => h.itemId === itemId)).stage]
    return {
      id: seat.agentId,
      ...(seat.panelId === undefined ? {} : { panelId: seat.panelId }),
      name: from.nameOf(seat.agentId, seat.panelId) ?? UNKNOWN_AGENT,
      mark: state === undefined ? 'idle' : markOf(state.tone, at?.job),
      word: state?.word ?? 'no conversation open',
      ...(itemId === undefined || at === undefined ? {} : { itemId, doing: at.doing, holds: quoted(from.titleOf(itemId)), work: `${at.doing} ${quoted(from.titleOf(itemId))}` }),
      ...(seat.lentTo === undefined ? {} : { lentTo: from.roomNameOf(seat.lentTo) ?? 'another room' }),
      ...(seat.from === undefined ? {} : { from: from.roomNameOf(seat.from) ?? 'another room' })
    }
  })
}

/**
 * What an agent is doing, in the words beside its face. It is "building X" only while its panel is at work. One that
 * holds X and is idle, or waits for you, says THAT first: the record of who holds what does not say anybody is at it.
 */
export function says(a: FloorAgent, room: 'full' | 'short' = 'full'): string {
  if (a.lentTo !== undefined) return `in ${a.lentTo}`
  if (a.work === undefined) return a.word
  if (a.mark === 'build' || a.mark === 'check') return room === 'full' ? a.work : a.doing ?? a.word
  return room === 'full' ? `${a.word}, has ${a.holds}` : a.word
}

/** What one waiting item asks of you. */
export function waitingLine(item: WaitingItem, name: (id: AgentId) => string, titleOf: FloorSource['titleOf']): FloorLine {
  switch (item.kind) {
    case 'decide': return { text: `${quoted(titleOf(item.itemId))} is finished and yours to decide`, at: item.since }
    case 'stuck': return { text: `${quoted(titleOf(item.itemId))} is stuck. ${item.why}`, at: item.since }
    case 'blocked': return { text: `${quoted(titleOf(item.itemId))} cannot go on. ${item.why}`, at: item.since }
    case 'request': return { who: name(item.agentId), text: 'asks for permission' }
    case 'question': return { who: name(item.agentId), text: 'asks you a question' }
  }
}

function eventLine(e: HandoverEvent, title: string, name: (id: AgentId) => string): FloorLine | null {
  const said = 'said' in e && e.said !== undefined && e.said !== '' ? `: ${e.said}` : ''
  switch (e.kind) {
    case 'assigned': return { who: name(e.agent), text: `was given ${title}`, at: e.at }
    case 'built': return { who: name(e.agent), text: `built ${title}${said}`, at: e.at }
    case 'fixed': return { who: name(e.agent), text: `fixed ${title}${said}`, at: e.at }
    case 'found': return { who: name(e.agent), text: `broke ${title}: ${e.findings[0] ?? 'no reason was recorded'}`, at: e.at }
    case 'held': return { who: name(e.agent), text: `could not break ${title}${said}`, at: e.at }
    case 'read': return { who: name(e.agent), text: `${e.clean ? 'read' : 'sent back'} ${title}${said}`, at: e.at }
    case 'accepted': return { text: `${title} was merged into ${e.merged.into}`, at: e.at }
    case 'sent-back': return { who: 'You', text: `sent back ${title}`, at: e.at }
    case 'blocked': return { text: `${title} cannot go on. ${e.why}`, at: e.at }
    case 'dropped': return { text: `${title} was dropped. ${e.why}`, at: e.at }
    case 'changed': return { ...(e.by === 'you' ? { who: 'You' } : e.agent === undefined ? {} : { who: name(e.agent) }), text: e.by === 'you' || e.agent !== undefined ? `changed ${title}` : `${title} was changed, and nothing recorded by whom`, at: e.at }
    case 'updated': return { text: e.conflicts.length === 0 ? `${e.from} moved on, and ${title} has it now` : `${e.from} changed a file ${title} changes too, so it goes back to its builder`, at: e.at }
    case 'undone': return null
  }
}

/** The last thing that happened here, from the handovers and the lead's moves. */
export function lastLine(room: Room, name: (id: AgentId) => string, titleOf: FloorSource['titleOf']): FloorLine {
  let best: FloorLine | null = null
  const take = (line: FloorLine | null): void => { if (line !== null && (best === null || (line.at ?? 0) >= (best.at ?? 0))) best = line }
  for (const move of room.moves) if (move.undone === undefined && move.why !== undefined) take({ who: move.by === 'lead' ? 'Lead:' : 'You:', text: move.why, at: move.at })
  // An event that was taken back did not happen.
  for (const h of room.handovers) {
    const last = standingEvents(h.events).pop()
    if (last !== undefined) take(eventLine(last, quoted(titleOf(h.itemId)), name))
  }
  return best ?? { text: room.plan.length === 0 ? 'Nothing planned yet' : 'Nothing has started yet' }
}

/** A line with nobody in front starts with a capital, whatever was put first in it. */
const sentence = (line: FloorLine): FloorLine => (line.who === undefined ? { ...line, text: line.text.charAt(0).toUpperCase() + line.text.slice(1) } : line)

export function floorRoom(room: Room, from: FloorSource): FloorRoom {
  const agents = floorAgents(room, from)
  const names = new Map(agents.map((a) => [a.id, a.name]))
  // Somebody who has since left the room still did what they did.
  const name = (id: AgentId): string => names.get(id) ?? from.nameOf(id, id.startsWith('p:') ? id.slice(2) : undefined) ?? UNKNOWN_AGENT
  const facts = from.factsOf(room), all = waitingFor(room, facts)
  // The one list of what waits: the lead's line above the prompt bar is made from it too (`one/answers/facts.ts`).
  // What an unread room says of its work is only what its file says, and the room itself waits to be looked over.
  const told = (agentId: AgentId, id: string): boolean => { const at = agents.find((a) => a.id === agentId)?.panelId; return at !== undefined && from.answered?.(at, id) === true }
  const waiting = all.filter((w) => (w.kind === 'request' ? !told(w.agentId, w.requestId) : w.kind === 'question' ? !told(w.agentId, w.questionId) : room.reviewed !== false))
  const first = waiting[0]
  // One that asked through the room is counted already, and is one thing. One just answered is nothing any more.
  const asked = new Set(all.flatMap((w) => ('agentId' in w ? [w.agentId] : [])))
  // A request that is not waiting for you is one the room's rule answers in a moment, for an agent at work here. The
  // runner answers no other: one with nothing in its hands, or in yours, really does wait.
  const answered = (a: FloorAgent): boolean => a.itemId !== undefined && facts.requests.some((r) => r.agentId === a.id) && (a.panelId === undefined || from.handsOn?.(a.panelId) !== true)
  const asking = agents.filter((a) => a.lentTo === undefined && a.mark === 'need' && !asked.has(a.id) && !answered(a))
  const line = first !== undefined ? waitingLine(first, name, from.titleOf) : asking[0] !== undefined ? { who: asking[0].name, text: asking[0].word } : lastLine(room, name, from.titleOf)
  return {
    id: room.id, name: room.name, goal: room.goal, agents, waiting, asking, needs: waiting.length + asking.length,
    paused: roomPaused(waiting),
    line: sentence(line),
    tasks: {
      accepted: room.plan.filter((w) => handoverState(room.handovers.find((h) => h.itemId === w.itemId)).stage === 'accepted').length,
      total: room.plan.length
    },
    unread: room.reviewed === false
  }
}

/** Agents at work in the app that are in no room. The floor has no card for them, and must not say nothing needs you while one does. */
export interface Outside { needs: string[] }
export const NOBODY: Outside = { needs: [] }

export function outsideRooms(rooms: readonly Room[], agents: readonly { panelId: string; name: string }[], stateOf: FloorSource['stateOf']): Outside {
  const inside = new Set(rooms.flatMap((r) => r.team.flatMap((s) => [s.agentId, ...(s.panelId === undefined ? [] : [`p:${s.panelId}`])])))
  const out: Outside = { needs: [] }
  for (const a of agents) {
    if (inside.has(`p:${a.panelId}`)) continue
    const state = stateOf(a.panelId)
    if (state === undefined) continue
    if (markOf(state.tone) === 'need') out.needs.push(a.name)
  }
  return out
}

/** How a room is read out in one breath: the plain list a screen reader gets. */
export function roomSentence(room: FloorRoom): string {
  const here = room.agents.filter((a) => a.lentTo === undefined).length
  const parts = [`${here} ${here === 1 ? 'agent' : 'agents'}`]
  if (room.unread) parts.push('nobody has looked it over yet')
  if (room.needs > 0) parts.push(`${room.needs} ${room.needs === 1 ? 'thing waits' : 'things wait'} for you`)
  if (room.paused) parts.push('nothing new starts until you answer')
  if (room.tasks.total > 0) parts.push(`${room.tasks.accepted} of ${room.tasks.total} accepted`)
  return `${room.name}: ${parts.join(', ')}`
}

export interface Crossing { agentId: AgentId; fromRoom: string; toRoom: string }

/** Who changed rooms between two looks at the floor: lent out, or gone home. */
export function crossings(before: readonly Room[] | null, after: readonly Room[]): Crossing[] {
  // The first look is not a change: everybody would fly in from nowhere.
  if (before === null) return []
  const at = (rooms: readonly Room[]): Map<AgentId, string> => new Map(rooms.flatMap((r) => r.team.filter((s) => s.lentTo === undefined).map((s) => [s.agentId, r.id])))
  const was = at(before)
  return [...at(after)].flatMap(([agentId, toRoom]) => {
    const fromRoom = was.get(agentId)
    return fromRoom === undefined || fromRoom === toRoom ? [] : [{ agentId, fromRoom, toRoom }]
  })
}
