/** M1300. Moving a saved canvas into rooms: the plan of it, and carrying it out. */
export type { Fate, MoveChanges, MovePlan, Opening, Placement, PlannedAgent, PlannedRoom, PlannedTask } from './types'
export type { PanelKind, Sort, Thing } from './things'
export { OWN, planMove, runsAgent } from './plan'
export { comesOf, HELD, leadBrings, lookOver, startedOf, startsIn, type Comes, type Started } from './look-over'
export { lastMove, makeRooms, roomIdOf, unmakeRooms, type MoveTicket } from './make'
export type { MoveLook, MoveMade, MoveUndone, MovingDoor } from './door'
