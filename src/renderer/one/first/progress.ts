import { useSyncExternalStore } from 'react'

/**
 * M1293. HOW FAR SOMEBODY IS THROUGH THEIR FIRST ROOM: which room it is, and
 * what has been said about it. Each thing is said once, in that room only, and
 * a second room is never explained. Kept on this computer, so a window that is
 * closed in the middle goes on where it was.
 */
export const HINTS = ['plan', 'ask', 'break', 'fix', 'proof'] as const
export type HintId = (typeof HINTS)[number]
export interface First { roomId: string; said: HintId[]; /** The practice project it works in, while its picture has not been seen. */ picture?: string }

const KEY = 'tc-first-steps'
let now: First | null | undefined
const listeners = new Set<() => void>()
const listen = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f) } }

/** What was stored may be anything. What cannot be read is a first room that is over. */
function read(text: string | null): First | null | undefined {
  if (text === null) return undefined
  try {
    const v = JSON.parse(text) as Partial<First> | null
    if (v === null || typeof v !== 'object' || typeof v.roomId !== 'string') return null
    return { roomId: v.roomId, said: HINTS.filter((h) => Array.isArray(v.said) && v.said.includes(h)), ...(typeof v.picture === 'string' ? { picture: v.picture } : {}) }
  } catch { return null }
}
/** Undefined: there has not been one. Null: it is behind them. */
function first(): First | null | undefined {
  if (now === undefined) { try { now = read(localStorage.getItem(KEY)) } catch { now = undefined } }
  return now
}
function set(next: First | null): void {
  now = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* it is remembered until the window closes */ }
  for (const f of listeners) f()
}

export const useFirst = (): First | null | undefined => useSyncExternalStore(listen, first)
/** A room was seen. `fresh`: it was made in front of us, where there were none. Otherwise they had one already, and nothing is explained. */
export function roomSeen(roomId: string, fresh: boolean): void { if (first() === undefined) set(fresh ? { roomId, said: [] } : null) }
export function pictureOf(roomId: string, dir: string): void { const f = first(); if (f != null && f.roomId === roomId) set({ ...f, picture: dir }) }
export function said(id: HintId): void { const f = first(); if (f != null && !f.said.includes(id)) set({ ...f, said: [...f.said, id] }) }
export function firstIsOver(): void { if (first() != null) set(null) }
