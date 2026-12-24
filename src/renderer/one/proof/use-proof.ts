import { useCallback, useEffect, useMemo, useRef } from 'react'
import { handoverBegun, handoverState, type AgentId, type HandoverEvent, type HandoverStage, type HandoverState, type Room } from '@shared/rooms'
import type { PersistedWorkItem } from '@shared/work-items'
import type { Mark } from '@renderer/eight'
import { isChatPanel, isTerminalPanel } from '@renderer/panels/panels'
import { panelName } from '@renderer/palette/panel-name'
import type { AcceptOffer } from '@renderer/decisions/decisions-model'
import { useLedgerRows, useReceipt, type ReceiptRead } from '@renderer/decisions/useReceipt'
import { useRoomWaiting, type RoomWaiting } from '@renderer/rules/ask-room'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import type { OneEngine } from '../contract'
import { leftWords, offerOf, standing, stepsLeft } from './hops'
import { pricedFor } from './steps'

/**
 * M1210. EVERYTHING A PROOF SAYS, read in one place, so that the sheet and the
 * short proof shown outside the window can never tell two stories about one
 * piece of work. Lifted out of the sheet as it stood (M1141).
 */
export interface Proof extends ReceiptRead {
  item: PersistedWorkItem
  room: Room | undefined
  context: ReviewTaskContext | undefined
  events: readonly HandoverEvent[]
  state: HandoverState
  left: readonly HandoverStage[]
  /** What the room did not do, in sentences. */
  missing: string[]
  waiting: RoomWaiting | null
  line: { word: string; mark: Mark }
  offer: AcceptOffer
  accepted: boolean
  nameOf: (agent: AgentId) => string
}

export const GONE = 'An agent that has gone'
export function namerOf(engine: Pick<OneEngine, 'panels' | 'teammates'>): (agent: AgentId) => string {
  return (agent) => {
    if (agent.startsWith('t:')) return engine.teammates?.find((t) => agent === `t:${t.id}`)?.name ?? GONE
    const panel = engine.panels.find((p) => p.rect.id === agent.slice(2))
    return panel === undefined ? GONE : panelName(panel)
  }
}

export function useProof(engine: OneEngine, item: PersistedWorkItem, rooms: readonly Room[], room: Room | undefined, token: number, again: () => void): Proof {
  const context = engine.taskContextFor(item.id)
  const handover = room?.handovers.find((h) => h.itemId === item.id)
  const events = useMemo(() => handover?.events ?? [], [handover])
  const state = useMemo(() => handoverState(handover), [handover])
  const nameOf = useCallback(namerOf(engine), [engine.panels, engine.teammates]) // eslint-disable-line react-hooks/exhaustive-deps

  // Everybody who had it: whose cost is this piece's, whose is spread over more, and who has none to read.
  const chats = engine.panels.filter(isChatPanel).map((p) => p.rect.id).join('\n')
  const priced = useMemo(() => pricedFor(rooms, events, item.id, new Set(chats.split('\n'))), [rooms, events, item.id, chats])
  const unpriced = useMemo(() => priced.silent.map((a) => ({ name: nameOf(a), tool: '' })), [priced, nameOf])
  const members = engine.taskMemberships(engine.panels, [item])[0]?.members.map((m) => m.panelId) ?? []
  const rows = useLedgerRows(engine.panels.filter(isTerminalPanel).map((p) => p.rect.id), token)
  const read = useReceipt({ item, handoff: context?.handoff, context, memberIds: [...members, ...priced.ours], sharedIds: priced.shared, unpriced, panels: engine.panels, rows, token, onRefresh: again })
  const { receipt, refresh } = read

  // The lane is read when this opens and when you come back to it: nothing else says a terminal has edited it.
  const reread = useRef(refresh)
  reread.current = refresh
  useEffect(() => {
    const now = (): void => reread.current()
    now()
    window.addEventListener('focus', now)
    return () => window.removeEventListener('focus', now)
  }, [])

  const accepted = receipt.verdict === 'accepted'
  const left = stepsLeft(events, state, receipt.change)
  const waiting = useRoomWaiting(item.id)
  return {
    ...read, item, room, context, events, state, left, waiting, accepted, nameOf,
    missing: room === undefined ? [] : leftWords(left, accepted),
    line: standing(receipt, state, handoverBegun(handover), left, room === undefined || room.rule === 'ask' || waiting?.yours === true, room !== undefined),
    offer: offerOf(receipt, state, left)
  }
}
