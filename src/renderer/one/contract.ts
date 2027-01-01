import type { ComponentType } from 'react'
import type { CenterPagesProps } from '@renderer/canvas/CenterPages'
import type { RoomsClient } from '@renderer/rooms/rooms-client'

/**
 * M1001. WHAT THE FIVE PARTS OF THE ONE ZOOM WINDOW AGREE ON
 * (docs/eight/RUN.md). Each part is one folder beside this file with one owner,
 * and each reaches the others only through here. The lead owns this file: ask
 * for a change in the lead's thread.
 *
 * The app underneath stays the engine. The canvas keeps running while this
 * window covers it, because the panels, the sessions, the tasks and every verb
 * that starts an agent live in its hooks. So a part never starts an agent, writes
 * a task or accepts a change by a way of its own: it calls the engine's.
 */

/** Where the person is. One camera moves between these; nothing is a page. */
export type Place =
  | { level: 'floor' }
  | { level: 'room'; roomId: string }
  /** One agent, full size, by the panel its conversation is in. `outside`: something else than a press in this window opened it, so it is shown and the keyboard is not put in it. */
  | { level: 'screen'; roomId: string; panelId: string; outside?: true }
  /** One piece of work's receipt. `itemId` is the task's, as everywhere in `@shared/rooms`. */
  | { level: 'proof'; roomId: string; itemId: string }

/** One step out. The floor is as far out as it goes. */
export function outOf(place: Place): Place {
  if (place.level === 'floor' || place.level === 'room') return { level: 'floor' }
  return { level: 'room', roomId: place.roomId }
}

/** What the canvas underneath lends. Every name is the canvas's own, under the name it has there. */
export type OneEngine = Pick<CenterPagesProps,
  | 'panels' | 'panelsRef' | 'workItems' | 'workItemsRef' | 'taskMemberships' | 'taskQueue'
  | 'taskContextFor' | 'patchWorkItem' | 'beginNewChat' | 'paletteActions' | 'teammates' | 'reloadTeammates'
  | 'presetRows' | 'pendingApprovals' | 'registry'> & {
  workspaceId: string
  workspaceName: string
  /** `load()` has been called; `get()` is null until it answers. */
  rooms: RoomsClient
}

export interface PartProps {
  engine: OneEngine
  place: Place
  /** Go there. The camera flies; the part does not animate the journey itself. */
  go: (place: Place) => void
  /** Is this part what the person is looking at? A part is told, so it can stop working when it is not. */
  shown: boolean
}

/**
 * Every part draws into a box it is given and fills it. The box may be scaled by the camera, so a
 * part measures itself with layout sizes, never with a rect on the screen.
 *
 * - `floor/`  ZF: all rooms, and the camera (`OneZoom.tsx`).
 * - `room/`   ZH: one room, and the runner that moves work between its agents.
 * - `screen/` ZV: one agent's live screen. The room draws small ones with the same component.
 * - `lead/`   ZB: the prompt bar, the lead's plan and its moves. Always there, at every level.
 * - `proof/`  ZP: the receipt, unfolded from the card it belongs to.
 *
 * The room leaves its left side to `LeadPlan` (`lead/plan.tsx`), so the plan is ZB's wherever it is drawn.
 */
export type Part = ComponentType<PartProps>

/**
 * Work that goes on whichever level the person is at. A part is only mounted
 * while it is looked at, so a runner kept inside one would stop the moment
 * somebody stepped out of the room. These draw nothing and are always mounted:
 * `room/runner.tsx` (ZH) moves work between agents, `lead/keeper.tsx` (ZB)
 * replans, `proof/rule-accept.tsx` (ZP) lands what a room's rule accepts.
 */
export type Always = ComponentType<{ engine: OneEngine }>

export interface LeadPlanProps { engine: OneEngine; roomId: string }

/** One agent's screen, at whatever size its box is. `live: false` is the still one a small tile shows. */
export interface ScreenProps {
  engine: OneEngine
  panelId: string
  live: boolean
}
export type ScreenView = ComponentType<ScreenProps>

/** M1403. The room a panel stands in: an agent of its team, or a terminal the person keeps there. */
export const roomWith = <R extends { team: readonly { agentId: string; panelId?: string }[]; yours?: readonly string[] }>(rooms: readonly R[], panelId: string): R | undefined =>
  rooms.find((r) => r.team.some((s) => s.panelId === panelId || s.agentId === `p:${panelId}`) || r.yours?.includes(panelId) === true)
