import type { ReviewIdentity } from '../review-identity'
import { applyEvent, handoverOpen, handoverState, standingEvents } from './handover'
import { answerWork, startProblem, type AgentRequest, type WaitingItem } from './rule'
import { roomLine, roomText } from './text'
import {
  ROOM_GOAL_MAX, ROOM_LINE_MAX, ROOM_MEMORY_MAX, ROOM_MOVES_MAX, ROOM_NAME_MAX, ROOM_PLAN_MAX, ROOM_RULES, ROOM_TEAM_MAX, ROOM_TEXT_MAX,
  type AgentId, type HandoverEvent, type Placed, type Room, type RoomChange, type RoomHandover, type RoomMove, type RoomNote, type RoomResult, type RoomRule, type RoomSeat, type RoomWork, type WorkRisk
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
 * old move too, as long as nothing it touched has changed since; when
 * something has, it says so and changes nothing.
 *
 * Every function takes the whole list of rooms, because lending an agent is
 * one move in two of them. An agent has one home and works in one place.
 *
 * The lead plans, hires, lends and remembers. The goal, the name and the rule
 * are yours alone: a lead that could set its own rule would have none.
 */

export type RoomAct =
  | { kind: 'plan'; roomId: string; work: RoomWork[]; /** Where in the order; absent is last. */ at?: number }
  | { kind: 'unplan'; roomId: string; workId: string }
  | { kind: 'reorder'; roomId: string; order: string[] }
  | { kind: 'hire'; roomId: string; agentId: AgentId; panelId?: string }
  | { kind: 'release'; roomId: string; agentId: AgentId }
  | { kind: 'lend'; roomId: string; agentId: AgentId; to: string }
  | { kind: 'return'; roomId: string; agentId: AgentId }
  | { kind: 'remember'; roomId: string; note: RoomNote }
  | { kind: 'forget'; roomId: string; noteId: string }
  | { kind: 'goal'; roomId: string; goal: string }
  | { kind: 'rename'; roomId: string; name: string }
  | { kind: 'rule'; roomId: string; rule: RoomRule }

export interface MoveStamp { id: string; at: number; by: 'lead' | 'you'; why?: string }

const YOURS: readonly RoomAct['kind'][] = ['goal', 'rename', 'rule']

const yes = <T>(value: T): RoomResult<T> => ({ ok: true, value })
const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })
const clone = <T>(v: T): T => structuredClone(v)

/** The agents working in this room now: its own who are not lent out, and those on loan to it. */
export function workingHere(room: Room): AgentId[] {
  return room.team.filter((s) => s.lentTo === undefined).map((s) => s.agentId)
}

/** The piece of work this agent has in its hands here, if any. */
export function busyWith(room: Room, agentId: AgentId): string | undefined {
  return room.handovers.find((h) => { const s = handoverState(h); return handoverOpen(s) && s.agent === agentId })?.workId
}

/** Started and not over. */
const underWay = (room: Room, workId: string): boolean => {
  const h = room.handovers.find((x) => x.workId === workId)
  return h !== undefined && standingEvents(h.events).length > 0 && handoverOpen(handoverState(h))
}

/** What is wrong with where people are, across all the rooms, or null. */
export function placementProblem(rooms: readonly Room[]): string | null {
  const homes = new Map<AgentId, Room>()
  const panels = new Map<string, AgentId>()
  for (const r of rooms) for (const s of r.team) {
    if (r.team.filter((x) => x.agentId === s.agentId).length > 1) return 'An agent has one seat in a room'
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
  for (const r of rooms) for (const s of r.team) {
    if (s.from !== undefined && (s.lentTo !== undefined || rooms.find((x) => x.id === s.from)?.team.some((x) => x.agentId === s.agentId && x.lentTo === r.id) !== true)) return 'It is on loan from a room that did not lend it'
    if (s.lentTo !== undefined && rooms.find((x) => x.id === s.lentTo)?.team.some((x) => x.agentId === s.agentId && x.from === r.id) !== true) return 'It is lent to a room it is not in'
  }
  return null
}

/* ── Making one ──────────────────────────────────────────────────────────── */

/** `rooms` is a copy the caller owns; the sentence says why nothing should be kept of it. */
function act(rooms: Room[], a: RoomAct): string | null {
  const room = rooms.find((r) => r.id === a.roomId)
  if (room === undefined) return 'That room is not here'
  switch (a.kind) {
    case 'plan': {
      if (a.work.length === 0) return 'There is nothing to add'
      if (room.plan.length + a.work.length > ROOM_PLAN_MAX) return `A plan holds at most ${ROOM_PLAN_MAX} pieces of work`
      const ids = new Set(room.plan.map((w) => w.id))
      for (const w of a.work) {
        if (w.id === '' || w.itemId === '' || ids.has(w.id)) return 'That is already in the plan'
        ids.add(w.id)
      }
      room.plan.splice(a.at ?? room.plan.length, 0, ...a.work.map((w) => ({ id: w.id, itemId: w.itemId, ...(w.stepId === undefined ? {} : { stepId: w.stepId }) })))
      return null
    }
    case 'unplan':
      if (!room.plan.some((w) => w.id === a.workId)) return 'That is not in the plan'
      if (underWay(room, a.workId)) return 'Work on it has started. Drop it first'
      room.plan = room.plan.filter((w) => w.id !== a.workId)
      return null
    case 'reorder': {
      const by = new Map(room.plan.map((w) => [w.id, w]))
      if (a.order.length !== by.size || new Set(a.order).size !== by.size || a.order.some((id) => !by.has(id))) return 'The plan has changed. Look at it again before you reorder it'
      if (a.order.every((id, i) => room.plan[i]?.id === id)) return 'It is already in that order'
      room.plan = a.order.map((id) => by.get(id) as RoomWork)
      return null
    }
    case 'hire':
      if (a.agentId === '') return 'Say who to hire'
      if (room.team.some((s) => s.agentId === a.agentId)) return 'It already works here'
      if (room.team.length >= ROOM_TEAM_MAX) return `A room holds at most ${ROOM_TEAM_MAX} agents`
      room.team.push({ agentId: a.agentId, ...(a.panelId === undefined ? {} : { panelId: a.panelId }) })
      return null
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
      const text = roomText(a.note.text, ROOM_TEXT_MAX)
      if (text === '') return 'There is nothing to remember'
      if (a.note.id === '' || room.memory.some((n) => n.id === a.note.id)) return 'The room already remembers that'
      if (room.memory.length >= ROOM_MEMORY_MAX) return `A room remembers at most ${ROOM_MEMORY_MAX} things. Forget one first`
      room.memory.push({ id: a.note.id, text, by: a.note.by, at: a.note.at })
      return null
    }
    case 'forget':
      if (!room.memory.some((n) => n.id === a.noteId)) return 'The room does not remember that'
      room.memory = room.memory.filter((n) => n.id !== a.noteId)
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
  if (stamp.id === '' || rooms.some((r) => r.moves.some((m) => m.id === stamp.id))) return no('That was already done')
  const next = clone(rooms as Room[])
  const problem = act(next, a) ?? placementProblem(next)
  if (problem !== null) return no(problem)
  const changes = rooms.flatMap((r, i) => diffRoom(r, next[i] as Room))
  const stranded = strandedBy(rooms, changes)
  if (stranded !== null) return no(stranded)
  const room = next.find((r) => r.id === a.roomId) as Room
  room.moves = [...room.moves, { id: stamp.id, kind: a.kind, by: stamp.by, ...(why === '' ? {} : { why }), at: stamp.at, changes }].slice(-ROOM_MOVES_MAX)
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

type Keyed = { team: RoomSeat; plan: RoomWork; memory: RoomNote }
const KEY: { [P in keyof Keyed]: (v: Keyed[P]) => string } = { team: (s) => s.agentId, plan: (w) => w.id, memory: (n) => n.id }

/** A seat's panel is where the agent happens to be, not part of who sits here: it moves without anybody deciding anything. */
const same = (part: keyof Keyed, a: unknown, b: unknown): boolean => {
  const plain = (v: unknown): string => JSON.stringify(v, Object.keys(v as object).filter((k) => !(part === 'team' && k === 'panelId')).sort())
  return a === undefined || b === undefined ? a === b : plain(a) === plain(b)
}

function diffList<P extends keyof Keyed>(roomId: string, part: P, before: readonly Keyed[P][], after: readonly Keyed[P][]): RoomChange[] {
  const index = (xs: readonly Keyed[P][]): Map<string, Placed<Keyed[P]>> => new Map(xs.map((value, at) => [KEY[part](value), { at, value: clone(value) }]))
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
    ...diffList(roomId, 'memory', before.memory, after.memory)
  ]
  const was = before.plan.map((w) => w.id), is = after.plan.map((w) => w.id)
  const wasKept = was.filter((id) => is.includes(id)), isKept = is.filter((id) => was.includes(id))
  if (wasKept.some((id, i) => isKept[i] !== id)) out.push({ roomId, part: 'order', before: wasKept, after: isKept })
  for (const part of ['goal', 'name', 'rule'] as const) if (before[part] !== after[part]) out.push({ roomId, part, before: before[part], after: after[part] })
  return out
}

const CHANGED = 'It has changed since, so it cannot be put back as it was'

function putBack(room: Room, changes: readonly RoomChange[]): string | null {
  // Additions out first, then removals back in from the front, so every index means what it meant.
  const keyed = changes.filter((c): c is Extract<RoomChange, { key: string }> => 'key' in c)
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
    (room[c.part] as unknown[]).splice(Math.min((c.before as Placed<unknown>).at, room[c.part].length), 0, clone((c.before as Placed<unknown>).value))
  }
  for (const c of changes) {
    if (c.part === 'order') {
      // Work added since keeps its place; only the pieces that were moved go back.
      const slots = room.plan.flatMap((w, i) => (c.after.includes(w.id) ? [i] : []))
      if (slots.length !== c.after.length || slots.some((at, i) => room.plan[at]?.id !== c.after[i])) return CHANGED
      const by = new Map(room.plan.map((w) => [w.id, w]))
      slots.forEach((at, i) => { room.plan[at] = by.get(c.before[i] as string) as RoomWork })
    } else if (c.part === 'goal' || c.part === 'name' || c.part === 'rule') {
      if (room[c.part] !== c.after) return CHANGED
      ;(room as unknown as Record<string, string>)[c.part] = c.before
    }
  }
  return null
}

export function undoMove(rooms: readonly Room[], moveId: string, stamp: { at: number; by: 'lead' | 'you' }): RoomResult<Room[]> {
  const move = rooms.flatMap((r) => r.moves).find((m) => m.id === moveId)
  if (move === undefined) return no('That is too long ago to take back')
  if (move.undone !== undefined) return no('It was already taken back')
  if (stamp.by === 'lead' && move.by !== 'lead') return no('The lead only takes back its own moves')
  const next = clone(rooms as Room[])
  for (const id of new Set(move.changes.map((c) => c.roomId))) {
    const room = next.find((r) => r.id === id)
    if (room === undefined) return no('A room it was about is gone')
    const why = putBack(room, move.changes.filter((c) => c.roomId === id))
    if (why !== null) return no(why)
  }
  const gone = move.changes.find((c) => c.part === 'plan' && c.before === undefined && underWay(rooms.find((r) => r.id === c.roomId) as Room, c.key))
  if (gone !== undefined) return no('Work on it has started. Drop it first')
  const problem = strandedBy(rooms, move.changes) ?? placementProblem(next) ?? capProblem(next)
  if (problem !== null) return no(problem)
  const kept = next.flatMap((r) => r.moves).find((m) => m.id === moveId) as RoomMove
  kept.undone = { at: stamp.at, by: stamp.by }
  return yes(next)
}

const capProblem = (rooms: readonly Room[]): string | null =>
  rooms.some((r) => r.plan.length > ROOM_PLAN_MAX || r.team.length > ROOM_TEAM_MAX || r.memory.length > ROOM_MEMORY_MAX) ? 'The room is full, so there is no place to put it back' : null

/** An agent's conversation moved to another panel. A fact, not a move: nothing to undo and nobody to ask why. */
export function seatPanel(rooms: readonly Room[], agentId: AgentId, panelId: string | undefined): RoomResult<Room[]> {
  const next = clone(rooms as Room[])
  for (const r of next) for (const s of r.team) if (s.agentId === agentId) { if (panelId === undefined) delete s.panelId; else s.panelId = panelId }
  const why = placementProblem(next)
  return why === null ? yes(next) : no(why)
}

/** You looked over an imported room. The only thing that lets it start. */
export function reviewRoom(room: Room): Room {
  const { reviewed: _r, ...rest } = clone(room)
  return rest
}

/* ── The work ────────────────────────────────────────────────────────────── */

const scrubbed = (e: HandoverEvent): HandoverEvent => {
  const text = <K extends string>(k: K, v: string | undefined): object => (v === undefined ? {} : { [k]: roomText(v, ROOM_TEXT_MAX) })
  switch (e.kind) {
    case 'built': case 'fixed': return { ...e, ...text('said', e.said) }
    case 'held': return { ...e, ...text('said', e.said), checks: e.checks.map((c) => ({ ...c, command: roomText(c.command, ROOM_TEXT_MAX) })) }
    case 'found': return { ...e, finding: roomText(e.finding, ROOM_TEXT_MAX), ...(e.check === undefined ? {} : { check: { ...e.check, command: roomText(e.check.command, ROOM_TEXT_MAX) } }) }
    case 'read': return { ...e, said: roomText(e.said, ROOM_TEXT_MAX) }
    case 'sent-back': return { ...e, words: roomText(e.words, ROOM_TEXT_MAX) }
    case 'dropped': return { ...e, why: roomLine(e.why, ROOM_LINE_MAX) }
    default: return e
  }
}

/**
 * Something happened to a piece of work in this room. `waiting` is
 * `waitingFor`'s answer: a paused room gives nobody new work, but what is
 * under way still moves.
 */
export function recordHandover(room: Room, workId: string, event: HandoverEvent, waiting: readonly WaitingItem[] = []): RoomResult<Room> {
  if (!room.plan.some((w) => w.id === workId)) return no('That is not in the plan')
  const h: RoomHandover = room.handovers.find((x) => x.workId === workId) ?? { workId, events: [] }
  if (event.kind === 'assigned') {
    if (!workingHere(room).includes(event.agent)) return no('It does not work in this room now')
    const has = busyWith(room, event.agent)
    if (has !== undefined && has !== workId) return no('It already has work in its hands')
    // Only the first step is new work. You may start it even in a paused room; an unread import starts nothing.
    const why = room.reviewed === false ? startProblem(room, []) : event.by === 'lead' && standingEvents(h.events).length === 0 ? startProblem(room, waiting) : null
    if (why !== null) return no(why)
  }
  const r = applyEvent(h, scrubbed(clone(event)))
  if (!r.ok) return r
  const next = clone(room)
  const at = next.handovers.findIndex((x) => x.workId === workId)
  if (at === -1) next.handovers.push(r.value); else next.handovers[at] = r.value
  return yes(next)
}

/**
 * Whether the room's rule accepts this piece, asked BEFORE anything is merged.
 * The answer is what the `accepted` event then carries: the rule as it stood
 * and the risk it saw, so changing the rule later rewrites no history.
 */
export function ruleAccepts(room: Room, workId: string, requests: readonly AgentRequest[] | null): RoomResult<{ rule: RoomRule; risk: WorkRisk; change: ReviewIdentity }> {
  if (room.reviewed === false) return no('This room came from somewhere else. Look it over first')
  const h = room.handovers.find((x) => x.workId === workId)
  const s = h === undefined ? undefined : handoverState(h)
  if (s?.stage !== 'deciding' || s.change === undefined) return no('It has not been built, broken and read yet')
  const a = answerWork(room.rule, requests)
  return a.who === 'you' ? no(a.why) : yes({ rule: room.rule, risk: a.risk, change: s.change })
}
