import { useEffect, useMemo, useRef, useState } from 'react'
import { getChat, subscribeChat } from '@renderer/chat/chat-store'
import { chatStateInput } from '@renderer/chat/chat-model'
import { getAgentState, onAgentTransition } from '@renderer/session/agent-state-store'
import { panelName } from '@renderer/palette/panel-name'
import { panelState, type PanelStateWord } from '@renderer/panels/panel-state'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import type { Room } from '@shared/rooms'
import type { OneEngine } from '../contract'
import { roomFacts } from '../room/facts'
import { useRooms } from '../use-rooms'
import { floorRoom, type FloorRoom, type FloorSource } from './facts'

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

/** Every room as the floor shows it, or null while the rooms have not been read. */
export function useFloor(engine: OneEngine): FloorRoom[] | null {
  const rooms = useRooms(engine.rooms)
  const tick = useAgentTick(engine.registry, (rooms ?? []).flatMap((r) => r.team.flatMap((s) => (s.panelId === undefined ? [] : [s.panelId]))).join('\n'))
  const { panels, workItems, teammates } = engine
  return useMemo(() => {
    // Read so that a change reads the floor again: the values are in the stores.
    void tick
    if (rooms === null) return null
    const from: FloorSource = {
      nameOf: (agentId, panelId) => {
        if (agentId.startsWith('t:')) return teammates?.find((t) => t.id === agentId.slice(2))?.name
        const panel = panels.find((p) => p.rect.id === (panelId ?? agentId.slice(2)))
        return panel === undefined ? undefined : panelName(panel)
      },
      stateOf: (panelId) => stateOf(engine, panelId),
      titleOf: (itemId) => workItems.find((w) => w.id === itemId)?.title,
      roomNameOf: (roomId) => rooms.find((r: Room) => r.id === roomId)?.name,
      factsOf: roomFacts
    }
    return rooms.map((r) => floorRoom(r, from))
  }, [rooms, tick, panels, workItems, teammates, engine.registry])
}
