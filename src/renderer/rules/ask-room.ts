import { useSyncExternalStore } from 'react'
import type { RuleConsiderResult, RuleUse } from '@shared/accept-rules'
import type { Receipt } from '@shared/receipt'

/**
 * M1140. The window's side of a room's rule: ask main whether it accepts a
 * piece of work, and keep what main said. It is here because this folder is the
 * only one that may reach the rules' doors (`accept-rules.inert.2`).
 *
 * Why a room's rule has not taken a piece is kept apart from why a written one
 * has not: both can be about the same task, and each clears only its own.
 */
export interface RoomWaiting {
  reason: string
  /** Its branch is behind yours. The builder brings it up to date and it is checked again; nothing else helps. */
  behind: boolean
  /** The room leaves this one to you, because something risky or unrecorded was done. Show it as waiting for you: nothing else will, and it never becomes a block. */
  yours: boolean
  /** When this reason was first given. */
  since: number
}

const said = new Map<string, RoomWaiting>()
const listeners = new Set<() => void>()

/** Nothing, once there is nothing to say. The clock starts again when the reason changes. */
export function noteRoom(itemId: string, now: { reason: string; behind?: true; yours?: true } | null, at: number = Date.now()): RoomWaiting | null {
  const was = said.get(itemId)
  if (now === null) {
    if (said.delete(itemId)) for (const l of [...listeners]) l()
    return null
  }
  const behind = now.behind === true, yours = now.yours === true
  if (was?.reason === now.reason && was.behind === behind && was.yours === yours) return was
  const next = { reason: now.reason, behind, yours, since: at }
  said.set(itemId, next)
  for (const l of [...listeners]) l()
  return next
}

/** The same, for what is not a component, and a number that moves when any of them does. */
export const roomWaitingOf = (itemId: string): RoomWaiting | null => said.get(itemId) ?? null
let moves = 0
listeners.add(() => { moves += 1 })
export const useRoomWaitings = (): number => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => moves)

/** Why the room's rule has not accepted this, or null. */
export function useRoomWaiting(itemId: string): RoomWaiting | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => said.get(itemId) ?? null)
}

export async function askRoom(itemId: string, receipt: Receipt): Promise<RuleConsiderResult> {
  return window.canvas.rules.consider({ itemId, receipt, room: true })
}

/** What rules have done, read now. Null when it could not be read, which is not "nothing". */
export async function readUses(): Promise<RuleUse[] | null> {
  try {
    const r = await window.canvas.rules.list()
    return r.problem === undefined && Array.isArray(r.uses) ? r.uses : null
  } catch {
    return null
  }
}
