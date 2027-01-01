import { useSyncExternalStore } from 'react'
import { takesWork, type LeadFacts } from '@shared/lead'
import { busyWith, waitingFor, type AgentId, type Room } from '@shared/rooms'
import { TEAMMATES_MAX, type PersistedTeammate } from '@shared/teammates'
import { WORK_ITEM_STATES, type PersistedWorkItem } from '@shared/work-items'
import type { RoomsClient } from '@renderer/rooms/rooms-client'
import { getAgentState } from '@renderer/session/agent-state-store'
import { getChat } from '@renderer/chat/chat-store'
import type { OneEngine } from '../contract'
import { giveTo, unblock } from '../room/acts'
import { roomFacts } from '../room/facts'
import { repositoryOf } from './folder'
import { createDesk, folderOf, handOf, type Desk, type DeskState } from './desk'

/**
 * M1131. The one desk of a workspace in this window, joined to the engine. The
 * keeper, the plan column and the prompt bar all reach the same one, whichever
 * is drawn. The engine is read when it is used: it is a new object every render.
 */
/** The workspace whose board `workItemsRef` is now. The keeper says so, because it is mounted as long as this window is. */
let open: string | undefined
export function opened(workspaceId: string): () => void {
  open = workspaceId
  return () => { if (open === workspaceId) open = undefined }
}

const desks = new WeakMap<RoomsClient, { desk: Desk; engine: { current: OneEngine } }>()

let limit = 0
let optIn = false
let reading = false
/** `agents.maxConcurrent` and `labs.agents`, read again whenever a setting changes. */
function readLimit(): void {
  const read = (): void => { void window.canvas.settings.list().then((rows) => { const v = rows.find((r) => r.id === 'agents.maxConcurrent')?.value; limit = typeof v === 'number' && v > 0 ? v : 0; optIn = rows.find((r) => r.id === 'labs.agents')?.value === true }, () => undefined) }
  if (reading) return
  reading = true
  read()
  window.canvas.settings.onChanged(read)
}

/** The most agents Settings lets work at once. 0 is no limit. */
export const leadLimit = (): number => limit

export function deskFor(engine: OneEngine): Desk {
  const had = desks.get(engine.rooms)
  if (had !== undefined) { had.engine.current = engine; return had.desk }
  readLimit()
  const ref = { current: engine }
  const key = `tc-lead:${engine.workspaceId}`
  const item = (id: string): PersistedWorkItem | undefined => ref.current.workItemsRef.current?.find((w) => w.id === id)
  const desk = createDesk({
    rooms: engine.rooms,
    // Main first: during a switch it names the new workspace while this window still has the old one's board.
    here: async () => (await window.canvas.workspace.list()).find((w) => w.active)?.id === engine.workspaceId && open === engine.workspaceId,
    plan: (req) => window.canvas.lead.plan(req),
    teammates: window.canvas.teammate,
    repositoryOf: async (folder) => repositoryOf(folder, await window.canvas.worktree.list()),
    engines: async () => ({ facts: await window.canvas.env.engines(), optIn }),
    rosterChanged: () => ref.current.reloadTeammates(),
    addTask: (t) => { ref.current.paletteActions.addWorkItem({ ...t, state: WORK_ITEM_STATES[0] as PersistedWorkItem['state'] }) },
    removeTask: (id) => (item(id) === undefined ? { kind: 'ran' } : ref.current.paletteActions.removeWorkItem(id)),
    titleOf: (id) => item(id)?.title,
    giveTo: (roomId, itemId, agent) => giveTo(ref.current, roomId, itemId, agent),
    unblock: (roomId, itemId) => unblock(ref.current, roomId, itemId),
    limit: () => limit,
    store: { read: () => localStorage.getItem(key), write: (text) => localStorage.setItem(key, text) },
    now: () => Date.now(),
    newId: () => crypto.randomUUID()
  })
  desks.set(engine.rooms, { desk, engine: ref })
  return desk
}

export const useDesk = (desk: Desk): DeskState => useSyncExternalStore(desk.subscribe, desk.get)

/** Every panel an agent may be talking in: where its seat says it is, and a teammate's own chats. */
function panelsOf(engine: OneEngine, agent: AgentId, teammates: readonly PersistedTeammate[]): string[] {
  const seats = (engine.rooms.get() ?? []).flatMap((r) => r.team.flatMap((s) => (s.agentId === agent && s.panelId !== undefined ? [s.panelId] : [])))
  return [...new Set([...seats, ...(teammates.find((t) => `t:${t.id}` === agent)?.chats ?? [])])]
}
/** In a turn, or asking: either way it is not idle. */
const inTurn = (panelId: string): boolean => {
  const terminal = getAgentState(panelId), snap = getChat(panelId).snapshot, chat = snap?.status
  return terminal === 'busy' || terminal === 'starting' || terminal === 'wants-you' || chat === 'streaming' || chat === 'starting' || (snap?.pending.length ?? 0) > 0
}

/** What the lead may know when it looks. */
export function factsFor(engine: OneEngine, teammates: readonly PersistedTeammate[]): LeadFacts {
  const items = engine.workItemsRef.current ?? []
  const placeOf = (room: Room): string | undefined => deskFor(engine).get().folders[room.id] ?? folderOf(room, teammates)
  return {
    waiting: (room) => waitingFor(room, roomFacts(room)),
    task: (id) => { const w = items.find((i) => i.id === id); return w === undefined ? undefined : { title: w.title, checks: w.checks ?? [] } },
    roster: (room) => { const folder = placeOf(room); return teammates.slice(0, TEAMMATES_MAX).map((t) => handOf(t, folder)) },
    folder: placeOf,
    takes: (agent) => takesWork(agent, (id) => teammates.some((t) => t.id === id)),
    working: (agent) => panelsOf(engine, agent, teammates).some(inTurn) || (engine.rooms.get() ?? []).some((r) => busyWith(r, agent) !== undefined),
    nameOf: (agent) => teammates.find((t) => `t:${t.id}` === agent)?.name || 'An agent',
    limit
  }
}
