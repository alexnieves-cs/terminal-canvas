import {
  busyWith, handoverBegun, handoverOpen, handoverState, makeMove, orderProblem, ROOM_TEAM_MAX, standingEvents, startProblem, whoCouldTake, workingHere,
  type AgentId, type HandoverStage, type HandoverState, type Room, type RoomMove, type RoomWork, type WaitingItem
} from '../rooms'
import { TEAMMATES_MAX, type PersistedTeammate } from '../teammates'
import { freeHands, freshName, newTeammate, growCap, type LeadHand, type LeadMove } from './open'

/**
 * M1130. THE LEAD LOOKS AT THE ROOMS AND DOES ONE THING, or nothing.
 *
 * One move a look, because the next one depends on how the rooms are after it.
 * Whoever keeps the lead looks again when something has changed.
 *
 * What keeps it from being a nuisance, and from going round in circles:
 *
 * - **A move's id is the situation it answers.** `lead/hire/<task>/read/2` is
 *   made once, in this window or any other, before or after a restart.
 * - **A move you undid stays undone.** The lead does not do the same thing
 *   again under a new name: after you take back somebody it hired, it hires
 *   nobody for that room until you have, and it lends nobody else for that
 *   task. It says what is missing instead. (It knows this from the room's own
 *   record, which keeps the last `ROOM_MOVES_MAX` moves.)
 * - **It takes back only its own.** An agent you lent stays where you put it.
 * - **What waits for you waits for you.** A piece that came back broken three
 *   times is yours to restart. The lead makes that easy: it writes down what
 *   keeps going wrong, and has somebody ready who has not seen the piece.
 */

export interface LeadFacts {
  /** `waitingFor` this room. */
  waiting: (room: Room) => readonly WaitingItem[]
  /** The task's title and checks. Undefined: it is gone, or not read yet, so nothing is decided about it. */
  task: (itemId: string) => { title: string; checks: readonly string[] } | undefined
  /** Every teammate, and whether it may work where this room works. */
  roster: (room: Room) => readonly LeadHand[]
  /** The folder this room works in. Undefined: nobody new can be made for it. */
  folder: (room: Room) => string | undefined
  /** The room's runner would give it work: `takesWork`. */
  takes: (agent: AgentId) => boolean
  /** An agent is in the middle of a turn, for whatever reason, so it is not idle. */
  working: (agent: AgentId) => boolean
  nameOf: (agent: AgentId) => string
  /** `agents.maxConcurrent`. 0 is no limit. */
  limit: number
}

/** What only the person can put right. Nothing is stopped for it that could go on. */
export type LeadAsk =
  /** The task names no check, so it can never pass the breaking step. */
  | { kind: 'check'; roomId: string; itemId: string; say: string }
  /** Nobody here may take the next step, and the lead may not bring anybody. */
  | { kind: 'hands'; roomId: string; itemId: string; say: string }
  /** It waits for a task that was dropped. */
  | { kind: 'dropped'; roomId: string; itemId: string; say: string }

export interface LeadLook {
  move?: LeadMove
  /** Save this teammate before making the move: it is who is hired. */
  teammate?: PersistedTeammate
  asks: LeadAsk[]
}

type Step = 'build' | 'break' | 'read'
const STEP: Partial<Record<HandoverStage, Step>> = { building: 'build', fixing: 'build', breaking: 'break', reading: 'read' }
/** What the agent would do, in the reason the person reads. */
const VERB: Partial<Record<HandoverStage, string>> = { building: 'build', fixing: 'fix', breaking: 'try to break', reading: 'read' }

interface Piece { room: Room; work: RoomWork; state: HandoverState; title: string; checks: readonly string[] }

const clip = (s: string, max: number): string => { const c = [...s]; return c.length > max ? `${c.slice(0, max - 1).join('').trimEnd()}…` : s }
const said = (title: string): string => `“${clip(title, 60)}”`
/** Each part is kept short on its own, so that what an id starts with can still be looked for. */
const part = (p: string | number): string => {
  const s = String(p)
  if (s.length <= 60) return s
  let h = 5381
  for (let i = 0; i < s.length; i += 1) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0
  return `${s.slice(0, 48)}~${h.toString(36)}`
}
const idOf = (...parts: (string | number)[]): string => ['lead', ...parts.map(part)].join('/')

/** What the lead would do, best first, and what it cannot. */
type Thought = { move: LeadMove; teammate?: PersistedTeammate } | { ask: LeadAsk }

export function look(rooms: readonly Room[], facts: LeadFacts): LeadLook {
  const asks: LeadAsk[] = []
  let first: Omit<LeadLook, 'asks'> | undefined
  for (const t of think(rooms, facts)) {
    if ('ask' in t) asks.push(t.ask)
    // One the rooms would refuse is passed over: returned, it would be tried for ever and hide every other.
    else if (first === undefined && makeMove(rooms, t.move.act, { id: t.move.id, at: 0, by: 'lead', why: t.move.why }).ok) first = t
  }
  return { ...first, asks }
}

function* think(rooms: readonly Room[], facts: LeadFacts): Generator<Thought> {
  const moves = rooms.flatMap((r) => r.moves)
  const made = (id: string): boolean => moves.some((m) => m.id === id)
  const undid = (is: (m: RoomMove) => boolean): boolean => moves.some((m) => m.by === 'lead' && m.undone?.by === 'you' && is(m))
  const undidLike = (prefix: string): boolean => undid((m) => m.id.startsWith(prefix))
  // A room you stopped is left as it is until you say go on: this brings nobody in, lends nobody out and sends nobody back.
  const pieces = new Map(rooms.map((r) => [r.id, r.reviewed === false || r.stopped !== undefined ? [] : r.plan.flatMap((work): Piece[] => {
    const t = facts.task(work.itemId)
    return t === undefined ? [] : [{ room: r, work, state: stateOf(r, work.itemId), title: t.title, checks: t.checks }]
  })]))
  const all = [...pieces.values()].flat()
  const about = (p: Piece): { roomId: string; itemId: string } => ({ roomId: p.room.id, itemId: p.work.itemId })
  /** Without a check it stops at the breaking step whoever has it, so nobody is brought in for that. */
  const wanting = all.filter((p) => needsHands(p, facts) && !(p.checks.length === 0 && p.state.stage === 'breaking'))

  // 1. What waits for the person: say it, and write down what went wrong for whoever takes it next.
  for (const p of all) {
    if (!handoverOpen(p.state)) continue
    if (p.checks.length === 0) yield { ask: { kind: 'check', ...about(p), say: `Nothing shows whether ${said(p.title)} works. Name a command that fails when it is wrong` } }
    if (!p.state.stuck || undidLike(idOf('note', p.work.itemId, ''))) continue
    const text = whatWentWrong(p)
    // A full memory is not worth forgetting something for.
    if (text === '' || p.room.memory.length >= MEMORY_ROOM) continue
    const id = idOf('note', p.work.itemId, p.state.since)
    yield { move: { id, why: `${said(p.title)} came back broken ${p.state.rounds} times, so the room now keeps what went wrong`, act: { kind: 'remember', roomId: p.room.id, note: { id, by: 'lead', at: p.state.since, text } } } }
  }

  // 2. A piece that nobody here may take: its own agents come home, then a loan, then somebody new.
  for (const p of wanting) {
    // Whoever built it three times is not a fresh pair of eyes.
    const may = (a: AgentId): boolean => whoCouldTake(p.state, [a]).length > 0 && !(p.state.stuck && p.state.builders.includes(a))
    const here = takers(p.room, facts)
    if (here.some(may)) continue
    const because = p.state.stuck
      ? `${said(p.title)} came back broken ${p.state.rounds} times`
      : `Nobody here may ${VERB[p.state.stage]} ${said(p.title)}: ${here.length > 0 ? 'they have all had a part in it' : workingHere(p.room).length === 0 ? 'the room is empty' : 'nobody in it can be given work'}`
    const out = p.room.team.find((s) => s.lentTo !== undefined && rooms.find((r) => r.id === s.lentTo)?.stopped === undefined && facts.takes(s.agentId) && may(s.agentId) && free(rooms, s.agentId, facts) && lentByLead(moves, s.agentId) && !undidLike(idOf('return', s.agentId, p.room.id, '')))
    if (out !== undefined) {
      yield { move: { id: nth(moves, idOf('return', out.agentId, p.room.id, '')), why: `${because}, so ${facts.nameOf(out.agentId)} comes back`, act: { kind: 'return', roomId: p.room.id, agentId: out.agentId } } }
      continue
    }
    // No seat for a loan either: the rooms would refuse it, and nobody would hear of that.
    const full = p.room.team.length >= ROOM_TEAM_MAX
    const lender = full ? undefined : lenders(rooms, wanting, p, facts, may).find((l) => canLend(moves, undid, l, p))
    if (lender !== undefined) {
      yield { move: lend(lender, p, `${because}, and ${facts.nameOf(lender.agent)} has nothing to do in ${clip(lender.from.name, 40)}`) }
      continue
    }
    const step = STEP[p.state.stage] as Step
    const id = idOf('hire', p.work.itemId, step, new Set([...p.state.builders, ...p.state.breakers, ...p.state.readers]).size)
    const roster = facts.roster(p.room)
    const known = freeHands(rooms, roster).find((h) => may(`t:${h.teammateId}`))
    const folder = facts.folder(p.room)
    const cannot = full ? `The room holds ${ROOM_TEAM_MAX} agents, the most it can, so take somebody out first`
      : tookBackHire(p.room) || undidLike(idOf('hire', p.work.itemId, step, '')) || undidLend(undid, p) ? 'You took back the last one I brought in, so bring in whoever you like'
      : made(id) ? 'The one I brought in is not here any more, so bring in whoever you like'
        : here.length >= growCap(facts.limit) ? `The room already has ${here.length} agents, which is the most it may have`
          : known !== undefined ? null
            : folder === undefined ? 'I do not know which folder this room works in'
              : roster.length >= TEAMMATES_MAX ? `There are already ${roster.length} agent profiles, the most there can be` : null
    if (cannot !== null) { yield { ask: { kind: 'hands', ...about(p), say: `${because}. ${cannot}` } }; continue }
    const teammate = known === undefined ? newTeammate(id.replace(/[^\w-]+/g, '-'), freshName(roster.map((h) => h.name)), folder as string) : undefined
    const who = known ?? { teammateId: (teammate as PersistedTeammate).id, name: (teammate as PersistedTeammate).name }
    yield {
      ...(teammate === undefined ? {} : { teammate }),
      move: { id, why: p.state.stuck ? `${because}, so ${who.name} joins with fresh eyes, ready when you say go on` : `${because}, so ${who.name} joins`, act: { kind: 'hire', roomId: p.room.id, agentId: `t:${who.teammateId}` } }
    }
  }

  // 3. A loan that is over: nothing is left to do there, or its own room is short.
  for (const r of rooms) for (const s of r.team) {
    const home = rooms.find((x) => x.id === s.from)
    if (home === undefined || home.stopped !== undefined || r.stopped !== undefined || !free(rooms, s.agentId, facts) || !lentByLead(moves, s.agentId)) continue
    const prefix = idOf('return', s.agentId, home.id, '')
    // A piece that is not over may come back to anybody who had it, so the loan lasts as long as the work.
    const useHere = r.plan.some((w) => handoverOpen(stateOf(r, w.itemId)))
    const useHome = wanting.some((p) => p.room === home && !p.state.stuck && whoCouldTake(p.state, [s.agentId]).length > 0 && !handsFree(rooms, p, facts))
    if ((useHere && !useHome) || undidLike(prefix)) continue
    const name = facts.nameOf(s.agentId)
    yield { move: { id: nth(moves, prefix), why: useHome ? `${clip(home.name, 40)} needs ${name} again` : `There is nothing left for ${name} to do here`, act: { kind: 'return', roomId: r.id, agentId: s.agentId } } }
  }

  // 4. Work that waits for somebody free, while somebody in another room is idle.
  for (const p of wanting) {
    if (p.state.stuck || handsFree(rooms, p, facts)) continue
    const lender = lenders(rooms, wanting, p, facts, (a) => whoCouldTake(p.state, [a]).length > 0).find((l) => canLend(moves, undid, l, p))
    if (lender !== undefined) yield { move: lend(lender, p, `${facts.nameOf(lender.agent)} has nothing to do in ${clip(lender.from.name, 40)}, and ${said(p.title)} waits for somebody free`) }
  }

  // 5. A task that waits for one that was dropped would wait for ever. But the
  // dropped one may have been waiting too, and what it waited for may be in the
  // same files: it is let go only when the dropped one could have started.
  const settled = (p: Piece): boolean => (p.work.after ?? []).every((x) => {
    const w = p.room.plan.find((y) => y.itemId === x)
    if (w === undefined) return true
    const stage = stateOf(p.room, x).stage
    return stage === 'accepted' || (stage === 'dropped' && settled({ ...p, work: w }))
  })
  for (const p of all) {
    if (p.state.stage !== 'dropped' || !settled(p)) continue
    const behind = all.find((x) => x.room === p.room && x.work.after?.includes(p.work.itemId) === true && handoverOpen(x.state) && !handoverBegun(handoverOf(x.room, x.work.itemId)))
    if (behind === undefined) continue
    const prefix = idOf('unplan', p.work.itemId, '')
    // In a room that asks, whether it still makes sense without the other is the person's to say.
    if (p.room.rule === 'ask' || undidLike(prefix)) yield { ask: { kind: 'dropped', ...about(behind), say: `${said(behind.title)} waits for ${said(p.title)}, which was dropped. Take that out of the plan to let it start` } }
    else yield { move: { id: nth(moves, prefix), why: `${said(p.title)} was dropped, so ${said(behind.title)} no longer waits for it`, act: { kind: 'unplan', roomId: p.room.id, itemId: p.work.itemId } } }
  }
}

/** `ROOM_MEMORY_MAX`, less a few that stay free for the person. */
const MEMORY_ROOM = 95

const handoverOf = (room: Room, itemId: string): Room['handovers'][number] | undefined => room.handovers.find((h) => h.itemId === itemId)
const stateOf = (room: Room, itemId: string): HandoverState => handoverState(handoverOf(room, itemId))

/** Open, in nobody's hands, and allowed to be given to somebody now; or stuck, and soon to be given by the person. */
function needsHands(p: Piece, facts: LeadFacts): boolean {
  if (p.state.agent !== undefined || STEP[p.state.stage] === undefined || p.state.blocked !== undefined) return false
  return p.state.stuck || handoverBegun(handoverOf(p.room, p.work.itemId)) || (startProblem(p.room, facts.waiting(p.room)) === null && orderProblem(p.room, p.work.itemId) === null)
}

const takers = (room: Room, facts: LeadFacts): AgentId[] => workingHere(room).filter(facts.takes)

/** Not in a turn, and with no piece in its hands in any room. */
const free = (rooms: readonly Room[], a: AgentId, facts: LeadFacts): boolean => !facts.working(a) && rooms.every((r) => busyWith(r, a) === undefined)
const handsFree = (rooms: readonly Room[], p: Piece, facts: LeadFacts): boolean => whoCouldTake(p.state, takers(p.room, facts)).some((a) => free(rooms, a, facts))

const lastLend = (moves: readonly RoomMove[], agent: AgentId): RoomMove | undefined =>
  moves.filter((m) => m.kind === 'lend' && m.undone === undefined && m.changes.some((c) => c.part === 'team' && c.key === agent)).sort((a, b) => b.seq - a.seq)[0]
const lentByLead = (moves: readonly RoomMove[], agent: AgentId): boolean => lastLend(moves, agent)?.by === 'lead'
const nth = (moves: readonly RoomMove[], prefix: string): string => `${prefix}${moves.filter((m) => m.id.startsWith(prefix)).length + 1}`

interface Lender { from: Room; agent: AgentId }

/** Idle agents of other rooms that have nothing waiting there for them. */
function lenders(rooms: readonly Room[], wanting: readonly Piece[], p: Piece, facts: LeadFacts, may: (a: AgentId) => boolean): Lender[] {
  const hands = new Set(facts.roster(p.room).filter((h) => h.here).map((h) => `t:${h.teammateId}`))
  return rooms.filter((from) => from !== p.room && from.reviewed !== false && from.stopped === undefined).flatMap((from) => from.team.flatMap((s): Lender[] =>
    s.from === undefined && s.lentTo === undefined && hands.has(s.agentId) && may(s.agentId) && free(rooms, s.agentId, facts) &&
    !wanting.some((x) => x.room === from && whoCouldTake(x.state, [s.agentId]).length > 0) ? [{ from, agent: s.agentId }] : []))
}

type Undid = (is: (m: RoomMove) => boolean) => boolean
/** You took back a loan the lead made for this task: another agent in its place would be the same move. */
const undidLend = (undid: Undid, p: Piece): boolean =>
  undid((m) => m.kind === 'lend' && m.changes.some((c) => c.part === 'team' && c.roomId === p.room.id && m.id === idOf('lend', c.key, p.work.itemId)))
/** You took back somebody the lead hired for this room, and have hired nobody since. */
function tookBackHire(room: Room): boolean {
  const back = Math.max(-1, ...room.moves.flatMap((m) => (m.kind === 'hire' && m.by === 'lead' && m.undone?.by === 'you' ? [m.undone.at] : [])))
  return back !== -1 && !room.moves.some((m) => m.kind === 'hire' && m.by === 'you' && m.undone === undefined && m.at >= back)
}

/** Once for a task: an agent that was sent home is not sent back for the same thing. */
const canLend = (moves: readonly RoomMove[], undid: Undid, l: Lender, p: Piece): boolean =>
  !undidLend(undid, p) && !moves.some((m) => m.id === idOf('lend', l.agent, p.work.itemId)) && !undid((m) => m.kind === 'lend' && m.changes.some((c) => c.part === 'team' && c.key === l.agent && c.roomId === p.room.id))

const lend = (l: Lender, p: Piece, why: string): LeadMove =>
  ({ id: idOf('lend', l.agent, p.work.itemId), why, act: { kind: 'lend', roomId: l.from.id, agentId: l.agent, to: p.room.id } })

/** What was found wrong each time since the person last stepped in, newest last. They are agents' words, and say so. */
function whatWentWrong(p: Piece): string {
  const events = standingEvents(handoverOf(p.room, p.work.itemId)?.events ?? [])
  const from = events.map((e) => ('by' in e && e.by === 'you')).lastIndexOf(true)
  const found = events.slice(from + 1).flatMap((e) => (e.kind === 'found' ? [e.findings.join('; ')] : e.kind === 'read' && !e.clean ? [e.said] : []))
  if (found.length === 0) return ''
  const each = Math.floor(1700 / found.length)
  return `${said(p.title)} came back broken ${found.length} times. In the words of the agents that checked it:\n${found.map((f, i) => `${i + 1}. ${clip(f.replace(/\s+/g, ' '), each)}`).join('\n')}`
}
