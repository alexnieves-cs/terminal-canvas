import { useEffect, useState, useSyncExternalStore } from 'react'
import { handoverOpen, handoverState, type AgentId, type Room } from '@shared/rooms'

/**
 * M1253. WHAT WAITS FOR A PLAN, as the room's runner was last told. Nothing is kept: the runner asks again every few
 * seconds while something waits, and what it stops asking about is over.
 */
export interface Wait { itemId: string; agentId: AgentId; why: string; until: number; at: number }

/** The runner looks every four seconds. A look can take longer than that while git is busy. */
export const STALE = 15_000

let waits: readonly Wait[] = []
const listeners = new Set<() => void>()

export function noteWait(w: Wait): void {
  const was = waits.find((x) => x.itemId === w.itemId && x.agentId === w.agentId)
  waits = [...waits.filter((x) => x !== was && w.at - x.at < STALE), w]
  // Said again in the same words, nothing on the screen changes.
  if (was?.why !== w.why || w.at - was.at >= STALE) for (const l of listeners) l()
}

/** It goes on, so nobody need wait for the line to grow old. */
export function noWait(itemId: string, agentId: AgentId): void {
  const left = waits.filter((x) => x.itemId !== itemId || x.agentId !== agentId)
  if (left.length === waits.length) return
  waits = left
  for (const l of listeners) l()
}

/** One line for each piece of work that waits here: of several who could take it, the one who can soonest. */
export function waitsIn(room: Room, all: readonly Wait[], now: number): Wait[] {
  if (room.stopped !== undefined) return []
  const here = new Map<string, Wait>()
  for (const w of all) {
    if (now - w.at >= STALE) continue
    const s = handoverState(room.handovers.find((h) => h.itemId === w.itemId))
    if (!room.plan.some((p) => p.itemId === w.itemId) || !handoverOpen(s) || s.blocked !== undefined || (s.agent !== undefined && s.agent !== w.agentId)) continue
    const was = here.get(w.itemId)
    if (was === undefined || w.until < was.until) here.set(w.itemId, w)
  }
  return [...here.values()]
}

const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function useWaits(room: Room): Wait[] {
  const all = useSyncExternalStore(subscribe, () => waits, () => waits), [, again] = useState(0)
  const mine = waitsIn(room, all, Date.now()), any = mine.length > 0
  // Nobody says so when the runner only stops asking: you stopped the room, or gave the work away.
  useEffect(() => { if (!any) return undefined; const t = setInterval(() => again((n) => n + 1), STALE / 3); return () => clearInterval(t) }, [any])
  return mine
}
