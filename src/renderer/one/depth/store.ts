import { createContext, createElement, useContext, useEffect, useSyncExternalStore, type JSX, type ReactNode } from 'react'

/**
 * M1220. HOW MUCH OF EACH THING THE PERSON IS SEEING, kept by room for as long
 * as they are in it: at its floor of screens, in one of them, or in a proof.
 * A room is left when nothing of it is on the page any more. Never written to
 * disk: how far something was opened is about now, not about the work.
 */
export type DepthName = 'line' | 'short' | 'full'
export const DEPTHS: readonly DepthName[] = ['line', 'short', 'full']
export const DEPTH_WORDS: Record<DepthName, string> = { line: 'One line', short: 'Short', full: 'All of it' }

interface InRoom { all: DepthName | null; each: Map<string, DepthName>; here: number }
const rooms = new Map<string, InRoom>()
const listeners = new Set<() => void>()
const tell = (): void => { for (const l of [...listeners]) l() }
const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l) } }
function roomFor(id: string): InRoom {
  let r = rooms.get(id)
  if (r === undefined) { r = { all: null, each: new Map(), here: 0 }; rooms.set(id, r) }
  return r
}

export function depthIn(room: string, id: string, start: DepthName): DepthName {
  const r = rooms.get(room)
  return r?.each.get(id) ?? r?.all ?? start
}
export function setDepth(room: string, id: string, depth: DepthName): void {
  const r = roomFor(room)
  if (r.all === depth) r.each.delete(id)
  else r.each.set(id, depth)
  tell()
}
/** Everything in the room, and whatever comes into it next. */
export function setAllDepths(room: string, depth: DepthName): void { const r = roomFor(room); r.all = depth; r.each.clear(); tell() }
/** What everything is at, or null when things differ. */
export function allDepths(room: string): DepthName | null { const r = rooms.get(room); return r === undefined || r.each.size > 0 ? null : r.all }

/** You are in this room until the last of these is let go. A step from the room into a screen lets go of none. */
export function stayIn(room: string): () => void {
  roomFor(room).here += 1
  return () => {
    const r = roomFor(room)
    r.here -= 1
    // Not at once: a part that is drawn again lets go and takes hold in the same moment.
    setTimeout(() => { if (r.here === 0 && rooms.get(room) === r) { rooms.delete(room); tell() } }, 0)
  }
}

const Here = createContext('')
export const useDepthRoom = (): string => useContext(Here)
/** Put round whatever belongs to a room. It draws nothing. */
export function DepthRoom({ id, children }: { id: string; children: ReactNode }): JSX.Element {
  useEffect(() => stayIn(id), [id])
  return createElement(Here.Provider, { value: id }, children)
}
export function useDepthOf(room: string, id: string, start: DepthName): DepthName {
  const read = (): DepthName => depthIn(room, id, start)
  return useSyncExternalStore(subscribe, read, read)
}
export function useAllDepths(room: string): DepthName | null {
  const read = (): DepthName | null => allDepths(room)
  return useSyncExternalStore(subscribe, read, read)
}
