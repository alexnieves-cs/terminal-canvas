import type { ApprovalRisk } from '../approval-risk'
import type { ReviewIdentity } from '../review-identity'

/**
 * M1030. A ROOM: a goal, a team, a plan, the handovers between agents, what it
 * remembers, and its rule for asking you.
 *
 * It REFERS to what exists and copies none of it. A plan entry names a task
 * (`work-items.ts`), which holds its own steps (`task-plan.ts`); a seat names a
 * teammate or a conversation, and the panel it is in now. The task's title,
 * the teammate's name and the receipt stay where they are, so a room can never
 * disagree with them. A name that no longer resolves is shown as unknown.
 *
 * A room is not a workspace: a workspace holds rooms.
 *
 * Pure, like everything in this folder. `verify:rooms`.
 */

/**
 * WHO an agent is, for the one question that matters here: did a different
 * agent check this? `t:<teammate id>` for a teammate, whatever panel it is in
 * today; `p:<panel id>` for a conversation that belongs to no teammate. Made
 * by `agentIdOf` and never by hand, because two spellings of one agent would
 * let it check its own work.
 */
export type AgentId = string

export interface RoomSeat {
  agentId: AgentId
  /** The panel it is in now. Absent: it has no conversation open. A `p:` agent is its panel, so it always has one. */
  panelId?: string
  /** Its home is here and it is working in that room. */
  lentTo?: string
  /** It is on loan here, and that room is its home. */
  from?: string
}

/**
 * One piece of work IS one task: a handover is about one change in one lane,
 * and so is a task. Two steps sharing a lane would each make the other's
 * checks stale for ever. Its place in the list is the plan's order.
 */
export interface RoomWork {
  /** `PersistedWorkItem.id`. A task is in one room's plan, once. */
  itemId: string
  /** Tasks in this plan that are accepted before this one starts. */
  after?: string[]
}

export interface RoomNote {
  id: string
  /** Scrubbed (`redact.ts`) before it is kept. */
  text: string
  /** `import`: it came with a room from somebody else. */
  by: 'you' | 'lead' | 'import' | AgentId
  at: number
  /** M1241. The moment that taught it (`learned.ts`), or whose note it was before you made it a rule. */
  taught?: RoomTaught
  /** You lend this rule to every room. */
  everywhere?: true
  /** You were asked whether it is still needed, and it was. */
  keptAt?: number
}

/** `key` names the event it came from. `words`: what was said then, which is kept here because the work can leave. */
export interface RoomTaught { key: string; itemId?: string; by: 'you' | 'lead' | 'import' | AgentId; at: number; words: string }

/** A suggestion you did not want, so that it is not made again. */
export interface RoomPassed { id: string; text: string; at: number }

/** Who was given a rule, for which work. Once for each. */
/** `code`: what the rule was called in that order, which is another one once it is reworded. */
export interface RoomTold { noteId: string; code: string; agent: AgentId; itemId: string; at: number }

/** What a breaker or a reader said about a rule that bears on the change. `text`: the rule as it stood. */
export interface RuleSaid { noteId: string; text: string; kept: boolean; how?: string }

/** *Ask me*, *Ask if risky*, *Go ahead*. */
export type RoomRule = 'ask' | 'ask-risky' | 'go'
export const ROOM_RULES: readonly RoomRule[] = ['ask', 'ask-risky', 'go']
export const ROOM_RULE_WORDS: Record<RoomRule, string> = { ask: 'Ask me', 'ask-risky': 'Ask if risky', go: 'Go ahead' }

/* ── The handover ────────────────────────────────────────────────────────── */

/**
 * A run this app watched end: the fields of `CheckRecord` a step relies on.
 *
 * TWO identities, because they have different bases. The app stamps a run
 * against the folder's HEAD at that moment (`tested`), and a change is measured
 * from where the lane began. Once the agent commits, those never match, and
 * comparing them would refuse every run. `change` is the change the folder held
 * when `tested` was read again and had not moved: `handoverCheckOf` is the only
 * thing that says so.
 */
export interface HandoverCheck {
  /** `CheckRecord.key`. */
  key: string
  panelId: string
  command: string
  exitCode: number
  startedAt: number
  /** When it ENDED, which is what `CheckRecord.at` is. */
  at: number
  tested: ReviewIdentity
  /** The change this run was found to be about. */
  change: ReviewIdentity
  outputId?: string
}

/** An agent's report. `panelId` is where it was when it said so, which is how one conversation under two names is caught. */
interface FromAgent { at: number; agent: AgentId; panelId?: string }

/**
 * What happened to one piece of work, in order, and never edited: taking a
 * step back is itself an event (`undone`). Where the work stands is always
 * worked out from these (`handoverState`), so a stored stage cannot disagree
 * with the evidence for it.
 */
export type HandoverEvent =
  | (FromAgent & { kind: 'assigned'; by: 'lead' | 'you' })
  | (FromAgent & { kind: 'built'; change: ReviewIdentity; said?: string })
  | (FromAgent & { kind: 'fixed'; change: ReviewIdentity; said?: string; /** The rule it suggests, so that this does not happen again. */ rule?: string })
  /** The breaker broke it. `on`: what the folder holds once the breaker's own failing test is in it. */
  | (FromAgent & { kind: 'found'; change: ReviewIdentity; findings: string[]; check?: HandoverCheck; on?: ReviewIdentity; rules?: RuleSaid[] })
  /** The breaker could not. `required`: the checks the task declares, at least one, every one of which must be among `checks`. */
  | (FromAgent & { kind: 'held'; change: ReviewIdentity; checks: HandoverCheck[]; required: string[]; said?: string; rules?: RuleSaid[] })
  | (FromAgent & { kind: 'read'; change: ReviewIdentity; clean: boolean; said: string; rules?: RuleSaid[] })
  /**
   * The work is not what it was. `agent` when it is known which one did it;
   * `by: 'you'` when you did, in its terminal or your editor. With neither, it
   * may have been anybody who has had the work, so none of them can check it
   * again: say who it was whenever you know. A breaker that leaves a failing
   * test behind did not change the work; that is `found` with `on`.
   */
  | { kind: 'changed'; at: number; change: ReviewIdentity; agent?: AgentId; panelId?: string; by?: 'you' }
  /**
   * The branch it will be merged into moved on, and the app brought that into
   * the work's own. Nobody wrote anything, so nobody loses a side; what was
   * checked is no longer what would land. `conflicts`: the files where both
   * changed the same lines, which the builder has to settle first.
   */
  | { kind: 'updated'; at: number; change: ReviewIdentity; from: string; conflicts: string[] }
  /** It cannot go on: its agent died, nothing can check it, the merge failed. It waits for you. */
  | { kind: 'blocked'; at: number; why: string }
  | { kind: 'sent-back'; at: number; by: 'you'; words: string }
  | { kind: 'accepted'; at: number; by: 'you'; change: ReviewIdentity; merged: HandoverMerge }
  | { kind: 'accepted'; at: number; by: 'rule'; rule: RoomRule; risk: WorkRisk; change: ReviewIdentity; merged: HandoverMerge }
  /** Merged by something that is not this room: a pull request, an accept rule, a terminal. */
  | { kind: 'accepted'; at: number; by: 'outside'; merged: HandoverMerge }
  | { kind: 'dropped'; at: number; by: 'lead' | 'you'; why: string }
  | { kind: 'undone'; at: number; by: 'lead' | 'you' }

/** `PersistedWorkItem.merged`: the only proof that something was accepted. */
export interface HandoverMerge { into: string; sha: string; at: number }

/** Unknown when what the agents did was not recorded, and unknown is asked about. */
export type WorkRisk = ApprovalRisk | 'unknown'

export interface RoomHandover {
  /** `RoomWork.itemId`: one task, one handover, kept when the task leaves the plan so that coming back does not start it clean. */
  itemId: string
  events: HandoverEvent[]
}

export type HandoverStage = 'building' | 'breaking' | 'fixing' | 'reading' | 'deciding' | 'accepted' | 'dropped'

/* ── The record of what was changed about the room ───────────────────────── */

export type MoveKind =
  | 'plan' | 'unplan' | 'reorder' | 'hire' | 'release' | 'lend' | 'return'
  | 'remember' | 'forget' | 'learn' | 'share' | 'keep' | 'pass' | 'bring' | 'take-out' | 'goal' | 'rename' | 'rule'

/** Where it was: its place, and what stood on either side. */
export interface Placed<T> { at: number; prev?: string; next?: string; value: T }

/** One thing that was changed: enough to put it back, and to see that nobody has changed it since. */
export type RoomChange =
  | { roomId: string; part: 'team'; key: string; before?: Placed<RoomSeat>; after?: Placed<RoomSeat> }
  | { roomId: string; part: 'plan'; key: string; before?: Placed<RoomWork>; after?: Placed<RoomWork> }
  | { roomId: string; part: 'memory'; key: string; before?: Placed<RoomNote>; after?: Placed<RoomNote> }
  | { roomId: string; part: 'passed'; key: string; before?: Placed<RoomPassed>; after?: Placed<RoomPassed> }
  | { roomId: string; part: 'yours'; key: string; before?: Placed<string>; after?: Placed<string> }
  | { roomId: string; part: 'order'; before: string[]; after: string[] }
  | { roomId: string; part: 'goal' | 'name' | 'rule'; before: string; after: string }

export interface RoomMove {
  id: string
  kind: MoveKind
  by: 'lead' | 'you'
  /** One line. The lead always gives one; a person need not. */
  why?: string
  at: number
  /** Its place among the moves of every room, because one move can be about two. The clock cannot say it: it ties, and it is set back. */
  seq: number
  changes: RoomChange[]
  undone?: { at: number; by: 'lead' | 'you' }
}

export interface Room {
  id: string
  name: string
  goal: string
  team: RoomSeat[]
  plan: RoomWork[]
  handovers: RoomHandover[]
  memory: RoomNote[]
  /** Suggestions you did not want. Absent is none. */
  passed?: RoomPassed[]
  /**
   * M1243. Things you opened yourself and keep in this room, a plain terminal first: the ids of their panels. A panel is in
   * one room, and never an agent's too. They have no part in the work, and no agent is told of them. Absent is none.
   */
  yours?: string[]
  /** Who was given which rule. A fact and not a move. Absent is nobody. */
  told?: RoomTold[]
  rule: RoomRule
  /** Newest last. */
  moves: RoomMove[]
  createdAt: number
  /** One more on every save, so two writers cannot overwrite each other unseen. */
  rev: number
  /** An imported room nobody has looked at: nothing in it starts. Absent is an ordinary room. */
  reviewed?: false
  /** When you stopped everybody here. Here it means the lead gives nobody anything, new or begun, and no rule accepts; what else waits is up to who runs the room. */
  stopped?: number
}

export type RoomResult<T> = { ok: true; value: T } | { ok: false; reason: string }

export const ROOMS_MAX = 50
export const ROOM_TEAM_MAX = 24
export const ROOM_PLAN_MAX = 200
export const ROOM_MEMORY_MAX = 100
export const ROOM_PASSED_MAX = 200
export const ROOM_YOURS_MAX = 24
export const ROOM_MOVES_MAX = 200
export const HANDOVER_EVENTS_MAX = 200
export const FINDINGS_MAX = 20
export const ROOM_NAME_MAX = 80
export const ROOM_GOAL_MAX = 2000
export const ROOM_LINE_MAX = 200
/** What is in the way, with room for the agent's own reason in it: you decide by it. */
export const ROOM_WHY_MAX = 600
export const ROOM_TEXT_MAX = 2000

/** A teammate is itself in every panel; a conversation with no teammate is its panel. */
export function agentIdOf(a: { teammateId?: string; panelId?: string }): AgentId | undefined {
  if (a.teammateId !== undefined && a.teammateId !== '') return `t:${a.teammateId}`
  return a.panelId !== undefined && a.panelId !== '' ? `p:${a.panelId}` : undefined
}

/** What an id may be anywhere in a room: the same test when it is written and when it is read back. */
export const isRoomId = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= 200
export const isAgentId = (v: unknown): v is AgentId => isRoomId(v) && /^[tp]:./.test(v)
export const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
