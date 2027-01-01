import type { ReviewIdentity } from '../review-identity'
import { applyEvent, handoverBegun, handoverOpen, handoverState, type HandoverState } from './handover'
import { RULES_MAX, RULE_TEXT_MAX, ruleText, suggestionsOf } from './learned'
import { answerWork, startProblem, type AgentRequest, type WaitingItem } from './rule'
import { roomLine, roomText } from './text'
import {
  ROOM_GOAL_MAX, ROOM_LINE_MAX, ROOM_MEMORY_MAX, ROOM_MOVES_MAX, ROOM_NAME_MAX, ROOM_PASSED_MAX, ROOM_PLAN_MAX, ROOM_RULES, ROOM_TEAM_MAX, ROOM_TEXT_MAX, ROOM_YOURS_MAX, isAgentId, isRoomId, isTime,
  type AgentId, type HandoverEvent, type Placed, type Room, type RoomChange, type RoomHandover, type RoomMove, type RoomNote, type RoomPassed, type RoomResult, type RoomRule, type RoomSeat, type RoomWork, type WorkRisk
} from './types'

/**
 * M1030. EVERY CHANGE TO A ROOM IS A MOVE: who made it, why in one line, and
 * exactly how to take it back.
 *
 * `makeMove` changes the rooms and then COMPARES them with what they were;
 * the difference is the record. Nothing describes its own undo, so a new kind
 * of move cannot forget half of one.
 *
 * `undoMove` puts back what the move changed and nothing else. It works on an
 * old move too, as long as no later move that still stands touched the same
 * thing; when one has, it says so and changes nothing. Taken back newest
 * first, the rooms are exactly what they were. Out of order, a thing goes back
 * beside the neighbour it had.
 *
 * Every function takes the whole list of rooms, because lending an agent is
 * one move in two of them. An agent has one home and works in one place.
 *
 * The lead plans, hires, lends and remembers. The goal, the name and the rule
 * are yours alone: a lead that could set its own rule would have none. So is
 * everything about what the room has learned: nothing binds an agent here
 * without your yes (M1241).
 */

/** Nothing is kept until it has been scrubbed, the first goal included. */
export function newRoom(input: { id: string; name: string; goal: string; at: number }): RoomResult<Room> {
  const name = roomLine(input.name, ROOM_NAME_MAX)
  if (name === '') return no('Give the room a name')
  if (!isRoomId(input.id) || !isTime(input.at)) return no('A room needs an id and a time')
  return yes({ id: input.id, name, goal: roomText(input.goal, ROOM_GOAL_MAX), team: [], plan: [], handovers: [], memory: [], rule: 'ask', moves: [], createdAt: input.at, rev: 0 })
}

export type RoomAct =
  /** `after` names tasks already in the plan or earlier in this list. `at`: where in the order; absent is last. */
  | { kind: 'plan'; roomId: string; work: RoomWork[]; at?: number }
  | { kind: 'unplan'; roomId: string; itemId: string }
  | { kind: 'reorder'; roomId: string; order: string[] }
  | { kind: 'hire'; roomId: string; agentId: AgentId; panelId?: string }
  | { kind: 'release'; roomId: string; agentId: AgentId }
  | { kind: 'lend'; roomId: string; agentId: AgentId; to: string }
  | { kind: 'return'; roomId: string; agentId: AgentId }
  | { kind: 'remember'; roomId: string; note: RoomNote }
  | { kind: 'forget'; roomId: string; noteId: string }
  /**
   * M1241. Your yes to a rule, in your words: a suggestion (`key`), a note somebody else wrote (`noteId` names it), or
   * one of your own. With a rule that is there already, its new words.
   */
  | { kind: 'learn'; roomId: string; noteId: string; text: string; key?: string }
  /** Lend a rule to every room, or stop. */
  | { kind: 'share'; roomId: string; noteId: string; on: boolean }
  /** It has not mattered for a long time, and you want it all the same. */
  | { kind: 'keep'; roomId: string; noteId: string }
  /** Not a rule. It is not suggested again. */
  | { kind: 'pass'; roomId: string; key: string }
  /** M1243. Put panels you opened yourself in this room, out of any other; or take them out. It starts nothing, so a room nobody has looked over takes them too. */
  | { kind: 'bring'; roomId: string; panelIds: string[] }
  | { kind: 'take-out'; roomId: string; panelIds: string[] }
  | { kind: 'goal'; roomId: string; goal: string }
  | { kind: 'rename'; roomId: string; name: string }
  | { kind: 'rule'; roomId: string; rule: RoomRule }

export interface MoveStamp { id: string; at: number; by: 'lead' | 'you'; why?: string }

export const YOURS: readonly RoomAct['kind'][] = ['learn', 'share', 'keep', 'pass', 'bring', 'take-out', 'goal', 'rename', 'rule']

const yes = <T>(value: T): RoomResult<T> => ({ ok: true, value })
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })
const clone = <T>(v: T): T => structuredClone(v)

/** The agents working in this room now: its own who are not lent out, and those on loan to it. */
export function workingHere(room: Room): AgentId[] {
  return room.team.filter((s) => s.lentTo === undefined).map((s) => s.agentId)
}

/** The piece of work this agent has in its hands here, if any. */
export function busyWith(room: Room, agentId: AgentId): string | undefined {
  return room.handovers.find((h) => { const s = handoverState(h); return handoverOpen(s) && s.agent === agentId })?.itemId
}

const stateOf = (room: Room, itemId: string): HandoverState => handoverState(room.handovers.find((h) => h.itemId === itemId))

/** Started and not over. */
const underWay = (room: Room, itemId: string): boolean =>
  handoverBegun(room.handovers.find((h) => h.itemId === itemId)) && handoverOpen(stateOf(room, itemId))

/** A task that waits, by way of others in this plan, for itself. */
export function waitsForItself(plan: readonly RoomWork[]): string | undefined {
  const left = new Map(plan.map((w) => [w.itemId, w.after ?? []]))
  // Take out whatever waits for nothing that is left, until nothing moves.
  for (let before = -1; before !== left.size;) {
    before = left.size
    for (const [id, after] of [...left]) if (!after.some((x) => left.has(x))) left.delete(id)
  }
  // What is left is in a ring or waits for one: follow it round until it repeats.
  const seen = new Set<string>()
  let id: string | undefined = [...left.keys()][0]
  while (id !== undefined && !seen.has(id)) { seen.add(id); id = left.get(id)?.find((x) => left.has(x)) }
  return id
}

/** It waits for you, so the lead may not take it out of the plan either. */
const waitsForYou = (room: Room, itemId: string): boolean => { const s = stateOf(room, itemId); return handoverOpen(s) && (s.stuck || s.blocked !== undefined) }

const AN_AGENTS = 'An agent works in that one, so it is in the room already or belongs to another'

/** Out of every room, and no empty list left behind. */
const letGo = (rooms: readonly Room[], panelIds: readonly string[]): void => {
  for (const r of rooms) if (r.yours?.some((id) => panelIds.includes(id))) {
    r.yours = r.yours.filter((id) => !panelIds.includes(id))
    if (r.yours.length === 0) delete r.yours
  }
}

/** What does not fit together across all the rooms, or null: one home and one place for an agent, one plan for a task, and no two tasks that wait for each other. */
export function roomsProblem(rooms: readonly Room[]): string | null {
  const tasks = new Set<string>()
  for (const r of rooms) for (const w of r.plan) {
    if (tasks.has(w.itemId)) return 'That task is already in a plan'
    tasks.add(w.itemId)
    // Starting it clean here would forget who built it.
    const was = rooms.find((x) => x !== r && x.handovers.some((h) => h.itemId === w.itemId))
    if (was !== undefined) return `It was worked on in ${was.name}, so it is planned there`
  }
  if (rooms.some((r) => waitsForItself(r.plan) !== undefined)) return 'Then two tasks would wait for each other, and neither could start'
  const homes = new Map<AgentId, Room>()
  const panels = new Map<string, AgentId>()
  for (const r of rooms) for (const s of r.team) {
    if (r.team.filter((x) => x.agentId === s.agentId).length > 1) return 'An agent has one seat in a room'
    if (s.agentId.startsWith('p:') && s.panelId !== s.agentId.slice(2)) return 'That conversation is its panel, so it cannot be in another one'
    if (s.panelId !== undefined) {
      const other = panels.get(s.panelId)
      // Two names for one conversation would let it check its own work.
      if (other !== undefined && other !== s.agentId) return 'That conversation is already in a room under another name'
      panels.set(s.panelId, s.agentId)
    }
    if (s.from !== undefined) continue
    if (homes.has(s.agentId)) return `It already works in ${homes.get(s.agentId)?.name}`
    homes.set(s.agentId, r)
  }
  const kept = new Set<string>()
  for (const id of rooms.flatMap((r) => r.yours ?? [])) {
    if (kept.has(id)) return 'That is already in a room'
    if (panels.has(id)) return AN_AGENTS
    kept.add(id)
  }
  for (const r of rooms) for (const s of r.team) {
    if (s.from !== undefined && (s.lentTo !== undefined || rooms.find((x) => x.id === s.from)?.team.some((x) => x.agentId === s.agentId && x.lentTo === r.id) !== true)) return 'It is on loan from a room that did not lend it'
    if (s.lentTo !== undefined && rooms.find((x) => x.id === s.lentTo)?.team.some((x) => x.agentId === s.agentId && x.from === r.id) !== true) return 'It is lent to a room it is not in'
  }
  return null
}

/* ── Making one ──────────────────────────────────────────────────────────── */

const FORGOTTEN = 'The room does not remember that'
const SETTLED = 'That suggestion is not there any more'
const NOT_A_RULE = `Say the rule in one sentence of at most ${RULE_TEXT_MAX} letters, with nothing in it that cannot be seen`
const FULL = `A room keeps at most ${RULES_MAX} rules, because every agent reads them all. Remove one first`
const rulesOf = (room: Room): RoomNote[] => room.memory.filter((n) => n.by === 'you')
const passOn = (room: Room, p: RoomPassed): void => { room.passed = [...(room.passed ?? []).filter((x) => x.id !== p.id), p].slice(-ROOM_PASSED_MAX) }

/** `rooms` is a copy the caller owns; the sentence says why nothing should be kept of it. */
function act(rooms: Room[], a: RoomAct, by: 'lead' | 'you', now: number): string | null {
  const room = rooms.find((r) => r.id === a.roomId)
  if (room === undefined) return 'That room is not here'
  switch (a.kind) {
    case 'plan': {
      if (a.work.length === 0) return 'There is nothing to add'
      if (room.plan.length + a.work.length > ROOM_PLAN_MAX) return `A plan holds at most ${ROOM_PLAN_MAX} tasks`
      const known = new Set(room.plan.map((w) => w.itemId))
      for (const w of a.work) {
        if (!isRoomId(w.itemId)) return 'That is not a task'
        if ((w.after ?? []).some((x) => !known.has(x))) return 'It waits for a task that is not in the plan before it'
        known.add(w.itemId)
      }
      const at = a.at === undefined || !Number.isInteger(a.at) ? room.plan.length : Math.min(Math.max(a.at, 0), room.plan.length)
      room.plan.splice(at, 0, ...a.work.map((w) => ({ itemId: w.itemId, ...(w.after === undefined || w.after.length === 0 ? {} : { after: [...new Set(w.after)] }) })))
      return null
    }
    case 'unplan':
      if (!room.plan.some((w) => w.itemId === a.itemId)) return 'That is not in the plan'
      if (underWay(room, a.itemId)) return 'Work on it has started. Drop it first'
      if (by === 'lead' && waitsForYou(room, a.itemId)) return 'It waits for you, so only you can take it out'
      room.plan = room.plan.filter((w) => w.itemId !== a.itemId)
      return null
    case 'reorder': {
      const by = new Map(room.plan.map((w) => [w.itemId, w]))
      if (a.order.length !== by.size || new Set(a.order).size !== by.size || a.order.some((id) => !by.has(id))) return 'The plan has changed. Look at it again before you reorder it'
      if (a.order.every((id, i) => room.plan[i]?.itemId === id)) return 'It is already in that order'
      room.plan = a.order.map((id) => by.get(id) as RoomWork)
      return null
    }
    case 'hire': {
      if (!isAgentId(a.agentId)) return 'Say who to hire'
      if (room.team.some((s) => s.agentId === a.agentId)) return 'It already works here'
      if (room.team.length >= ROOM_TEAM_MAX) return `A room holds at most ${ROOM_TEAM_MAX} agents`
      const panelId = a.panelId ?? (a.agentId.startsWith('p:') ? a.agentId.slice(2) : undefined)
      if (panelId !== undefined && !isRoomId(panelId)) return 'That is not a panel'
      // Its conversation was one of yours: now it is where an agent works.
      if (panelId !== undefined) letGo(rooms, [panelId])
      room.team.push({ agentId: a.agentId, ...(panelId === undefined ? {} : { panelId }) })
      return null
    }
    case 'release': {
      const s = room.team.find((x) => x.agentId === a.agentId)
      if (s === undefined) return 'It does not work here'
      if (s.from !== undefined) return 'It is on loan here. Send it back instead'
      if (s.lentTo !== undefined) return 'It is lent to another room. Bring it back first'
      room.team = room.team.filter((x) => x !== s)
      return null
    }
    case 'lend': {
      const s = room.team.find((x) => x.agentId === a.agentId)
      const to = rooms.find((r) => r.id === a.to)
      if (s === undefined || s.from !== undefined) return 'Only the room an agent belongs to can lend it'
      if (s.lentTo !== undefined) return 'It is already lent out'
      if (to === undefined || to === room) return 'There is no other room to lend it to'
      if (to.team.length >= ROOM_TEAM_MAX) return `A room holds at most ${ROOM_TEAM_MAX} agents`
      s.lentTo = to.id
      to.team.push({ agentId: s.agentId, from: room.id, ...(s.panelId === undefined ? {} : { panelId: s.panelId }) })
      return null
    }
    case 'return': {
      // Said in either room: the one that lent it or the one that has it.
      const seat = room.team.find((x) => x.agentId === a.agentId)
      const home = seat?.from === undefined ? room : rooms.find((r) => r.id === seat.from)
      const s = home?.team.find((x) => x.agentId === a.agentId)
      const away = rooms.find((r) => r.id === s?.lentTo)
      if (s === undefined || away === undefined) return 'It is not on loan'
      delete s.lentTo
      away.team = away.team.filter((x) => x.agentId !== a.agentId)
      return null
    }
    case 'remember': {
      // A note in your name is a rule, whichever way it comes.
      const text = a.note.by === 'you' ? ruleText(a.note.text) : roomText(a.note.text, ROOM_TEXT_MAX)
      if (text === null) return NOT_A_RULE
      if (text === '') return 'There is nothing to remember'
      if (!isRoomId(a.note.id) || !isTime(a.note.at)) return 'That is not something to remember'
      // Nobody writes in your name but you.
      if (a.note.by !== by && !isAgentId(a.note.by)) return 'Say who learned that'
      if (room.memory.some((n) => n.id === a.note.id)) return 'The room already remembers that'
      if (room.memory.length >= ROOM_MEMORY_MAX) return `A room remembers at most ${ROOM_MEMORY_MAX} things. Forget one first`
      if (a.note.by === 'you' && rulesOf(room).length >= RULES_MAX) return FULL
      room.memory.push({ id: a.note.id, text, by: a.note.by, at: a.note.at })
      return null
    }
    case 'forget':
      if (!room.memory.some((n) => n.id === a.noteId)) return FORGOTTEN
      if (by === 'lead' && room.memory.some((n) => n.id === a.noteId && n.by === 'you')) return 'You wrote that, so only you can remove it'
      // What taught it is still in the record, and would suggest it again.
      for (const n of room.memory) if (n.id === a.noteId && n.taught?.itemId !== undefined) passOn(room, { id: n.taught.key, text: n.text, at: now })
      room.memory = room.memory.filter((n) => n.id !== a.noteId)
      return null
    case 'learn': {
      const text = ruleText(a.text)
      if (text === null) return NOT_A_RULE
      if (!isRoomId(a.noteId)) return 'A rule needs an id'
      const has = room.memory.find((n) => n.id === a.noteId)
      if (room.memory.some((n) => n !== has && n.by === 'you' && n.text === text)) return 'That is already a rule here'
      if (has?.by === 'you') {
        if (a.key !== undefined) return 'That is a rule already'
        if (has.text === text) return 'It already says that'
        // New words are a new start for how long nobody has needed it.
        Object.assign(has, { text, keptAt: now })
        return null
      }
      if (rulesOf(room).length >= RULES_MAX) return FULL
      if (has !== undefined) {
        has.taught ??= { key: `note/${has.id}`.slice(0, 200), by: has.by, at: has.at, words: has.text }
        Object.assign(has, { text, by: 'you', at: now })
        return null
      }
      const s = a.key === undefined ? undefined : suggestionsOf(room).find((x) => x.key === a.key)
      if (a.key !== undefined && s === undefined) return SETTLED
      if (room.memory.length >= ROOM_MEMORY_MAX) return `A room remembers at most ${ROOM_MEMORY_MAX} things. Forget one first`
      room.memory.push({ id: a.noteId, text, by: 'you', at: now, ...(s === undefined ? {} : { taught: { key: s.key, itemId: s.itemId, by: s.by, at: s.at, words: s.words } }) })
      return null
    }
    case 'share': case 'keep': {
      const n = room.memory.find((x) => x.id === a.noteId)
      if (n === undefined) return FORGOTTEN
      if (n.by !== 'you') return 'It is a note, not a rule. Make it one first'
      if (a.kind === 'keep') { if (n.keptAt === now) return 'You just said so'; n.keptAt = now; return null }
      if ((n.everywhere === true) === a.on) return a.on ? 'Every room already has it' : 'Only this room has it'
      if (!a.on) { delete n.everywhere; return null }
      if (rooms.flatMap(rulesOf).filter((x) => x.everywhere === true).length >= RULES_MAX) return `At most ${RULES_MAX} rules are lent to every room. Take one back first`
      n.everywhere = true
      return null
    }
    case 'pass': {
      const s = suggestionsOf(room).find((x) => x.key === a.key)
      if (s === undefined) return SETTLED
      passOn(room, { id: s.key, text: s.text, at: now })
      return null
    }
    case 'bring': {
      const ids = [...new Set(a.panelIds)].filter((id) => room.yours?.includes(id) !== true)
      if (!ids.every(isRoomId)) return 'That is not a panel'
      if (ids.length === 0) return a.panelIds.length === 0 ? 'There is nothing to bring' : 'It is already in this room'
      if (rooms.some((r) => r.team.some((s) => s.panelId !== undefined && ids.includes(s.panelId)))) return AN_AGENTS
      if ((room.yours?.length ?? 0) + ids.length > ROOM_YOURS_MAX) return `A room holds at most ${ROOM_YOURS_MAX} things of yours`
      letGo(rooms, ids)
      room.yours = [...(room.yours ?? []), ...ids]
      return null
    }
    case 'take-out':
      if (!a.panelIds.some((id) => room.yours?.includes(id))) return 'It is not in this room'
      letGo([room], a.panelIds)
      return null
    case 'goal': {
      const goal = roomText(a.goal, ROOM_GOAL_MAX)
      if (goal === room.goal) return 'That is already the goal'
      room.goal = goal
      return null
    }
    case 'rename': {
      const name = roomLine(a.name, ROOM_NAME_MAX)
      if (name === '') return 'Give the room a name'
      if (name === room.name) return 'It already has that name'
      room.name = name
      return null
    }
    case 'rule':
      if (!ROOM_RULES.includes(a.rule)) return 'That is not one of the three rules'
      if (a.rule === room.rule) return 'That is already the rule'
      room.rule = a.rule
      return null
  }
}

export function makeMove(rooms: readonly Room[], a: RoomAct, stamp: MoveStamp): RoomResult<Room[]> {
  if (stamp.by === 'lead' && YOURS.includes(a.kind)) return no('Only you can change that')
  const why = stamp.why === undefined ? '' : roomLine(stamp.why, ROOM_LINE_MAX)
  if (stamp.by === 'lead' && why === '') return no('The lead says why it does something')
  if (!isRoomId(stamp.id) || !isTime(stamp.at)) return no('A move needs an id and a time')
  if (rooms.some((r) => r.moves.some((m) => m.id === stamp.id))) return no('That was already done')
  const next = clone(rooms as Room[])
  const problem = act(next, a, stamp.by, stamp.at) ?? roomsProblem(next)
  if (problem !== null) return no(problem)
  const changes = rooms.flatMap((r, i) => diffRoom(r, next[i] as Room))
  const stranded = strandedBy(rooms, changes)
  if (stranded !== null) return no(stranded)
  const room = next.find((r) => r.id === a.roomId) as Room
  room.moves = [...room.moves, { id: stamp.id, kind: a.kind, by: stamp.by, ...(why === '' ? {} : { why }), at: stamp.at, seq: 1 + Math.max(0, ...rooms.flatMap((r) => r.moves.map((m) => m.seq))), changes }].slice(-ROOM_MOVES_MAX)
  return yes(next)
}

/** Nobody leaves a room, by a move or by its undo, with work in their hands. */
function strandedBy(rooms: readonly Room[], changes: readonly RoomChange[]): string | null {
  for (const c of changes) {
    if (c.part !== 'team') continue
    const room = rooms.find((r) => r.id === c.roomId)
    const seat = room?.team.find((s) => s.agentId === c.key)
    if (room !== undefined && seat !== undefined && seat.lentTo === undefined && busyWith(room, c.key) !== undefined) return `It has work in its hands in ${room.name}. Give that to somebody else first`
  }
  return null
}

/* ── The difference between two rooms, and putting it back ───────────────── */

type Keyed = { team: RoomSeat; plan: RoomWork; memory: RoomNote; passed: RoomPassed; yours: string }
export const keyOf = (part: keyof Keyed, value: unknown): string => (KEY[part] as (v: unknown) => string)(value)
/** Whether it is about a rule of yours, which only you make, change and remove. */
export const isYours = (c: RoomChange): boolean => c.part === 'memory' && [c.before, c.after].some((p) => p?.value.by === 'you')
const KEY: { [P in keyof Keyed]: (v: Keyed[P]) => string } = { team: (s) => s.agentId, plan: (w) => w.itemId, memory: (n) => n.id, passed: (p) => p.id, yours: (id) => id }

/** A seat's panel is where the agent happens to be, not part of who sits here: it moves without anybody deciding anything. */
const same = (part: keyof Keyed, a: unknown, b: unknown): boolean => {
  const plain = (v: unknown): string => JSON.stringify(v, [...new Set(Object.entries(v as object).flatMap(([k, x]) => (part === 'team' && k === 'panelId' ? [] : [k, ...(part === 'memory' && x !== null && typeof x === 'object' ? Object.keys(x) : [])])))].sort())
  return a === undefined || b === undefined ? a === b : plain(a) === plain(b)
}

function diffList<P extends keyof Keyed>(roomId: string, part: P, before: readonly Keyed[P][], after: readonly Keyed[P][]): RoomChange[] {
  const index = (xs: readonly Keyed[P][]): Map<string, Placed<Keyed[P]>> => new Map(xs.map((value, at) => {
    const prev = xs[at - 1], next = xs[at + 1]
    return [KEY[part](value), { at, ...(prev === undefined ? {} : { prev: KEY[part](prev) }), ...(next === undefined ? {} : { next: KEY[part](next) }), value: clone(value) }]
  }))
  const a = index(before), b = index(after)
  return [...new Set([...a.keys(), ...b.keys()])].flatMap((key) => {
    const x = a.get(key), y = b.get(key)
    if (x !== undefined && y !== undefined && same(part, x.value, y.value)) return []
    return [{ roomId, part, key, ...(x === undefined ? {} : { before: x }), ...(y === undefined ? {} : { after: y }) } as RoomChange]
  })
}

export function diffRoom(before: Room, after: Room): RoomChange[] {
  const roomId = before.id
  const out: RoomChange[] = [
    ...diffList(roomId, 'team', before.team, after.team),
    ...diffList(roomId, 'plan', before.plan, after.plan),
    ...diffList(roomId, 'memory', before.memory, after.memory),
    ...diffList(roomId, 'passed', before.passed ?? [], after.passed ?? []),
    ...diffList(roomId, 'yours', before.yours ?? [], after.yours ?? [])
  ]
  const was = before.plan.map((w) => w.itemId), is = after.plan.map((w) => w.itemId)
  const wasKept = was.filter((id) => is.includes(id)), isKept = is.filter((id) => was.includes(id))
  if (wasKept.some((id, i) => isKept[i] !== id)) out.push({ roomId, part: 'order', before: wasKept, after: isKept })
  for (const part of ['goal', 'name', 'rule'] as const) if (before[part] !== after[part]) out.push({ roomId, part, before: before[part], after: after[part] })
  return out
}

const CHANGED = 'It has changed since, so it cannot be put back as it was'

function putBack(room: Room, changes: readonly RoomChange[]): string | null {
  // Additions out first, then removals back in from the front, so every index means what it meant.
  const keyed = changes.filter((c): c is Extract<RoomChange, { key: string }> => 'key' in c)
  if (keyed.some((c) => c.part === 'passed')) room.passed ??= []
  if (keyed.some((c) => c.part === 'yours')) room.yours ??= []
  for (const c of keyed) {
    const list = room[c.part] as Keyed[keyof Keyed][]
    const now = list.find((v) => (KEY[c.part] as (x: unknown) => string)(v) === c.key)
    if (!same(c.part, now, c.after?.value)) return CHANGED
    if (c.after !== undefined && c.before === undefined) list.splice(list.indexOf(now as Keyed[keyof Keyed]), 1)
    else if (c.after !== undefined && c.before !== undefined) {
      const panelId = c.part === 'team' ? (now as RoomSeat).panelId : undefined
      const { panelId: _p, ...rest } = c.before.value as RoomSeat
      list[list.indexOf(now as Keyed[keyof Keyed])] = c.part === 'team' ? { ...rest, ...(panelId === undefined ? {} : { panelId }) } : clone(c.before.value)
    }
  }
  for (const c of keyed.filter((x) => x.after === undefined && x.before !== undefined).sort((a, b) => (a.before as Placed<unknown>).at - (b.before as Placed<unknown>).at)) {
    const list = room[c.part] as unknown[], was = c.before as Placed<unknown>
    const beside = (key: string | undefined): number => (key === undefined ? -1 : list.findIndex((v) => (KEY[c.part] as (x: unknown) => string)(v) === key))
    const prev = beside(was.prev), next = beside(was.next)
    list.splice(prev !== -1 ? prev + 1 : next !== -1 ? next : Math.min(was.at, list.length), 0, clone(was.value))
  }
  for (const c of changes) {
    if (c.part === 'order') {
      // Work added since keeps its place; only the pieces that were moved go back.
      const slots = room.plan.flatMap((w, i) => (c.after.includes(w.itemId) ? [i] : []))
      if (slots.length !== c.after.length || slots.some((at, i) => room.plan[at]?.itemId !== c.after[i])) return CHANGED
      const by = new Map(room.plan.map((w) => [w.itemId, w]))
      slots.forEach((at, i) => { room.plan[at] = by.get(c.before[i] as string) as RoomWork })
    } else if (c.part === 'goal' || c.part === 'name' || c.part === 'rule') {
      if (room[c.part] !== c.after) return CHANGED
      ;(room as unknown as Record<string, string>)[c.part] = c.before
    }
  }
  if (room.passed?.length === 0) delete room.passed
  if (room.yours?.length === 0) delete room.yours
  return null
}

/** Whether two moves changed the same thing. Adding to a list is not touching its order. */
const touches = (a: RoomChange, b: RoomChange): boolean => a.roomId === b.roomId && a.part === b.part && ('key' in a && 'key' in b ? a.key === b.key : true)

export function undoMove(rooms: readonly Room[], moveId: string, stamp: { at: number; by: 'lead' | 'you' }): RoomResult<Room[]> {
  const move = rooms.flatMap((r) => r.moves).find((m) => m.id === moveId)
  if (move === undefined) return no('That is too long ago to take back')
  if (move.undone !== undefined) return no('It was already taken back')
  if (stamp.by === 'lead' && move.by !== 'lead') return no('The lead only takes back its own moves')
  if (stamp.by === 'lead' && move.changes.some(isYours)) return no('It is about a rule of yours, so only you can take it back')
  const later = rooms.flatMap((r) => r.moves).filter((m) => m !== move && m.undone === undefined && m.seq >= move.seq)
  if (later.some((m) => m.changes.some((c) => move.changes.some((d) => touches(c, d))))) return no(CHANGED)
  const next = clone(rooms as Room[])
  for (const id of new Set(move.changes.map((c) => c.roomId))) {
    const room = next.find((r) => r.id === id)
    if (room === undefined) return no('A room it was about is gone')
    const why = putBack(room, move.changes.filter((c) => c.roomId === id))
    if (why !== null) return no(why)
  }
  seatWhereItIs(next, move)
  const gone = move.changes.find((c) => c.part === 'plan' && c.before === undefined && underWay(rooms.find((r) => r.id === c.roomId) as Room, c.key))
  if (gone !== undefined) return no('Work on it has started. Drop it first')
  if (stamp.by === 'lead' && move.changes.some((c) => c.part === 'plan' && c.before === undefined && waitsForYou(rooms.find((r) => r.id === c.roomId) as Room, c.key))) return no('It waits for you, so only you can take it out')
  const problem = strandedBy(rooms, move.changes) ?? roomsProblem(next) ?? capProblem(next)
  if (problem !== null) return no(problem)
  const kept = next.flatMap((r) => r.moves).find((m) => m.id === moveId) as RoomMove
  kept.undone = { at: stamp.at, by: stamp.by }
  return yes(next)
}

/** A seat put back is taken by the agent as it is now: in the panel it has moved to, or in none when somebody else has its old one. */
function seatWhereItIs(rooms: readonly Room[], move: RoomMove): void {
  const back = move.changes.filter((c) => c.part === 'team' && c.after === undefined) as Extract<RoomChange, { part: 'team' }>[]
  for (const c of back) {
    const seat = rooms.find((r) => r.id === c.roomId)?.team.find((s) => s.agentId === c.key)
    if (seat === undefined || seat.agentId.startsWith('p:')) continue
    const others = rooms.flatMap((r) => r.team).filter((s) => s !== seat)
    const self = others.find((s) => s.agentId === seat.agentId)
    if (self !== undefined ? self.panelId === undefined : others.some((s) => s.panelId === seat.panelId)) delete seat.panelId
    else if (self?.panelId !== undefined) seat.panelId = self.panelId
  }
}

const capProblem = (rooms: readonly Room[]): string | null =>
  rooms.some((r) => r.plan.length > ROOM_PLAN_MAX || r.team.length > ROOM_TEAM_MAX || r.memory.length > ROOM_MEMORY_MAX || (r.yours?.length ?? 0) > ROOM_YOURS_MAX || rulesOf(r).length > RULES_MAX) || rooms.flatMap(rulesOf).filter((n) => n.everywhere === true).length > RULES_MAX ? 'The room is full, so there is no place to put it back' : null

/** An agent's conversation moved to another panel. A fact, not a move: nothing to undo and nobody to ask why. */
export function seatPanel(rooms: readonly Room[], agentId: AgentId, panelId: string | undefined): RoomResult<Room[]> {
  if (panelId !== undefined && !isRoomId(panelId)) return no('That is not a panel')
  const next = clone(rooms as Room[])
  for (const r of next) for (const s of r.team) if (s.agentId === agentId) { if (panelId === undefined) delete s.panelId; else s.panelId = panelId }
  if (panelId !== undefined && next.some((r) => r.team.some((s) => s.panelId === panelId))) letGo(next, [panelId])
  const why = roomsProblem(next)
  return why === null ? yes(next) : no(why)
}

/**
 * The rooms without this one. Not a move: its own record goes with it, so
 * there is nothing left to take it back from. Agents on loan here go home;
 * its own team is let go wherever it is. Who built what was dropped here is
 * forgotten with it, so work to be tried again starts as a new task. Never by leaving a room out of the
 * list: the other half of a loan would then stop every move in every room.
 */
export function closeRoom(rooms: readonly Room[], roomId: string): RoomResult<Room[]> {
  const room = rooms.find((r) => r.id === roomId)
  if (room === undefined) return no('That room is not here')
  if (room.handovers.some((h) => underWay(room, h.itemId))) return no('Work here has started. Accept it or drop it first')
  const next = clone(rooms.filter((r) => r !== room) as Room[])
  for (const r of next) {
    const theirs = r.team.find((s) => s.from === roomId && busyWith(r, s.agentId) !== undefined)
    if (theirs !== undefined) return no(`One of its agents has work in its hands in ${r.name}. Give that to somebody else first`)
    r.team = r.team.filter((s) => s.from !== roomId)
    for (const s of r.team) if (s.lentTo === roomId) delete s.lentTo
  }
  return yes(next)
}

/** You looked over an imported room. The only thing that lets it start. */
export function reviewRoom(room: Room): Room {
  const { reviewed: _r, ...rest } = clone(room)
  return rest
}

/* ── The work ────────────────────────────────────────────────────────────── */

/**
 * Something happened to a piece of work in this room. `waiting` is
 * `waitingFor`'s answer: a paused room gives nobody new work, but what is
 * under way still moves. It has no default, because leaving it out would skip
 * the pause and say nothing.
 */
export function recordHandover(room: Room, itemId: string, event: HandoverEvent, waiting: readonly WaitingItem[]): RoomResult<Room> {
  if (!room.plan.some((w) => w.itemId === itemId)) return no('That is not in the plan')
  const h: RoomHandover = room.handovers.find((x) => x.itemId === itemId) ?? { itemId, events: [] }
  if (event.kind === 'assigned') {
    if (room.reviewed === false) return no('Nobody has looked this room over yet. Look it over first')
    if (room.stopped !== undefined && event.by !== 'you') return no('You stopped everybody here')
    if (!workingHere(room).includes(event.agent)) return no('It does not work in this room now')
    const has = busyWith(room, event.agent)
    if (has !== undefined && has !== itemId) return no('It already has work in its hands')
    // Only the first step is new work, and you may start it whatever is waiting.
    const why = event.by === 'you' || handoverBegun(h) ? null : startProblem(room, waiting) ?? orderProblem(room, itemId)
    if (why !== null) return no(why)
  }
  // Refused only as it is recorded, and not where a saved room is read: one from before this must not lose its history.
  if (event.kind === 'updated') {
    const s = handoverState(h)
    // Only you answer what waits for you. The branch moving on is no answer, and a rule could accept it afterwards.
    if (s.stuck || s.blocked !== undefined) return no('It is blocked, so it waits for you')
    // Files that clashed and have no name are not the same as none that did.
    if (event.conflicts.some((f) => f.trim() === '')) return no('A file that clashed has a name of only spaces. Rename it, then try again')
  }
  // The rule it was given under, even if you have changed it since, or stopped the room: `ruleAccepts` asked before the merge, and the merge has happened.
  if (event.kind === 'accepted' && event.by === 'rule' && !rulesSince(room, handoverState(h).since).includes(event.rule)) return no('This room did not have that rule once this was ready')
  // Where its team sits now is known only here; `applyEvent` knows where the work was done from.
  if (event.kind === 'held' && event.checks.some((c) => room.team.some((s) => s.panelId === c.panelId && s.agentId !== event.agent))) return no('One of those runs is another agent\'s')
  const at = 'agent' in event && event.agent !== undefined ? room.team.find((s) => s.agentId === event.agent)?.panelId : undefined
  const r = applyEvent(h, at === undefined ? event : { ...event, panelId: at } as HandoverEvent)
  if (!r.ok) return r
  const next = clone(room)
  const i = next.handovers.findIndex((x) => x.itemId === itemId)
  if (i === -1) next.handovers.push(r.value); else next.handovers[i] = r.value
  return yes(next)
}

/** Every rule the room has had since then. */
const rulesSince = (room: Room, since: number): string[] => [room.rule, ...room.moves.flatMap((m) => m.changes.flatMap((c) =>
  c.part !== 'rule' || c.roomId !== room.id ? [] : [...(m.at >= since ? [c.before, c.after] : []), ...(m.undone !== undefined && m.undone.at >= since ? [c.after] : [])]))]

/** Why this task may not start yet, or null: what it comes after is not accepted. One that left the plan is not waited for. */
export function orderProblem(room: Room, itemId: string): string | null {
  const open = (room.plan.find((w) => w.itemId === itemId)?.after ?? []).filter((x) => room.plan.some((w) => w.itemId === x) && stateOf(room, x).stage !== 'accepted')
  return open.length === 0 ? null : `It starts after ${open.length} other ${open.length === 1 ? 'task is' : 'tasks are'} accepted`
}

/**
 * Whether the room's rule accepts this piece, asked BEFORE anything is merged.
 * The answer is what the `accepted` event then carries: the rule as it stood
 * and the risk it saw, so changing the rule later rewrites no history.
 */
export function ruleAccepts(room: Room, itemId: string, requests: readonly AgentRequest[] | null): RoomResult<{ rule: RoomRule; risk: WorkRisk; change: ReviewIdentity }> {
  if (room.reviewed === false) return no('Nobody has looked this room over yet. Look it over first')
  if (room.stopped !== undefined) return no('You stopped everybody here')
  const s = stateOf(room, itemId)
  if (s.stage !== 'deciding' || s.change === undefined || !room.plan.some((w) => w.itemId === itemId)) return no('It has not been built, broken and read yet')
  if (s.blocked !== undefined) return no(s.blocked)
  const a = answerWork(room.rule, requests)
  return a.who === 'you' ? no(a.why) : yes({ rule: room.rule, risk: a.risk, change: s.change })
}
