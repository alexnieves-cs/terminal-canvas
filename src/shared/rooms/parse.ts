import { isRecord } from '../guards'
import { parseReviewIdentity } from '../review-identity'
import { replay } from './handover'
import { placementProblem } from './moves'
import { roomLine, roomText } from './text'
import {
  ROOMS_MAX, ROOM_GOAL_MAX, ROOM_LINE_MAX, ROOM_MEMORY_MAX, ROOM_MOVES_MAX, ROOM_NAME_MAX, ROOM_PLAN_MAX, ROOM_RULES, ROOM_TEAM_MAX, ROOM_TEXT_MAX,
  type AgentId, type HandoverCheck, type HandoverEvent, type HandoverMerge, type MoveKind, type Placed, type Room, type RoomChange, type RoomHandover, type RoomMove, type RoomNote, type RoomRule, type RoomSeat, type RoomWork, type WorkRisk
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
const isId = (v: unknown): v is string => isStr(v) && v.length <= 200
const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const isWho = (v: unknown): v is 'lead' | 'you' => v === 'lead' || v === 'you'

function seat(raw: unknown): RoomSeat | null {
  if (!isRecord(raw) || !isId(raw.agentId) || !/^[tp]:./.test(raw.agentId)) return null
  return { agentId: raw.agentId, ...(isId(raw.panelId) ? { panelId: raw.panelId } : {}), ...(isId(raw.lentTo) ? { lentTo: raw.lentTo } : {}), ...(isId(raw.from) ? { from: raw.from } : {}) }
}

function work(raw: unknown): RoomWork | null {
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.itemId) || (raw.stepId !== undefined && !isId(raw.stepId))) return null
  return { id: raw.id, itemId: raw.itemId, ...(raw.stepId === undefined ? {} : { stepId: raw.stepId as string }) }
}

function note(raw: unknown): RoomNote | null {
  if (!isRecord(raw) || !isId(raw.id) || !isStr(raw.text) || !isId(raw.by) || !isTime(raw.at)) return null
  return { id: raw.id, text: roomText(raw.text, ROOM_TEXT_MAX), by: raw.by, at: raw.at }
}

function check(raw: unknown): HandoverCheck | null {
  const tested = isRecord(raw) ? parseReviewIdentity(raw.tested) : undefined
  if (!isRecord(raw) || tested === undefined || !isStr(raw.key) || !isStr(raw.command) || !Number.isInteger(raw.exitCode) || !isTime(raw.at)) return null
  return { key: raw.key, command: roomText(raw.command, ROOM_TEXT_MAX), exitCode: raw.exitCode as number, at: raw.at, tested, ...(isStr(raw.outputId) ? { outputId: raw.outputId } : {}) }
}

function merge(raw: unknown): HandoverMerge | null {
  return isRecord(raw) && isStr(raw.into) && isStr(raw.sha) && isTime(raw.at) ? { into: raw.into, sha: raw.sha, at: raw.at } : null
}

const RISKS: readonly WorkRisk[] = ['low', 'medium', 'high', 'unknown']

/** One event, whole or not at all: an event missing a field is a different event. */
export function parseHandoverEvent(raw: unknown): HandoverEvent | null {
  if (!isRecord(raw) || !isTime(raw.at)) return null
  const at = raw.at
  const agent: AgentId | undefined = isId(raw.agent) ? raw.agent : undefined
  const change = parseReviewIdentity(raw.change)
  const said = isStr(raw.said) ? { said: roomText(raw.said, ROOM_TEXT_MAX) } : {}
  switch (raw.kind) {
    case 'assigned': return agent !== undefined && isWho(raw.by) ? { kind: 'assigned', at, agent, by: raw.by } : null
    case 'built': case 'fixed': return agent !== undefined && change !== undefined ? { kind: raw.kind, at, agent, change, ...said } : null
    case 'found': {
      const c = raw.check === undefined ? undefined : check(raw.check)
      return agent !== undefined && change !== undefined && isStr(raw.finding) && c !== null ? { kind: 'found', at, agent, change, finding: roomText(raw.finding, ROOM_TEXT_MAX), ...(c === undefined ? {} : { check: c }) } : null
    }
    case 'held': {
      const checks = Array.isArray(raw.checks) ? raw.checks.map(check) : [null]
      return agent !== undefined && change !== undefined && !checks.includes(null) ? { kind: 'held', at, agent, change, checks: checks as HandoverCheck[], ...said } : null
    }
    case 'read': return agent !== undefined && change !== undefined && typeof raw.clean === 'boolean' && isStr(raw.said) ? { kind: 'read', at, agent, change, clean: raw.clean, said: roomText(raw.said, ROOM_TEXT_MAX) } : null
    case 'changed': return change !== undefined && (raw.agent === undefined || agent !== undefined) ? { kind: 'changed', at, change, ...(agent === undefined ? {} : { agent }) } : null
    case 'sent-back': return raw.by === 'you' && isStr(raw.words) ? { kind: 'sent-back', at, by: 'you', words: roomText(raw.words, ROOM_TEXT_MAX) } : null
    case 'accepted': {
      const merged = merge(raw.merged)
      if (change === undefined || merged === null) return null
      if (raw.by === 'you') return { kind: 'accepted', at, by: 'you', change, merged }
      return raw.by === 'rule' && ROOM_RULES.includes(raw.rule as RoomRule) && RISKS.includes(raw.risk as WorkRisk) ? { kind: 'accepted', at, by: 'rule', rule: raw.rule as RoomRule, risk: raw.risk as WorkRisk, change, merged } : null
    }
    case 'dropped': return isWho(raw.by) && isStr(raw.why) ? { kind: 'dropped', at, by: raw.by, why: roomLine(raw.why, ROOM_LINE_MAX) } : null
    case 'undone': return isWho(raw.by) ? { kind: 'undone', at, by: raw.by } : null
    default: return null
  }
}

const KINDS: readonly MoveKind[] = ['plan', 'unplan', 'reorder', 'hire', 'release', 'lend', 'return', 'remember', 'forget', 'goal', 'rename', 'rule']
const PARTS = { team: seat, plan: work, memory: note } as const

function roomChange(raw: unknown): RoomChange | null {
  if (!isRecord(raw) || !isId(raw.roomId)) return null
  if (raw.part === 'team' || raw.part === 'plan' || raw.part === 'memory') {
    const read = PARTS[raw.part] as (v: unknown) => RoomSeat | RoomWork | RoomNote | null
    const placed = (v: unknown): Placed<unknown> | null | undefined => {
      if (v === undefined) return undefined
      const value = isRecord(v) && Number.isInteger(v.at) && (v.at as number) >= 0 ? read(v.value) : null
      return value === null ? null : { at: (v as { at: number }).at, value }
    }
    const before = placed(raw.before), after = placed(raw.after)
    if (!isId(raw.key) || before === null || after === null || (before === undefined && after === undefined)) return null
    return { roomId: raw.roomId, part: raw.part, key: raw.key, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) } as RoomChange
  }
  if (raw.part === 'order') {
    const ids = (v: unknown): v is string[] => Array.isArray(v) && v.every(isId) && new Set(v).size === v.length
    return ids(raw.before) && ids(raw.after) && raw.before.length === raw.after.length && raw.after.every((id) => (raw.before as string[]).includes(id)) ? { roomId: raw.roomId, part: 'order', before: raw.before, after: raw.after } : null
  }
  if (typeof raw.before !== 'string' || typeof raw.after !== 'string') return null
  if (raw.part === 'rule') return ROOM_RULES.includes(raw.before as RoomRule) ? { roomId: raw.roomId, part: 'rule', before: raw.before, after: raw.after } : null
  if (raw.part === 'name') return isStr(raw.before) ? { roomId: raw.roomId, part: 'name', before: roomLine(raw.before, ROOM_NAME_MAX), after: roomLine(raw.after, ROOM_NAME_MAX) } : null
  return raw.part === 'goal' ? { roomId: raw.roomId, part: 'goal', before: roomText(raw.before, ROOM_GOAL_MAX), after: roomText(raw.after, ROOM_GOAL_MAX) } : null
}

/** Whole or not at all: half a move cannot be taken back. */
function move(raw: unknown): RoomMove | null {
  if (!isRecord(raw) || !isId(raw.id) || !KINDS.includes(raw.kind as MoveKind) || !isWho(raw.by) || !isTime(raw.at) || !Array.isArray(raw.changes)) return null
  const changes = raw.changes.map(roomChange)
  if (changes.includes(null)) return null
  const u = raw.undone
  // A mark that cannot be read still says it was taken back: undoing twice would be worse.
  const undone = u === undefined ? {} : { undone: isRecord(u) && isTime(u.at) && isWho(u.by) ? { at: u.at, by: u.by } : { at: raw.at, by: raw.by } }
  return { id: raw.id, kind: raw.kind as MoveKind, by: raw.by, ...(isStr(raw.why) ? { why: roomLine(raw.why, ROOM_LINE_MAX) } : {}), at: raw.at, changes: changes as RoomChange[], ...undone }
}

function parseOne(raw: unknown, warnings: string[]): { room: Room } | { reason: string } {
  if (!isRecord(raw)) return { reason: 'not an object' }
  if (!isId(raw.id)) return { reason: 'missing id' }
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
  const handover = (v: unknown): RoomHandover | null => {
    if (!isRecord(v) || !isId(v.workId) || !Array.isArray(v.events)) return null
    const events = v.events.map(parseHandoverEvent)
    if (events.includes(null)) return null
    const r = replay(v.workId, events as HandoverEvent[])
    return r.ok ? r.value : null
  }
  const known = ROOM_RULES.includes(raw.rule as RoomRule)
  if (!known) warnings.push(`${where}: its rule could not be read, so it asks you`)
  return {
    room: {
      id: raw.id, name: roomLine(raw.name, ROOM_NAME_MAX), goal: roomText(raw.goal, ROOM_GOAL_MAX),
      team: list('seat', raw.team, seat, (s) => s.agentId, ROOM_TEAM_MAX),
      plan: list('piece of work', raw.plan, work, (w) => w.id, ROOM_PLAN_MAX),
      handovers: list('handover', raw.handovers, handover, (h) => h.workId, Number.POSITIVE_INFINITY),
      memory: list('memory', raw.memory, note, (n) => n.id, ROOM_MEMORY_MAX),
      rule: known ? (raw.rule as RoomRule) : 'ask',
      moves: list('move', (raw.moves as unknown[]).slice(-ROOM_MOVES_MAX), move, (m) => m.id, ROOM_MOVES_MAX),
      createdAt: raw.createdAt,
      rev: Number.isInteger(raw.rev) && (raw.rev as number) >= 0 ? (raw.rev as number) : 0,
      ...(raw.reviewed === undefined ? {} : { reviewed: false as const })
    }
  }
}

/** Seats that no longer agree across rooms: a loan whose other half is gone goes home, and an agent keeps its first home. */
function settle(rooms: Room[], warnings: string[]): Room[] {
  if (placementProblem(rooms) === null) return rooms
  const homes = new Set<AgentId>()
  const panels = new Map<string, AgentId>()
  const drop = (r: Room, s: RoomSeat, why: string): false => { warnings.push(`room ${r.id}: dropped the seat of ${s.agentId}, ${why}`); return false }
  for (const r of rooms) {
    r.team = r.team.filter((s) => {
      if (s.panelId !== undefined && (panels.get(s.panelId) ?? s.agentId) !== s.agentId) return drop(r, s, 'whose conversation is another agent\'s')
      if (s.from === undefined && homes.has(s.agentId)) return drop(r, s, 'which has a home in another room')
      if (s.panelId !== undefined) panels.set(s.panelId, s.agentId)
      if (s.from === undefined) homes.add(s.agentId)
      return true
    })
  }
  const at = (id: string | undefined, agentId: AgentId): RoomSeat | undefined => rooms.find((r) => r.id === id)?.team.find((s) => s.agentId === agentId)
  for (const r of rooms) r.team = r.team.filter((s) => s.from === undefined || (s.lentTo === undefined && s.from !== r.id && at(s.from, s.agentId)?.lentTo === r.id) || drop(r, s, 'on loan from a room that did not lend it'))
  for (const r of rooms) for (const s of r.team) if (s.lentTo !== undefined && at(s.lentTo, s.agentId)?.from !== r.id) { delete s.lentTo; warnings.push(`room ${r.id}: ${s.agentId} came home, because the room it was lent to does not have it`) }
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
 * by somebody else, so it asks. Nothing starts until you have looked
 * (`startProblem`, `reviewRoom`).
 */
export function importRoom(raw: unknown, as: { id: string; at: number }): { room: Room; warnings: string[] } | { reason: string } {
  const warnings: string[] = []
  const r = parseOne(raw, warnings)
  if ('reason' in r) return r
  const { name, goal, memory } = r.room
  return { room: { id: as.id, name, goal, team: [], plan: [], handovers: [], memory, rule: 'ask', moves: [], createdAt: as.at, rev: 0, reviewed: false }, warnings }
}

/** Panels were given new ids (a restored workspace): the same agents, under the names they have now. */
export function renamePanels(rooms: readonly Room[], rename: ReadonlyMap<string, string>): Room[] {
  const agent = (id: AgentId): AgentId => (id.startsWith('p:') ? `p:${rename.get(id.slice(2)) ?? id.slice(2)}` : id)
  const walk = (v: unknown, key?: string): unknown => {
    if (Array.isArray(v)) return v.map((x) => walk(x))
    if (isRecord(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]))
    if (typeof v !== 'string') return v
    if (key === 'panelId') return rename.get(v) ?? v
    return key === 'agentId' || key === 'agent' || key === 'by' || (key === 'key' && v.startsWith('p:')) ? agent(v) : v
  }
  return walk(rooms) as Room[]
}
