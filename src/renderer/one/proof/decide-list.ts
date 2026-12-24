import { askId, readId, workId, type DecideItem, type DecideRoom } from '@shared/decide'
import { busyWith, type AgentId, type Room, type WaitingItem } from '@shared/rooms'
import { PLAN_TOOL } from '@shared/transcript'
import { getChat, isAnswered } from '@renderer/chat/chat-store'
import { approvalAction, chatStateInput } from '@renderer/chat/chat-model'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import { panelState, type PanelStateWord } from '@renderer/panels/panel-state'
import { getAgentState } from '@renderer/session/agent-state-store'
import type { OneEngine } from '../contract'
import { floorRoom, outsideRooms, type FloorSource } from '../floor/facts'
import { isQuestion, roomFacts } from '../room/facts'
import { bringerOf } from '../room/view'
import { handsOn } from '../screen/hands'
import { GONE, namerOf } from './use-proof'

/**
 * M1210. WHAT WAITS FOR YOU, as a list for a place that is not this window. The
 * rooms' own count (`waitingFor`) and the floor's, never a third: a phone that
 * says "nothing" while the floor says "one" is worse than no phone.
 */
export interface DecideListing { items: DecideItem[]; rooms: DecideRoom[] }

/** The broker's own question about a sign-in (`main/agent-session.ts`). It names a credential, so it is answered where you can see which. */
const SIGN_IN = 'tc-ext-'
/** An agent that needs you for something no request says: a terminal's own question. */
const STATE = '-'

const stateOf = (engine: OneEngine, panelId: string): PanelStateWord | undefined => {
  const panel = engine.panels.find((p) => p.rect.id === panelId)
  if (panel === undefined) return undefined
  if (isChatPanel(panel)) {
    const chat = getChat(panelId)
    const input = chatStateInput(chat.snapshot, chat.turns.length > 0)
    return panelState({ kind: 'chat', status: undefined, dormant: false, ...(input === undefined ? {} : { chat: input }) }, undefined)
  }
  if (!isTerminalPanel(panel)) return undefined
  const session = engine.registry.get(panelId)
  return panelState({ kind: 'terminal', status: session?.status, dormant: session?.dormant === true }, getAgentState(panelId))
}

type Pending = NonNullable<ReturnType<typeof getChat>['snapshot']>['pending'][number]

/** One request, as somebody away from the screen meets it. */
function askItem(panelId: string, p: Pending, who: string, room?: DecideItem['room']): DecideItem {
  const at = { id: askId(panelId, p.requestId), who, ...(room === undefined ? {} : { room }) }
  if (p.requestId.startsWith(SIGN_IN)) return { ...at, kind: 'sign-in', title: `${who} asks to use a sign-in`, why: 'Answer it in the app, where you can see which one' }
  if (p.toolName === PLAN_TOOL) return { ...at, kind: 'plan', title: `${who} has a plan for you to approve`, why: 'Read it in the app' }
  if (isQuestion(p.toolName)) return { ...at, kind: 'question', title: `${who} asks you a question`, why: 'Answer it in the app' }
  return { ...at, kind: 'request', title: `${who} asks to use ${p.toolName}`, why: approvalAction(p.input).action }
}

export function decideList(engine: OneEngine, rooms: readonly Room[]): DecideListing {
  const nameOf = namerOf(engine)
  const titleOf = (itemId: string): string | undefined => engine.workItems.find((w) => w.id === itemId)?.title
  const source: FloorSource = {
    nameOf: (agent, panelId) => { const n = nameOf(agent.startsWith('t:') || panelId === undefined ? agent : `p:${panelId}`); return n === GONE ? undefined : n },
    stateOf: (panelId) => stateOf(engine, panelId), titleOf, roomNameOf: (id) => rooms.find((r) => r.id === id)?.name,
    factsOf: roomFacts, handsOn: (panelId) => handsOn(panelId) !== null
  }
  const work: DecideItem[] = [], asks: DecideItem[] = []
  const pendingIn = (panelId: string): Pending[] => (getChat(panelId).snapshot?.pending ?? []).filter((p) => !isAnswered(panelId, p.requestId))
  /** It says it needs you, and no request of its own says for what. */
  const needy = (panelId: string, who: string, word: string, room?: DecideItem['room']): void => {
    if (pendingIn(panelId).length === 0) asks.push({ id: askId(panelId, STATE), kind: 'question', title: `${who} needs you`, why: `${word}. Answer it in the app`, who, ...(room === undefined ? {} : { room }) })
  }

  const shown = rooms.map((room): DecideRoom => {
    const floor = floorRoom(room, source), at = { id: room.id, name: room.name }
    if (room.reviewed === false) return { ...at, goal: room.goal, state: 'Nobody has looked this room over yet. Look it over in the app first.' }
    const name = (a: AgentId): string => floor.agents.find((x) => x.id === a)?.name ?? nameOf(a)
    /** By agent too: two conversations can number their requests alike. */
    const asked = new Set<string>()
    for (const w of floor.waiting) {
      if (!('itemId' in w)) { asked.add(`${w.agentId}/${'requestId' in w ? w.requestId : w.questionId}`); continue }
      const item = engine.workItems.find((i) => i.id === w.itemId)
      // Merged a moment ago, and the room has not written it down yet.
      if (item === undefined || item.merged !== undefined) continue
      work.push(workItem(room, w, item.title, at, name))
    }
    for (const seat of room.team) {
      if (seat.lentTo !== undefined || seat.panelId === undefined) continue
      const panelId = seat.panelId
      // The room's rule answers for an agent at work. One with nothing to do, in your hands, or in a room you stopped has nobody to answer it but you.
      const alone = room.stopped !== undefined || busyWith(room, seat.agentId) === undefined || handsOn(panelId) !== null
      for (const p of pendingIn(panelId)) if (asked.has(`${seat.agentId}/${p.requestId}`) || alone) asks.push(askItem(panelId, p, name(seat.agentId), at))
    }
    for (const a of floor.asking) if (a.panelId !== undefined) needy(a.panelId, a.name, a.word, at)
    const line = floor.line
    return { ...at, goal: room.goal, state: line.who === undefined ? line.text : `${line.who} ${line.text}` }
  })

  // A room nobody has looked over speaks for nobody: what its agents ask was asked before it, or outside it, and still waits.
  const looked = rooms.filter((r) => r.reviewed !== false)
  const seated = new Set(looked.flatMap((r) => r.team.flatMap((s) => (s.panelId === undefined ? [] : [s.panelId]))))
  for (const p of engine.panels) {
    const id = p.rect.id
    if (seated.has(id) || (!isChatPanel(p) && !isTerminalPanel(p))) continue
    const who = nameOf(`p:${id}`)
    if (isChatPanel(p)) for (const q of pendingIn(id)) asks.push(askItem(id, q, who))
    if (outsideRooms(looked, [{ panelId: id, name: who }], source.stateOf).needs.length > 0) needy(id, who, source.stateOf(id)?.word ?? '')
  }
  return { items: [...work.sort((a, b) => (a.since ?? 0) - (b.since ?? 0)), ...asks], rooms: shown }
}

function workItem(room: Room, w: Extract<WaitingItem, { itemId: string }>, title: string, at: NonNullable<DecideItem['room']>, name: (a: AgentId) => string): DecideItem {
  const by = bringerOf(room, w)
  return { id: workId(w.itemId), kind: w.kind === 'decide' ? 'work' : 'stopped', title, why: w.why, room: at, since: w.since, ...(by === undefined ? {} : { who: name(by) }) }
}

/** M1213. The next piece of work in this room that waits for you, by the same list. */
export function nextIn(engine: OneEngine, rooms: readonly Room[], roomId: string, but: string): { itemId: string; title: string } | null {
  for (const i of decideList(engine, rooms).items) {
    const id = i.kind === 'work' && i.room?.id === roomId ? readId(i.id) : null
    if (id !== null && 'itemId' in id && id.itemId !== but) return { itemId: id.itemId, title: i.title }
  }
  return null
}
