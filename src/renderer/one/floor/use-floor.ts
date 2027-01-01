import { useEffect, useMemo, useRef, useState } from 'react'
import { getChat, isAnswered, subscribeChat, useApprovals } from '@renderer/chat/chat-store'
import { chatStateInput } from '@renderer/chat/chat-model'
import { getAgentState, onAgentTransition } from '@renderer/session/agent-state-store'
import { panelState, type PanelStateWord } from '@renderer/panels/panel-state'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import { useRoomWaitings } from '@renderer/rules/ask-room'
import type { Room } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { roomFacts } from '../room/facts'
import { handsOn } from '../screen/hands'
import { useRooms } from '../use-rooms'
import { agentName, panelAgentName } from './agent-name'
import { floorRoom, outsideRooms, NOBODY, type FloorRoom, type FloorSource, type Outside } from './facts'

/** Agents change state in bursts: the floor reads them again at most this often. */
const READ_MS = 200

/** Bumped when an agent's state may have changed: a terminal's, a conversation's (an answer being written is many a second), or a session that started, slept or ended. */
function useAgentTick(registry: OneEngine['registry'], panelIds: string): number {
  const [n, setN] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    const soon = (): void => { timer.current ??= setTimeout(() => { timer.current = null; setN((v) => v + 1) }, READ_MS) }
    const off = [onAgentTransition(soon), registry.subscribe(soon), ...(panelIds === '' ? [] : panelIds.split('\n').map((id) => subscribeChat(id, soon)))]
    // Whatever changed before this listened.
    soon()
    return () => { for (const stop of off) stop(); if (timer.current !== null) clearTimeout(timer.current); timer.current = null }
  }, [registry, panelIds])
  return n
}

function stateOf(engine: OneEngine, panelId: string): PanelStateWord | undefined {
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

/** Where the floor's facts come from, as they are now. Also for whoever reads the floor once, outside React (the lead's answers). */
export function floorSource(engine: OneEngine, rooms: readonly Room[]): FloorSource {
  const { workItems } = engine
  return {
    answered: isAnswered,
    nameOf: (agentId, panelId) => agentName(engine, agentId, panelId),
    stateOf: (panelId) => stateOf(engine, panelId),
    titleOf: (itemId) => workItems.find((w) => w.id === itemId)?.title,
    roomNameOf: (roomId) => rooms.find((r) => r.id === roomId)?.name,
    factsOf: roomFacts,
    handsOn: (panelId) => handsOn(panelId) !== null
  }
}

/** Every room as the floor shows it, or null while the rooms have not been read. */
export function useFloor(engine: OneEngine): { rooms: FloorRoom[] | null; outside: Outside } {
  const rooms = useRooms(engine.rooms)
  const tick = useAgentTick(engine.registry, engine.panels.filter((p) => isChatPanel(p) || isTerminalPanel(p)).map((p) => p.rect.id).join('\n'))
  // Main leaves a finished piece to you a moment after the room recorded it, and no agent or room changes with that:
  // without this the floor went on saying that nothing needs you.
  const left = useRoomWaitings(), asks = useApprovals()
  const { panels, workItems, teammates } = engine
  return useMemo(() => {
    // Read so that a change reads the floor again: the values are in the stores.
    void tick
    void left
    void asks
    if (rooms === null) return { rooms: null, outside: NOBODY }
    const from = floorSource(engine, rooms)
    const agents = panels.filter((p) => isChatPanel(p) || isTerminalPanel(p)).map((p) => ({ panelId: p.rect.id, name: panelAgentName(engine, p.rect.id) ?? 'An agent' }))
    return { rooms: rooms.map((r) => floorRoom(r, from)), outside: outsideRooms(rooms, agents, from.stateOf) }
  }, [rooms, tick, left, asks, panels, workItems, teammates, engine.registry])
}
