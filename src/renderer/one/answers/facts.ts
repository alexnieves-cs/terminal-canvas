import { bindCheckFreshness, checksFromLedger, checksFromWatchers, type CheckRecord } from '@shared/check-evidence'
import type { AgentNow, AnswerFacts, Name, Spent, TaskNow } from '@shared/answers'
import { receiptOf } from '@shared/receipt'
import type { ReviewIdentity } from '@shared/review-identity'
import { busyWith, handoverState, waitingFor, type AgentId, type Room } from '@shared/rooms'
import type { RunRow } from '@shared/run-ledger'
import { approvals, getChat } from '@renderer/chat/chat-store'
import { chatStateInput } from '@renderer/chat/chat-model'
import { panelName } from '@renderer/palette/panel-name'
import { panelState, type PanelStateWord } from '@renderer/panels/panel-state'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import { getAgentState } from '@renderer/session/agent-state-store'
import { getWatch } from '@renderer/watcher/watcher-store'
import type { OneEngine, Place } from '../contract'
import { floorRoom, type FloorSource } from '../floor/facts'
import { deskFor } from '../lead/desk-for'
import { stepOf } from '../lead/words'
import { leftWords, stepsLeft } from '../proof/hops'
import { goes } from '../proof/steps'
import { roomFacts } from '../room/facts'
import { going } from '../room/still'
import { handsOn } from '../screen/hands'
import { answersOf } from './store'

/**
 * M1232. WHAT THE ANSWERS ARE MADE FROM, read out of the engine in one place.
 *
 * Nothing is worked out again here: a task's line is the plan's (`stepOf`), its
 * receipt is the proof's (`receiptOf`), an agent's state is its panel's, and
 * what waits is the room's. An answer that said something else than the surface
 * its source opens would be worse than none.
 *
 * Two parts, because two of the facts are behind the bridge. `readRuns` asks
 * main what ran and what the folders hold now. `factsNow` is everything, made
 * at once from that and what is in the window.
 */
export interface Runs { rows: RunRow[] | null; now: ReadonlyMap<string, ReviewIdentity | undefined> }
export const NO_RUNS: Runs = { rows: null, now: new Map() }

const ROWS_PER_PANEL = 200
const keyOf = (cwd: string, base: string): string => `${cwd}\0${base}`

/** The tasks some room knows. */
const itemsIn = (rooms: readonly Room[]): string[] => [...new Set(rooms.flatMap((r) => [...r.plan.map((w) => w.itemId), ...r.handovers.map((h) => h.itemId)]))]

export async function readRuns(engine: OneEngine): Promise<Runs> {
  const ids = engine.panelsRef.current.filter(isTerminalPanel).map((p) => p.rect.id)
  const settled = await Promise.allSettled(ids.map((id) => window.canvas.ledger.list(id, ROWS_PER_PANEL)))
  // Every read failing is "not read", never "nothing ran".
  const rows = settled.length > 0 && settled.every((r) => r.status === 'rejected') ? null : settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  const tested = itemsIn(engine.rooms.get() ?? []).flatMap((id) => checksOf(engine, id, rows) ?? []).flatMap((c) => (c.tested === undefined ? [] : [{ root: c.context.cwd, base: c.tested.base }]))
  const once = [...new Map(tested.map((t) => [keyOf(t.root, t.base), t])).entries()]
  const now = await Promise.all(once.map(async ([key, t]) => [key, (await window.canvas.review.identity(t).catch(() => null)) ?? undefined] as const))
  return { rows, now: new Map(now) }
}

/** What ran in a task's own folder, as `useLaneChecks` puts it together. Null: not read, or it has no folder. */
function checksOf(engine: OneEngine, itemId: string, rows: RunRow[] | null): CheckRecord[] | null {
  const context = engine.taskContextFor(itemId)
  if (rows === null || context === undefined || context.lanePath === '') return null
  const watchers = context.watchers ?? [], ids = new Set(watchers.map((w) => w.id))
  return [
    ...checksFromLedger(rows, context.lanePath).filter((c) => !ids.has(c.panelId)),
    ...checksFromWatchers(watchers.map((w) => {
      const s = getWatch(w.id)
      return { id: w.id, cwd: w.cwd, command: w.command, args: w.args, status: s.status, exitCode: s.exitCode, signal: s.signal, startedAt: s.startedAt, endedAt: s.endedAt, tested: s.tested, outputId: s.outputId }
    }), context.lanePath)
  ]
}

function stateOf(engine: OneEngine, panelId: string): PanelStateWord | undefined {
  const panel = engine.panels.find((p) => p.rect.id === panelId)
  if (panel === undefined) return undefined
  if (isChatPanel(panel)) {
    const chat = getChat(panelId), input = chatStateInput(chat.snapshot, chat.turns.length > 0)
    return panelState({ kind: 'chat', status: undefined, dormant: false, ...(input === undefined ? {} : { chat: input }) }, undefined)
  }
  if (!isTerminalPanel(panel)) return undefined
  const session = engine.registry.get(panelId)
  return panelState({ kind: 'terminal', status: session?.status, dormant: session?.dormant === true }, getAgentState(panelId))
}

const nameIn = (engine: OneEngine) => (agent: AgentId, panelId?: string): string | undefined => {
  if (agent.startsWith('t:')) return engine.teammates?.find((t) => t.id === agent.slice(2))?.name
  const panel = engine.panels.find((p) => p.rect.id === (panelId ?? agent.slice(2)))
  return panel === undefined ? undefined : panelName(panel)
}

function sourceOf(engine: OneEngine, rooms: readonly Room[]): FloorSource {
  return {
    nameOf: nameIn(engine), stateOf: (panelId) => stateOf(engine, panelId), titleOf: (id) => engine.workItems.find((w) => w.id === id)?.title,
    roomNameOf: (id) => rooms.find((r) => r.id === id)?.name, factsOf: roomFacts, handsOn: (panelId) => handsOn(panelId) !== null
  }
}

/** The person's own days: midnight to midnight here, however long daylight saving makes one. */
export function dayOf(at: number): { from: number; to: number } {
  const d = new Date(at)
  return { from: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), to: new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime() }
}

/** Undefined while the rooms have not been read: then there is no record to answer from. */
export function factsNow(engine: OneEngine, runs: Runs, now = Date.now()): AnswerFacts | undefined {
  const rooms = engine.rooms.get()
  if (rooms === null) return undefined
  const from = sourceOf(engine, rooms), floors = new Map(rooms.map((r) => [r.id, floorRoom(r, from)]))
  const open = new Set(approvals().map((a) => a.requestId))
  // One you have just answered is still in the facts until the agent has heard it.
  const waits = new Map(rooms.map((r) => [r.id, waitingFor(r, roomFacts(r)).filter((w) => (w.kind === 'request' ? open.has(w.requestId) : w.kind === 'question' ? open.has(w.questionId) : true))]))
  const nameOf = (agent: string): string => from.nameOf(agent, undefined) ?? 'An agent no longer here'
  const tasks = new Map<string, TaskNow | undefined>()
  return {
    now, day: dayOf, rooms,
    waiting: (room) => waits.get(room.id) ?? [],
    asking: (room) => (floors.get(room.id)?.asking ?? []).map((a) => a.id),
    agent: (room, id): AgentNow => {
      const a = floors.get(room.id)?.agents.find((x) => x.id === id)
      return { name: a?.name ?? nameOf(id), ...(a?.panelId === undefined ? {} : { panelId: a.panelId }), word: a?.word ?? 'not in this room now', mark: a?.mark ?? 'idle' }
    },
    task: (id) => {
      if (!tasks.has(id)) tasks.set(id, taskNow(engine, rooms, runs, id, nameOf, from.titleOf, waits))
      return tasks.get(id)
    },
    spent: spentIn(engine, rooms, nameIn(engine))
  }
}

function taskNow(engine: OneEngine, rooms: readonly Room[], runs: Runs, id: string, nameOf: (a: string) => string, titleOf: (id: string) => string | undefined, waits: ReadonlyMap<string, ReturnType<typeof waitingFor>>): TaskNow | undefined {
  const item = engine.workItems.find((w) => w.id === id)
  if (item === undefined) return undefined
  const room = rooms.find((r) => r.plan.some((w) => w.itemId === id)) ?? [...rooms].reverse().find((r) => r.handovers.some((h) => h.itemId === id))
  const handoff = engine.taskContextFor(id)?.handoff, changes = handoff?.changes, checks = checksOf(engine, id, runs.rows)
  // No folder read is no receipt: one made from nothing would say that nothing changed.
  const receipt = changes === undefined && item.merged === undefined ? undefined : receiptOf({ item, ...(handoff === undefined ? {} : { handoff }), checks: checks === null ? null : bindCheckFreshness(checks, (base, cwd) => { const k = keyOf(cwd, base); return runs.now.has(k) ? runs.now.get(k) : null }) })
  const rest = { title: item.title, ...(changes === undefined ? {} : { changed: { files: changes.files, added: changes.added, removed: changes.removed } }), ...(receipt === undefined ? {} : { receipt }) }
  if (room === undefined) return { ...rest, line: 'No room has it', mark: 'idle', missing: [] }
  const step = stepOf(room, room.plan.find((w) => w.itemId === id) ?? { itemId: id }, item.title, nameOf, titleOf, waits.get(room.id) ?? [], (agent) => room.team.some((s) => s.agentId === agent && s.panelId !== undefined && going(s.panelId)))
  const h = room.handovers.find((x) => x.itemId === id), state = handoverState(h)
  return { ...rest, line: step.line, mark: step.mark, missing: leftWords(stepsLeft(h?.events ?? [], state, receipt?.change), state.accepted !== undefined) }
}

/** Each conversation once, with everything it worked on, and the lead's own thinking. */
function spentIn(engine: OneEngine, rooms: readonly Room[], nameOf: (agent: AgentId, panelId?: string) => string | undefined): Spent[] {
  const at = new Map<string, { agent?: AgentId; rooms: Set<string>; items: Set<string> }>()
  const of = (panelId: string): { agent?: AgentId; rooms: Set<string>; items: Set<string> } => { let x = at.get(panelId); if (x === undefined) at.set(panelId, x = { rooms: new Set(), items: new Set() }); return x }
  for (const r of rooms) {
    for (const s of r.team) if (s.panelId !== undefined) { const x = of(s.panelId); x.agent ??= s.agentId; if (s.lentTo === undefined) x.rooms.add(r.id) }
    for (const h of r.handovers) for (const g of goes(h.events, 0)) { const x = of(g.panelId); x.agent ??= g.agent; x.rooms.add(r.id); x.items.add(h.itemId) }
  }
  const out: Spent[] = []
  for (const p of engine.panels) {
    const id = p.rect.id, did = at.get(id), chat = isChatPanel(p) ? getChat(id) : undefined
    if (chat === undefined && !(isTerminalPanel(p) && did !== undefined)) continue
    const usd = chat?.snapshot?.costUsd ?? chat?.meta?.costUsd
    // Nothing said in it and nothing given to it: it has not begun, so there is nothing it failed to report.
    if (usd === undefined && (did?.items.size ?? 0) === 0 && (chat?.turns.length ?? 0) === 0) continue
    out.push({ name: (did?.agent === undefined ? undefined : nameOf(did.agent, id)) ?? panelName(p), ...(did?.agent === undefined ? {} : { agentId: did.agent }), panelId: id, roomIds: [...did?.rooms ?? []], itemIds: [...did?.items ?? []], ...(usd === undefined ? {} : { usd }) })
  }
  for (const [roomId, usd] of Object.entries(deskFor(engine).get().costs)) if (usd > 0 && rooms.some((r) => r.id === roomId)) out.push({ name: 'The lead', roomIds: [roomId], itemIds: [], usd })
  const asked = answersOf(engine.workspaceId).get().spent
  if (asked > 0) out.push({ name: 'Questions to the lead', roomIds: [], itemIds: [], usd: asked })
  return out
}

/** Everything here that has a name somebody may type. */
export function namesNow(engine: OneEngine): Name[] {
  const rooms = engine.rooms.get() ?? [], nameOf = nameIn(engine), out: Name[] = []
  for (const r of rooms) {
    out.push({ text: r.name, kind: 'room', id: r.id })
    for (const s of r.team) { const text = nameOf(s.agentId, s.panelId); if (text !== undefined && s.lentTo === undefined) out.push({ text, kind: 'agent', id: s.agentId }) }
  }
  for (const id of itemsIn(rooms)) {
    const text = engine.workItems.find((w) => w.id === id)?.title, room = rooms.find((r) => r.plan.some((w) => w.itemId === id)) ?? rooms.find((r) => r.handovers.some((h) => h.itemId === id))
    if (text !== undefined && room !== undefined) out.push({ text, kind: 'work', id, roomId: room.id })
  }
  return out
}

/** What "this" is, where the person stands. */
export function hereOf(engine: OneEngine, place: Place, at = Date.now()): { at: number; roomId?: string; itemId?: string; agentId?: AgentId } {
  if (place.level === 'floor') return { at }
  if (place.level === 'proof') return { at, roomId: place.roomId, itemId: place.itemId }
  const room = place.level === 'screen' ? engine.rooms.get()?.find((r) => r.id === place.roomId) : undefined
  const agentId = place.level === 'screen' ? room?.team.find((s) => s.panelId === place.panelId)?.agentId : undefined
  const itemId = room === undefined || agentId === undefined ? undefined : busyWith(room, agentId)
  return { at, roomId: place.roomId, ...(agentId === undefined ? {} : { agentId }), ...(itemId === undefined ? {} : { itemId }) }
}
