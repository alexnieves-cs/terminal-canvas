import type { MoveChanges, MovePlan } from './types'

/**
 * M1301. What the window asks main about a move, and what main answers.
 *
 * Main plans, because only main holds the whole layout. The window sends what
 * the person changed and never a plan: one that came from there could name a
 * task that is not here, and it would be made into a room.
 */
export type MoveLook =
  /** `seal` stands for the rooms of this plan, and not for the list of what stays. Handed back with the yes, it says which rooms the person saw. */
  | { kind: 'plan'; plan: MovePlan; seal: string }
  /** `newer`: the canvas is there, and only a newer app can read it. */
  | { kind: 'refused'; reason: string; newer?: true }

export type MoveMade =
  | { kind: 'moved'; moveId: string; roomIds: string[] }
  /** The canvas changed between the look and the yes. This is the plan now, and nothing was made. */
  | { kind: 'changed'; plan: MovePlan; seal: string }
  | { kind: 'refused'; reason: string }

export type MoveUndone = { kind: 'undone'; roomIds: string[] } | { kind: 'refused'; reason: string }

export interface MovingDoor {
  look(workspaceId: string, changes?: MoveChanges): Promise<MoveLook>
  make(workspaceId: string, changes: MoveChanges, seal: string): Promise<MoveMade>
  undo(workspaceId: string, moveId: string): Promise<MoveUndone>
}
