import type { AgentId } from '../rooms'
import type { Sort, Thing } from './things'

/** M1300. The plan of a move, as data: `plan.ts` makes one, a screen shows it, and `make.ts` carries it out. */

/** How the current app opens something that stays: on its panel, on its task, or on the page that lists its kind. */
export type Opening = { panelId: string } | { itemId: string } | { page: Sort }

export type Fate =
  | { kind: 'room'; room: string; as: 'task' | 'agent' | 'card' }
  /** It is in a room from before this move, by its id. */
  | { kind: 'already'; roomId: string }
  | { kind: 'stays'; why: string; open: Opening }

export interface Placement { thing: Thing; fate: Fate }

export interface PlannedAgent { agentId: AgentId; panelId?: string; name: string }
export interface PlannedTask {
  itemId: string
  title: string
  /** Git has it. It arrives accepted, and nobody builds it again. */
  merged?: { into: string; sha: string; at: number }
}
export interface PlannedRoom {
  /** The same for the same layout, so a change the person made still finds it. */
  key: string
  name: string
  goal: string
  /** What put these together. */
  why: string
  tasks: PlannedTask[]
  agents: PlannedAgent[]
}

/** What the person changed before saying yes. */
export interface MoveChanges {
  /** A room's key to the name they gave it. */
  names?: Readonly<Record<string, string>>
  /** Rooms by key and things by ref that they left out. */
  without?: readonly string[]
  /** A task's, a chat's or a teammate's ref to a room's key. A key that starts with `own:` is a room they made. */
  put?: Readonly<Record<string, string>>
}

export interface MovePlan {
  workspaceId: string
  rooms: PlannedRoom[]
  /** Everything in the layout, in its own order, each once. */
  fates: Placement[]
  /** Changes that changed nothing: they name a room or a thing that is not here now. */
  unmet: string[]
}
