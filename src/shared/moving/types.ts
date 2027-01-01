import type { AgentId } from '../rooms'
import type { WorkItemState } from '../work-items'
import type { Sort, Thing } from './things'

/** M1300. The plan of a move, as data: `plan.ts` makes one, a screen shows it, and `make.ts` carries it out. */

/** What to show in the current app for something that stays: its panel, its task, or wherever that app lists its kind. Which place that is belongs to whoever draws the button. */
export type Opening = { panelId: string } | { itemId: string } | { page: Sort }

export type Fate =
  | { kind: 'room'; room: string; as: 'task' | 'agent' | 'card' | 'yours' }
  /** It is in a room from before this move, by its id. */
  | { kind: 'already'; roomId: string }
  | { kind: 'stays'; why: string; open: Opening }

export interface Placement { thing: Thing; fate: Fate }

export interface PlannedAgent { agentId: AgentId; panelId?: string; name: string }
export interface PlannedTask {
  itemId: string
  title: string
  /** Where it stood on the board. In a room, `working` and `review` both start again at building until whoever looks the room over says what is there already. */
  state: WorkItemState
  /** Git has it. It arrives accepted, and nobody builds it again. */
  merged?: { into: string; sha: string; at: number }
}
export interface PlannedRoom {
  /** Never a thing's ref: both are named in one list of changes. The same for the same layout whatever else was changed, so a change the person made still finds it. */
  key: string
  name: string
  goal: string
  /** What put these together. */
  why: string
  tasks: PlannedTask[]
  agents: PlannedAgent[]
  /** M1303. The person's own terminals, which stand beside the agents. Nobody here is given them. */
  yours: { panelId: string; name: string }[]
}

/** What the person changed before saying yes. Things are left out first, then put elsewhere. */
export interface MoveChanges {
  /** A room's key to the name they gave it. */
  names?: Readonly<Record<string, string>>
  /** Rooms by key and things by ref that they left out. */
  without?: readonly string[]
  /** A task's, a chat's, a terminal's or a teammate's ref to a room's key. A key that starts with `own:` is a room they made. */
  put?: Readonly<Record<string, string>>
}

export interface MovePlan {
  workspaceId: string
  rooms: PlannedRoom[]
  /** Everything in the layout, in its own order, each once. */
  fates: Placement[]
  /** What was asked and not done: it names a room or a thing that is not here, the room is full, left out or one too many, or two asks were about one agent. */
  unmet: string[]
}
