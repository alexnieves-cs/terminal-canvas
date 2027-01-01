import type { Receipt } from '../receipt'
import type { AgentId, Room, WaitingItem } from '../rooms'

/**
 * M1230. AN ANSWER: a sentence or two and a card or two, made from what the
 * app recorded, each with the place it can be checked.
 *
 * The type is the rule. A `Claim` cannot be made without a `Source`, so a
 * sentence nobody can check does not compile. What is not known is not a claim:
 * it is `unknown`, which says what would tell.
 *
 * Nothing here is kept as text. An answer is worked out again from the facts
 * whenever they change, so an open one is about now. The one exception is what
 * a planner wrote (`judge.ts`), and that says what time it is from.
 *
 * Pure, like everything in this folder. `verify-one-answers.cjs`.
 */

/** Where a claim can be checked, one press away. */
export type Source =
  | { at: 'proof'; roomId: string; itemId: string }
  /** What one run printed: `check:output` by `outputId`. */
  | { at: 'output'; roomId: string; itemId: string; outputId: string; command: string }
  | { at: 'screen'; roomId: string; panelId: string }
  | { at: 'room'; roomId: string }
  | { at: 'floor' }

export interface Claim {
  text: string
  from: readonly [Source, ...Source[]]
  /** When it happened. Absent: it is so now. */
  when?: number
}

export type AnswerMark = 'build' | 'check' | 'need' | 'done' | 'fail' | 'idle'

interface CardBase {
  /** The same thing has the same id in every answer. */
  id: string
  title: string
  /** Enough by itself to decide whether to open it. */
  line: string
  mark: AnswerMark
  /** Opens the thing itself. */
  from: Source
  /** The rest of what the record says about it. */
  more: Claim[]
}
export type Card =
  | (CardBase & { kind: 'work'; roomId: string; itemId: string; changed?: { files: number; added: number; removed: number } })
  | (CardBase & { kind: 'run'; roomId: string; itemId: string; command: string; exitCode: number; at: number })
  /** `usd` absent: nothing was reported, which is not zero. `partial`: some of it was not. */
  | (CardBase & { kind: 'cost'; usd?: number; partial: boolean; /** Each conversation that was counted, the dearest first. */ parts: { name: string; usd: number; from: Source }[] })
  | (CardBase & { kind: 'agent'; roomId: string; agentId: AgentId; panelId?: string })

export type Topic = 'changed' | 'failed' | 'cost' | 'stuck' | 'waiting' | 'safe'

/** What a question is about. All absent: everything. */
export interface Subject { roomId?: string; itemId?: string; agentId?: AgentId }

/** When, counted from the day the question was asked on, however long the answer is kept. `since`: yesterday and that day. */
export type Period = 'day' | 'yesterday' | 'since' | 'week' | 'all'

export interface Question {
  topic: Topic
  /** "What was merged?", which a change that was not is no answer to. */
  only?: 'merged'
  /** A room, and in it one task or one agent, never both. */
  about: Subject
  period: Period
  /** No period was named, so when the usual one is empty the last thing before it is told instead. */
  loose?: true
  askedAt: number
}

export interface Answer {
  topic: Topic | 'judged'
  /** Only on words a planner wrote: they are about that moment, and the cards beside them are about now. */
  asOf?: number
  say: Claim[]
  cards: Card[]
  /** What could not be told, and what would tell it. */
  unknown?: { say: string; tells: string }
}

/** One conversation's cost, or the lead's own. */
export interface Spent {
  name: string
  agentId?: AgentId
  /** Absent: it has no screen here any more. */
  panelId?: string
  roomIds: readonly string[]
  /** Every task it worked on. More than one, and its cost is not any one task's. */
  itemIds: readonly string[]
  /** Absent: its CLI reported none. */
  usd?: number
}

export interface AgentNow { name: string; panelId?: string; /** Its panel's state, in the app's words. */ word: string; mark: AnswerMark }

export interface TaskNow {
  title: string
  /** Where it stands, as the plan says it. */
  line: string
  mark: AnswerMark
  changed?: { files: number; added: number; removed: number }
  /** Absent: its folder has not been read, which is not the same as nothing found. */
  receipt?: Receipt
  /** The steps no agent has done to this exact version, as the proof words them. Never a command: these go to the planner as they are. */
  missing: readonly string[]
}

/** Everything an answer may use. Whoever draws it reads these from the same places the other surfaces do, so no two disagree. */
export interface AnswerFacts {
  now: number
  /** The start of the day that holds this time, and of the next, on the person's own clock. */
  day: (at: number) => { from: number; to: number }
  rooms: readonly Room[]
  waiting: (room: Room) => readonly WaitingItem[]
  /** Agents whose panel asks for you about something the room has no record of. */
  asking?: (room: Room) => readonly AgentId[]
  agent: (room: Room, agentId: AgentId) => AgentNow
  /** Undefined: it is not on the board any more. */
  task: (itemId: string) => TaskNow | undefined
  spent: readonly Spent[]
}
