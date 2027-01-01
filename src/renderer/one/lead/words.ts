import { whenStopped } from '@shared/answers'
import type { LeadAsk } from '@shared/lead'
import { handoverOpen, handoverState, orderProblem, type HandoverStage, type Room, type RoomMove, type RoomWork, type WaitingItem } from '@shared/rooms'
import type { Mark } from '@renderer/eight'
import type { PlanStep } from '../depth/forms'
import type { DeskState, Draft } from './desk'

export { ago, money, sentence } from '@shared/answers/words'

/** M1132. What the lead's surfaces say about a room. No React, so a check can read every sentence. */

export interface Step { work: RoomWork; title: string; line: string; mark: Mark; rank: number; /** Somebody is at it now. */ going: boolean }

/** One task of a running plan: what is happening to it now, in one line. `waiting` is `waitingFor`'s answer; `on`: that agent is in a turn, so it has not stopped whatever you asked. */
export function stepOf(room: Room, work: RoomWork, title: string, nameOf: (agent: string) => string, titleOf: (itemId: string) => string | undefined, waiting: readonly WaitingItem[], on: (agent: string) => boolean = () => false): Step {
  const s = handoverState(room.handovers.find((h) => h.itemId === work.itemId))
  const who = s.agent === undefined ? undefined : nameOf(s.agent)
  const halted = room.stopped !== undefined
  // While the room is stopped nothing is at work, so no row looks as if it were.
  const is = (line: string, mark: Mark, rank: number): Step => ({ work, title, line, mark: halted && who === undefined && (mark === 'build' || mark === 'check') ? 'idle' : mark, rank, going: rank === 1 && who !== undefined && (!halted || (s.agent !== undefined && on(s.agent))) })
  if (s.stage === 'accepted') return is(s.accepted?.by === 'you' ? 'You accepted it' : s.accepted?.by === 'rule' ? 'Accepted under your rule' : 'It was merged outside this room', 'done', 4)
  if (s.stage === 'dropped') return is('Dropped', 'idle', 5)
  if (s.blocked !== undefined) return is(whenStopped(s.blocked, halted), 'need', 0)
  if (s.stuck) return is(`Came back broken ${s.rounds} times. ${halted ? 'Press Go on before you send it on' : 'It waits for you'}`, 'need', 0)
  // It is in the middle of its work and may not go on by itself: said here, or a room where nothing moves looks busy.
  if (waiting.some((w) => (w.kind === 'request' || w.kind === 'question') && w.agentId === s.agent)) return is(`${who} is asking you something, and waits for the answer`, 'need', 0)
  if (halted && s.agent !== undefined && !on(s.agent)) return is(`Stopped while ${who} was ${DOING[s.stage] ?? 'at it'}`, 'idle', 1)
  // It is read, and the room's rule may be about to take it: then nobody is waited for.
  if (s.stage === 'deciding' && !waiting.some((w) => w.kind === 'decide' && w.itemId === work.itemId)) return is(`Read and ready. Your rule ${halted ? 'accepts nothing while the room is stopped' : 'is accepting it'}`, 'check', 1)
  if (s.stage === 'deciding') return is('Waiting for your answer', 'need', 0)
  if (s.stage === 'building' && who === undefined) {
    if (orderProblem(room, work.itemId) === null) return is('Next', 'idle', 2)
    const first = (work.after ?? []).find((id) => handoverOpen(handoverState(room.handovers.find((h) => h.itemId === id))))
    const name = first === undefined ? undefined : titleOf(first)
    return is(name === undefined ? 'Waits for another task' : `After “${name}”`, 'idle', 3)
  }
  if (s.stage === 'building') return is(`${who} is ${DOING.building}`, 'build', 1)
  if (s.stage === 'fixing') return is(who === undefined ? 'It came back broken, and waits for somebody to fix it' : `${who} is ${DOING.fixing}`, 'build', 1)
  if (s.stage === 'breaking') return is(who === undefined ? 'Waits for somebody to try to break it' : `${who} is ${DOING.breaking}`, 'check', 1)
  return is(who === undefined ? 'Waits for somebody who has not seen it' : `${who} is ${DOING.reading}`, 'check', 1)
}

const IS: readonly PlanStep['is'][] = ['waiting', 'to come', 'to come', 'to come', 'done', 'dropped']
/** A task as the depths know it. Its order here is the order of the list, so both say the same of it. Begun, with nobody at it, it is not under way. */
export const planStep = (step: Step): PlanStep & { step: Step } => ({ id: step.work.itemId, title: step.title, says: step.line, is: step.going ? 'under way' : IS[step.rank] ?? 'to come', step })

const DOING: Partial<Record<HandoverStage, string>> = { building: 'building it', fixing: 'fixing it', breaking: 'trying to break it', reading: 'reading it cold' }

export interface Deed { move: RoomMove; room: Room }

/** What the lead did, newest first. One move can be recorded in two rooms, and is one deed. */
export function deedsOf(rooms: readonly Room[], roomId?: string): Deed[] {
  const seen = new Set<string>()
  return rooms.filter((r) => roomId === undefined || r.id === roomId)
    .flatMap((room) => room.moves.filter((m) => m.by === 'lead').map((move) => ({ move, room })))
    .sort((a, b) => b.move.seq - a.move.seq)
    .filter((d) => !seen.has(d.move.id) && seen.add(d.move.id) !== undefined)
}

const DID: Partial<Record<RoomMove['kind'], string>> = { hire: 'Brought in', lend: 'Lent out', return: 'Sent back', release: 'Let go of' }
const tasksIn = (m: RoomMove): number => m.changes.filter((c) => c.part === 'plan' && 'after' in c && c.after !== undefined && c.before === undefined).length
/** A reason that already names who it is about needs nothing before it. */
export function deedLine({ move }: Deed, nameOf: (agent: string) => string): string {
  const why = move.why ?? 'It did not say why'
  const n = tasksIn(move)
  const who = [...new Set(move.changes.flatMap((c) => (c.part === 'team' ? [nameOf(c.key)] : [])))][0]
  if (who !== undefined && !why.includes(who) && DID[move.kind] !== undefined) return `${DID[move.kind]} ${who}. ${why}`
  return move.kind === 'plan' && n > 0 ? `Planned ${n === 1 ? 'one task' : `${n} tasks`}. ${why}` : why
}

export type Now = { line: string; undo?: string; go?: string; /** When it stops being news. */ until?: number; trouble?: true }

/** The one line above the prompt bar. What went wrong comes first, then a plan on its way, then the last thing the lead did. */
export function nowLine(state: DeskState, rooms: readonly Room[], roomId: string | undefined, at: number, agentName: (agent: string) => string): Now | null {
  if (state.problem !== undefined) return { line: state.problem, trouble: true }
  const here = (d: Draft): boolean => roomId === undefined || d.roomId === roomId
  const nameOf = (id: string): string => rooms.find((r) => r.id === id)?.name ?? 'a room'
  if (state.drafts.some((d) => here(d) && d.state === 'thinking')) return { line: 'Reading what you asked for and how the project is laid out' }
  if (roomId === undefined) {
    const ready = state.drafts.find((d) => d.state !== 'thinking' && rooms.some((r) => r.id === d.roomId))
    if (ready !== undefined) return { line: ready.state === 'ready' ? `The plan for ${nameOf(ready.roomId)} is ready to read` : `There is no plan for ${nameOf(ready.roomId)} yet`, go: ready.roomId }
  }
  const deeds = deedsOf(rooms, roomId).filter((d) => d.move.undone === undefined), newest = deeds[0]
  // A start is one thing to a person: what was planned, not the last of those who were brought in for it.
  const last = deeds.find((d) => d.room.id === newest?.room.id && d.move.at === newest.move.at && d.move.kind === 'plan') ?? newest
  if (last === undefined || at - last.move.at > RECENT_MS) return null
  return { line: deedLine(last, agentName), undo: last.move.id, until: last.move.at + RECENT_MS }
}
export const RECENT_MS = 10 * 60_000

export const asksOf = (asks: readonly LeadAsk[], roomId?: string): LeadAsk[] => asks.filter((a) => roomId === undefined || a.roomId === roomId)

/** The last part of a folder's path: the name people know it by. */
export const folderName = (path: string): string => path.split(/[/\\]/).filter(Boolean).pop() ?? path
