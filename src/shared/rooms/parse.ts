import { isRecord } from '../guards'
import { replay } from './handover'
import { isYours, keyOf, YOURS, roomsProblem, waitsForItself } from './moves'
import { TOLD_MAX, ruleText } from './learned'
import { roomLine, roomText } from './text'
import {
  ROOMS_MAX, ROOM_GOAL_MAX, ROOM_LINE_MAX, ROOM_MEMORY_MAX, ROOM_MOVES_MAX, ROOM_NAME_MAX, ROOM_PASSED_MAX, ROOM_PLAN_MAX, ROOM_RULES, ROOM_TEAM_MAX, ROOM_TEXT_MAX, ROOM_YOURS_MAX, isAgentId, isRoomId, isTime,
  type AgentId, type HandoverEvent, type MoveKind, type Placed, type Room, type RoomChange, type RoomHandover, type RoomMove, type RoomNote, type RoomPassed, type RoomRule, type RoomSeat, type RoomTold, type RoomWork
} from './types'

/**
 * M1030. A room off disk, over the bridge, or out of a file somebody sent.
 *
 * Absent is every layout written before rooms and warns nothing. A room that
 * cannot be read is dropped by name and the rest are kept; inside one, a bad
 * seat, note or move costs itself. Three things are stricter, because a loose
 * reading would claim or allow something nobody did:
 *
 * - a handover is REPLAYED through `applyEvent`, so one that could not have
 *   happened is dropped whole and the work starts again;
 * - a rule that is not one of the three is *Ask me*;
 * - `reviewed` that is present at all means nobody has looked.
 *
 * Text is scrubbed again on the way in: the file may have been edited, or
 * written before a pattern was known.
 */

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const isWho = (v: unknown): v is 'lead' | 'you' => v === 'lead' || v === 'you'
const absentOrId = (v: unknown): v is string | undefined => v === undefined || isRoomId(v)

function seat(raw: unknown): RoomSeat | null {
  if (!isRecord(raw) || !isAgentId(raw.agentId) || !absentOrId(raw.panelId) || !absentOrId(raw.lentTo) || !absentOrId(raw.from)) return null
  if (raw.agentId.startsWith('p:') && raw.panelId !== raw.agentId.slice(2)) return null
  return { agentId: raw.agentId, ...(raw.panelId === undefined ? {} : { panelId: raw.panelId }), ...(raw.lentTo === undefined ? {} : { lentTo: raw.lentTo }), ...(raw.from === undefined ? {} : { from: raw.from }) }
}

function work(raw: unknown): RoomWork | null {
  if (!isRecord(raw) || !isRoomId(raw.itemId)) return null
  if (raw.after === undefined) return { itemId: raw.itemId }
  return Array.isArray(raw.after) && raw.after.length > 0 && raw.after.every(isRoomId) ? { itemId: raw.itemId, after: raw.after } : null
}

const isAuthor = (v: unknown): v is RoomNote['by'] => v === 'you' || v === 'lead' || v === 'import' || isAgentId(v)

/** What it is about a rule that cannot be read is left out, and the note stays: only "lent to every room" gives it more reach, and that takes a plain yes. */
function note(raw: unknown): RoomNote | null {
  if (!isRecord(raw) || !isRoomId(raw.id) || !isStr(raw.text) || !isTime(raw.at) || !isAuthor(raw.by)) return null
  const t = raw.taught, yours = raw.by === 'you'
  return {
    id: raw.id, text: roomText(raw.text, ROOM_TEXT_MAX), by: raw.by, at: raw.at,
    ...(yours && isRecord(t) && isRoomId(t.key) && absentOrId(t.itemId) && isAuthor(t.by) && isTime(t.at) && typeof t.words === 'string' ? { taught: { key: t.key, ...(t.itemId === undefined ? {} : { itemId: t.itemId }), by: t.by, at: t.at, words: roomText(t.words, ROOM_TEXT_MAX) } } : {}),
    ...(yours && raw.everywhere === true ? { everywhere: true as const } : {}),
    ...(yours && isTime(raw.keptAt) ? { keptAt: raw.keptAt } : {})
  }
}

function passed(raw: unknown): RoomPassed | null {
  if (!isRecord(raw) || !isRoomId(raw.id) || !isStr(raw.text) || !isTime(raw.at)) return null
  const text = ruleText(raw.text)
  return text === null ? null : { id: raw.id, text, at: raw.at }
}

const told = (raw: unknown): RoomTold | null =>
  isRecord(raw) && isRoomId(raw.noteId) && isRoomId(raw.code) && isAgentId(raw.agent) && isRoomId(raw.itemId) && isTime(raw.at) ? { noteId: raw.noteId, code: raw.code, agent: raw.agent, itemId: raw.itemId, at: raw.at } : null

const KINDS: readonly MoveKind[] = ['plan', 'unplan', 'reorder', 'hire', 'release', 'lend', 'return', 'remember', 'forget', 'learn', 'share', 'keep', 'pass', 'bring', 'take-out', 'goal', 'rename', 'rule']
/** What each kind of move may change. A stored move that changes anything else is not one this app made, and its undo could be used to change it. */
const REACH: Record<MoveKind, RoomChange['part'][]> = {
  plan: ['plan'], unplan: ['plan'], reorder: ['order'], hire: ['team', 'yours'], release: ['team'], lend: ['team'], return: ['team'],
  remember: ['memory'], forget: ['memory', 'passed'], learn: ['memory'], share: ['memory'], keep: ['memory'], pass: ['passed'], bring: ['yours'], 'take-out': ['yours'], goal: ['goal'], rename: ['name'], rule: ['rule']
}
const panel = (raw: unknown): string | null => (isRoomId(raw) ? raw : null)
const PARTS = { team: seat, plan: work, memory: note, passed, yours: panel } as const

function roomChange(raw: unknown): RoomChange | null {
  if (!isRecord(raw) || !isRoomId(raw.roomId)) return null
  if (raw.part === 'team' || raw.part === 'plan' || raw.part === 'memory' || raw.part === 'passed' || raw.part === 'yours') {
    const read = PARTS[raw.part] as (v: unknown) => RoomSeat | RoomWork | RoomNote | RoomPassed | string | null
    const placed = (v: unknown): Placed<unknown> | null | undefined => {
      if (v === undefined) return undefined
      const value = isRecord(v) && Number.isInteger(v.at) && (v.at as number) >= 0 ? read(v.value) : null
      if (value === null || !isRecord(v) || !absentOrId(v.prev) || !absentOrId(v.next)) return null
      return { at: v.at as number, ...(v.prev === undefined ? {} : { prev: v.prev }), ...(v.next === undefined ? {} : { next: v.next }), value }
    }
    const before = placed(raw.before), after = placed(raw.after)
    if (!isRoomId(raw.key) || before === null || after === null || (before === undefined && after === undefined)) return null
    // What it is filed under is what it is, or taking it back would put back something else.
    if ([before, after].some((p) => p !== undefined && keyOf(raw.part as keyof typeof PARTS, p.value) !== raw.key)) return null
    return { roomId: raw.roomId, part: raw.part, key: raw.key, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) } as RoomChange
  }
  if (raw.part === 'order') {
    const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(isRoomId) && new Set(v).size === v.length
    return ids(raw.before) && ids(raw.after) && raw.before.length === raw.after.length && raw.after.every((id) => (raw.before as string[]).includes(id)) ? { roomId: raw.roomId, part: 'order', before: raw.before, after: raw.after } : null
  }
  if (typeof raw.before !== 'string' || typeof raw.after !== 'string') return null
  if (raw.part === 'rule') return ROOM_RULES.includes(raw.before as RoomRule) && ROOM_RULES.includes(raw.after as RoomRule) ? { roomId: raw.roomId, part: 'rule', before: raw.before, after: raw.after } : null
  if (raw.part === 'name') return isStr(raw.before) ? { roomId: raw.roomId, part: 'name', before: roomLine(raw.before, ROOM_NAME_MAX), after: roomLine(raw.after, ROOM_NAME_MAX) } : null
  return raw.part === 'goal' ? { roomId: raw.roomId, part: 'goal', before: roomText(raw.before, ROOM_GOAL_MAX), after: roomText(raw.after, ROOM_GOAL_MAX) } : null
}

/** Whole or not at all: half a move cannot be taken back. */
function move(raw: unknown): RoomMove | null {
  if (!isRecord(raw) || !isRoomId(raw.id) || !KINDS.includes(raw.kind as MoveKind) || !isWho(raw.by) || !isTime(raw.at) || !Number.isInteger(raw.seq) || !Array.isArray(raw.changes)) return null
  const changes = raw.changes.map(roomChange)
  const kind = raw.kind as MoveKind
  if (changes.some((c) => c === null || !REACH[kind].includes(c.part)) || (raw.by === 'lead' && (YOURS.includes(kind) || changes.some((c) => c !== null && isYours(c))))) return null
  const u = raw.undone
  // A mark that cannot be read still says it was taken back: undoing twice would be worse.
  const undone = u === undefined ? {} : { undone: isRecord(u) && isTime(u.at) && isWho(u.by) ? { at: u.at, by: u.by } : { at: raw.at, by: raw.by } }
  return { id: raw.id, kind: raw.kind as MoveKind, by: raw.by, ...(isStr(raw.why) ? { why: roomLine(raw.why, ROOM_LINE_MAX) } : {}), at: raw.at, seq: raw.seq as number, changes: changes as RoomChange[], ...undone }
}

function parseOne(raw: unknown, warnings: string[]): { room: Room } | { reason: string } {
  if (!isRecord(raw)) return { reason: 'not an object' }
  if (!isRoomId(raw.id)) return { reason: 'missing id' }
  if (!isStr(raw.name)) return { reason: 'missing name' }
  if (typeof raw.goal !== 'string') return { reason: 'missing goal' }
  if (!isTime(raw.createdAt)) return { reason: 'missing time' }
  for (const k of ['team', 'plan', 'handovers', 'memory', 'moves'] as const) if (!Array.isArray(raw[k])) return { reason: `its ${k} is not a list` }
  const where = `room ${raw.id}`
  const list = <T>(what: string, xs: unknown, read: (v: unknown) => T | null, keyOf: (v: T) => string, max: number): T[] => {
    const seen = new Set<string>()
    const out: T[] = []
    for (const x of xs as unknown[]) {
      const v = read(x)
      if (v === null || seen.has(keyOf(v)) || out.length >= max) { warnings.push(`${where}: dropped a ${what} that could not be read`); continue }
      seen.add(keyOf(v))
      out.push(v)
    }
    return out
  }
  const some = <K extends string, T>(key: K, xs: T[]): { [P in K]?: T[] } => (xs.length === 0 ? {} : { [key]: xs } as { [P in K]?: T[] })
  // Absent is none. Anything else that is not a list is lost, and says so.
  const many = (key: 'passed' | 'told' | 'yours'): unknown[] => {
    if (raw[key] === undefined || Array.isArray(raw[key])) return (raw[key] ?? []) as unknown[]
    warnings.push(`${where}: its ${key} is not a list`)
    return []
  }
  const handover = (v: unknown): RoomHandover | null => {
    if (!isRecord(v) || !isRoomId(v.itemId) || !Array.isArray(v.events)) return null
    const r = replay(v.itemId, v.events as HandoverEvent[])
    return r.ok ? r.value : null
  }
  const known = ROOM_RULES.includes(raw.rule as RoomRule)
  if (!known) warnings.push(`${where}: its rule could not be read, so it asks you`)
  return {
    room: {
      id: raw.id, name: roomLine(raw.name, ROOM_NAME_MAX), goal: roomText(raw.goal, ROOM_GOAL_MAX),
      team: list('seat', raw.team, seat, (s) => s.agentId, ROOM_TEAM_MAX),
      plan: list('piece of work', raw.plan, work, (w) => w.itemId, ROOM_PLAN_MAX),
      handovers: list('handover', raw.handovers, handover, (h) => h.itemId, Number.POSITIVE_INFINITY),
      memory: list('memory', raw.memory, note, (n) => n.id, ROOM_MEMORY_MAX),
      rule: known ? (raw.rule as RoomRule) : 'ask',
      ...some('passed', list('suggestion you did not want', many('passed'), passed, (p) => p.id, ROOM_PASSED_MAX)),
      ...some('yours', list('thing of yours', many('yours'), panel, (id) => id, ROOM_YOURS_MAX)),
      ...some('told', list('rule given', many('told'), told, (t) => `${t.code}\n${t.agent}\n${t.itemId}`, TOLD_MAX)),
      moves: list('move', raw.moves, move, (m) => m.id, ROOM_MOVES_MAX),
      createdAt: raw.createdAt,
      rev: Number.isInteger(raw.rev) && (raw.rev as number) >= 0 ? (raw.rev as number) : 0,
      ...(raw.reviewed === undefined ? {} : { reviewed: false as const }),
      // Anything there at all means somebody stopped it: the safe reading is that it still is.
      ...(raw.stopped === undefined ? {} : { stopped: isTime(raw.stopped) ? raw.stopped : 0 })
    }
  }
}

/**
 * What no longer agrees across rooms: a loan whose other half is gone comes
 * home, an agent keeps its first home, a task its first plan and its first
 * handover, and tasks that wait for each other stop waiting. Every pass
 * only takes something away, and taking one half of a loan away can strand
 * another, so it goes round until nothing moves.
 */
function settle(rooms: Room[], warnings: string[]): Room[] {
  if (roomsProblem(rooms) === null) return rooms
  const homes = new Set<AgentId>(), tasks = new Set<string>()
  const panels = new Map<string, AgentId>()
  const drop = (r: Room, s: RoomSeat, why: string): false => { warnings.push(`room ${r.id}: dropped the seat of ${s.agentId}, ${why}`); return false }
  const worked = new Map<string, Room>()
  for (const r of rooms) r.handovers = r.handovers.filter((h) => {
    if (worked.has(h.itemId)) { warnings.push(`room ${r.id}: dropped the handover of ${h.itemId}, which was worked on in another room`); return false }
    worked.set(h.itemId, r)
    return true
  })
  for (const r of rooms) {
    r.plan = r.plan.filter((w) => {
      if ((worked.get(w.itemId) ?? r) !== r) { warnings.push(`room ${r.id}: dropped task ${w.itemId}, which was worked on in another room`); return false }
      if (tasks.has(w.itemId)) { warnings.push(`room ${r.id}: dropped task ${w.itemId}, which is in another room's plan`); return false }
      tasks.add(w.itemId)
      return true
    })
    for (let id = waitsForItself(r.plan); id !== undefined; id = waitsForItself(r.plan)) {
      r.plan = r.plan.map((w) => (w.itemId === id ? { itemId: w.itemId } : w))
      warnings.push(`room ${r.id}: task ${id} no longer waits for others, because one of them waits for it`)
    }
    r.team = r.team.filter((s) => {
      if (s.panelId !== undefined && (panels.get(s.panelId) ?? s.agentId) !== s.agentId) return drop(r, s, 'whose conversation is another agent\'s')
      if (s.from === undefined && homes.has(s.agentId)) return drop(r, s, 'which has a home in another room')
      if (s.panelId !== undefined) panels.set(s.panelId, s.agentId)
      if (s.from === undefined) homes.add(s.agentId)
      return true
    })
  }
  const kept = new Set<string>()
  for (const r of rooms) if (r.yours !== undefined) {
    r.yours = r.yours.filter((id) => {
      if (panels.has(id) || kept.has(id)) { warnings.push(`room ${r.id}: dropped panel ${id} from what is yours, because it is ${panels.has(id) ? 'where an agent works' : 'in another room'}`); return false }
      kept.add(id)
      return true
    })
    if (r.yours.length === 0) delete r.yours
  }
  const at = (id: string | undefined, agentId: AgentId): RoomSeat | undefined => rooms.find((r) => r.id === id)?.team.find((s) => s.agentId === agentId)
  for (let before = -1; before !== warnings.length;) {
    before = warnings.length
    for (const r of rooms) r.team = r.team.filter((s) => s.from === undefined || (s.lentTo === undefined && s.from !== r.id && at(s.from, s.agentId)?.lentTo === r.id) || drop(r, s, 'on loan from a room that did not lend it'))
    for (const r of rooms) for (const s of r.team) if (s.lentTo !== undefined && at(s.lentTo, s.agentId)?.from !== r.id) { delete s.lentTo; warnings.push(`room ${r.id}: ${s.agentId} came home, because the room it was lent to does not have it`) }
  }
  return rooms
}

/** Absent → undefined, and the caller writes no key. */
export function parseRooms(raw: unknown, warnings: string[]): Room[] | undefined {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) { warnings.push('replaced a rooms field that was not an array'); return [] }
  const out: Room[] = []
  raw.forEach((entry, i) => {
    const name = isRecord(entry) && isStr(entry.id) ? entry.id : `#${i}`
    const r = parseOne(entry, warnings)
    if ('reason' in r) warnings.push(`dropped room ${name}: ${r.reason}`)
    else if (out.some((x) => x.id === r.room.id)) warnings.push(`dropped room ${name}: another room has that id`)
    else if (out.length >= ROOMS_MAX) warnings.push(`dropped room ${name}: more than ${ROOMS_MAX} rooms`)
    else out.push(r.room)
  })
  return settle(out, warnings)
}

/**
 * A room that arrived from somebody else. What can be true on another machine
 * comes in: its name, its goal and what it remembers. Its tasks, agents,
 * merges and moves are about things that are not here, and its rule was given
 * by somebody else, so it asks. What it learned there is a note here, in
 * nobody's name that counts: no agent hears of it until you make it a rule. Nothing starts until you have looked
 * (`startProblem`, `reviewRoom`).
 */
export function importRoom(raw: unknown, as: { id: string; at: number }): { room: Room; warnings: string[] } | { reason: string } {
  const warnings: string[] = []
  const r = parseOne(raw, warnings)
  if ('reason' in r) return r
  const { name, goal, memory } = r.room
  return { room: { id: as.id, name, goal, team: [], plan: [], handovers: [], memory: memory.map((n, i) => ({ id: `${as.id}/${i}`, text: n.text, by: 'import' as const, at: n.at })), rule: 'ask', moves: [], createdAt: as.at, rev: 0, reviewed: false }, warnings }
}

/** Panels were given new ids (a restored workspace): the same agents, under the names they have now. `rename` must keep different panels different. */
export function renamePanels(rooms: readonly Room[], rename: (panelId: string) => string): Room[] {
  const agent = (id: AgentId): AgentId => (id.startsWith('p:') ? `p:${rename(id.slice(2))}` : id)
  const walk = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x))
    if (isRecord(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]))
    if (typeof v !== 'string') return v
    return key === 'panelId' ? rename(v) : key === 'agentId' || key === 'agent' || key === 'by' ? agent(v) : v
  }
  const change = (c: RoomChange): RoomChange => {
    if (c.part !== 'team' && c.part !== 'yours') return c
    const to = c.part === 'team' ? agent : rename
    // The name of a panel of yours is the whole value; an agent's seat was renamed inside.
    const placed = <T>(p: Placed<T>): Placed<T> => ({ ...p, ...(p.prev === undefined ? {} : { prev: to(p.prev) }), ...(p.next === undefined ? {} : { next: to(p.next) }), ...(c.part === 'yours' ? { value: rename(p.value as string) as T } : {}) })
    return { ...c, key: to(c.key), ...(c.before === undefined ? {} : { before: placed<unknown>(c.before) }), ...(c.after === undefined ? {} : { after: placed<unknown>(c.after) }) } as RoomChange
  }
  return (walk(rooms) as Room[]).map((r) => ({ ...r, ...(r.yours === undefined ? {} : { yours: r.yours.map(rename) }), moves: r.moves.map((m) => ({ ...m, changes: m.changes.map(change) })) }))
}
