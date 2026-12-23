import { agentIdOf, handoverOpen, handoverState, makeMove, ROOM_TEAM_MAX, type AgentId, type Room, type RoomAct, type RoomResult } from '../rooms'
import type { PersistedWorkItem } from '../work-items'
import { emptyTeammate, TEAMMATES_MAX, type PersistedTeammate } from '../teammates'
import { widthOf, type LeadPlan } from './plan'

/**
 * M1130. FROM A PLAN TO A STAFFED ROOM: the tasks to add, the teammates to
 * make, and the moves. Nothing is done here. Whoever carries it out saves the
 * teammates, then adds the tasks, then makes every move in one change, so the
 * room is never seen half staffed and an agent is never given half a plan.
 *
 * Every id comes from the draft's. Carried out twice, after a crash or a double
 * press, it makes the same tasks and refuses the same moves.
 */

/** Built, broken and read by three different agents. */
export const TEAM_MIN = 3
/** With no limit in Settings. */
export const TEAM_MAX = 6

/** One thing the lead does to the rooms, with the reason it gives. */
export interface LeadMove { id: string; act: RoomAct; why: string }

/** A teammate who may be hired: an identity, not a running agent. */
export interface LeadHand { teammateId: string; name: string; /** May it work in this room's folder? */ here: boolean }

export type NewTask = Pick<PersistedWorkItem, 'id' | 'title' | 'description' | 'checks'> & { source: 'typed' }

export interface Opening { teammates: PersistedTeammate[]; tasks: NewTask[]; moves: LeadMove[]; notes: string[] }

const NAMES = ['Ada', 'Bram', 'Cleo', 'Dov', 'Edda', 'Finn', 'Gala', 'Hugo', 'Iris', 'Joan', 'Kit', 'Lena', 'Milo', 'Nora', 'Otto', 'Pia', 'Remy', 'Sol', 'Tess', 'Uma', 'Vera', 'Wim', 'Xandra', 'Yuri', 'Zara']

/** A name nobody has. With every name taken, a second Ada is Ada 2. */
export function freshName(taken: readonly string[]): string {
  const used = new Set(taken.map((n) => n.trim().toLowerCase()))
  for (let n = 1; ; n += 1) for (const name of NAMES) {
    const full = n === 1 ? name : `${name} ${n}`
    if (!used.has(full.toLowerCase())) return full
  }
}

/** Its folder and nothing else is granted: no service, no schedule. */
export function newTeammate(id: string, name: string, folder: string): PersistedTeammate {
  return {
    ...emptyTeammate(id, name),
    brief: `You are ${name}, one of several agents working on the same goal. Each piece of work is built by one agent, then another tries to break it, then a third reads it. Do only the step you are given. Say plainly what you did, and what you could not do.`,
    places: [folder]
  }
}

/** `limit` is `agents.maxConcurrent`: how many may work at once, and 0 is no limit. */
export const teamCap = (limit: number): number => (limit > 0 ? Math.min(ROOM_TEAM_MAX, Math.max(TEAM_MIN, limit)) : TEAM_MAX)

/**
 * How far a room may grow while it works. With no limit set it may pass the
 * size it opens with, because a piece whose helpers keep editing it uses them
 * up; and it stops, because then more helpers are not the answer.
 */
export const growCap = (limit: number): number => (limit > 0 ? teamCap(limit) : 2 * TEAM_MAX)

/** Three, and one more for each further task that can go at the same time. */
export const teamSizeFor = (plan: LeadPlan, limit: number): number => Math.min(teamCap(limit), Math.max(TEAM_MIN, widthOf(plan.tasks) + 1))

export interface OpeningInput {
  roomId: string
  /** The sentence this plan came from. In a room there already was, it is not the room's goal, and only here would an agent read it. */
  words?: string
  /** Names this draft for good: every id below is made from it. */
  draftId: string
  /** The repository the work is in. New teammates may work there and nowhere else. */
  folder: string
  roster: readonly LeadHand[]
  limit: number
  /** Files and pictures the person gave with their words, by path. Every task is told of them. */
  files?: readonly string[]
  /** False: the new tasks may start beside what is already under way. Otherwise they wait for it, because nobody has looked at whether the two touch the same files. */
  wait?: boolean
}

const homeOf = (rooms: readonly Room[], agent: AgentId): Room | undefined => rooms.find((r) => r.team.some((s) => s.agentId === agent && s.from === undefined))

/** A plan's words are on one line and a goal may not be. */
const flat = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** Teammates allowed in this folder whom no room has. */
export function freeHands(rooms: readonly Room[], roster: readonly LeadHand[]): LeadHand[] {
  return roster.filter((h) => h.here && homeOf(rooms, `t:${h.teammateId}`) === undefined)
}

/** The plan's tasks, as the board takes them. Their ids come from the draft, so asked again they are the same ones. */
export function tasksOf(room: Room, plan: LeadPlan, input: Pick<OpeningInput, 'draftId' | 'words' | 'files'>): NewTask[] {
  const given = (input.files ?? []).length === 0 ? '' : `\n\nGiven with it, to look at first:\n${(input.files ?? []).map((f) => `- ${f}`).join('\n')}`
  const added = input.words === undefined || flat(input.words) === flat(room.goal) ? '' : `\n\nThis part was asked for later, in these words:\n${input.words}`
  return plan.tasks.map((t): NewTask => {
    // What it is done by is told, not made a criterion: only a person confirms one, so a room whose rule accepts would never accept anything.
    const done = t.done === '' ? '' : `\n\nIt is done when: ${t.done}`
    return {
      id: `${input.draftId}-${t.id}`, source: 'typed', title: t.title, checks: [...t.checks],
      // The person's own words go with every part: the planner may have missed what they meant.
      description: `${flat(t.detail) === flat(room.goal) ? `${room.goal}${done}` : `${t.detail}${done}\n\nThis is part of a goal, in the words of the person who set it:\n${room.goal}`}${added}${given}`
    }
  })
}

export function openRoom(rooms: readonly Room[], plan: LeadPlan, input: OpeningInput): RoomResult<Opening> {
  const no = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })
  const room = rooms.find((r) => r.id === input.roomId)
  if (room === undefined) return no('That room is not here')
  if (plan.tasks.length === 0) return no('There is nothing in the plan')
  const bare = plan.tasks.find((t) => t.checks.length === 0)
  if (bare !== undefined) return no(`Nothing would show whether “${bare.title}” works. Name a command that fails when it is wrong`)

  const open = input.wait === false ? [] : room.plan.filter((w) => handoverOpen(handoverState(room.handovers.find((h) => h.itemId === w.itemId)))).map((w) => w.itemId)
  const taskId = (id: string): string => `${input.draftId}-${id}`
  const tasks = tasksOf(room, plan, input)

  const size = teamSizeFor(plan, input.limit)
  const missing = Math.max(0, size - room.team.length)
  // The window may have closed after these were saved and before the moves were made: they are this draft's still.
  const mine = (id: string): boolean => id.startsWith(`${input.draftId}-hand-`)
  const known = freeHands(rooms, input.roster).filter((h) => !mine(h.teammateId)).slice(0, missing)
  const made = Math.max(0, missing - known.length)
  // Saving one more than the roster holds drops the oldest, and it may be somebody's.
  const unsaved = Array.from({ length: made }, (_, i) => `${input.draftId}-hand-${i + 1}`).filter((id) => !input.roster.some((h) => h.teammateId === id)).length
  if (input.roster.length + unsaved > TEAMMATES_MAX) return no(`There are already ${input.roster.length} agent profiles, and ${TEAMMATES_MAX} is the most there can be. Remove one you do not need`)
  const names = input.roster.map((h) => h.name)
  const teammates: PersistedTeammate[] = []
  const hands = known.map((h) => ({ id: h.teammateId, name: h.name, known: true }))
  for (let i = 1; i <= made; i += 1) {
    const id = `${input.draftId}-hand-${i}`
    const saved = input.roster.find((h) => h.teammateId === id)
    const name = saved?.name ?? freshName(names)
    if (saved === undefined) { names.push(name); teammates.push(newTeammate(id, name, input.folder)) }
    hands.push({ id, name, known: false })
  }
  const already = room.team.length
  const moves: LeadMove[] = [
    { id: `lead/${input.draftId}/plan`, why: plan.why, act: { kind: 'plan', roomId: room.id, work: plan.tasks.map((t) => ({ itemId: taskId(t.id), ...(t.after.length > 0 ? { after: t.after.map(taskId) } : open.length > 0 ? { after: open } : {}) })) } },
    ...hands.map((h, i): LeadMove => {
      const why = already + i < TEAM_MIN
        ? `${h.known ? `${h.name} can already work in this folder. ` : ''}Whoever builds a task may not check it, so a room has three at least`
        : `More than one task can go at the same time, so ${h.name} joins too`
      return { id: `lead/${input.draftId}/hire/${h.id}`, why, act: { kind: 'hire', roomId: room.id, agentId: agentIdOf({ teammateId: h.id }) as AgentId } }
    })
  ]
  const notes = input.limit > 0 && input.limit < size ? [`Settings let ${input.limit} work at once, so they take turns.`] : []
  return { ok: true, value: { teammates, tasks, moves, notes } }
}

/** Every move or none. */
export function makeLeadMoves(rooms: readonly Room[], moves: readonly LeadMove[], at: number): RoomResult<Room[]> {
  let now: RoomResult<Room[]> = { ok: true, value: [...rooms] }
  for (const m of moves) {
    if (!now.ok) return now
    now = makeMove(now.value, m.act, { id: m.id, at, by: 'lead', why: m.why })
  }
  return now
}
