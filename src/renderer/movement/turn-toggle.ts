import { useSyncExternalStore } from 'react'

/**
 * M920. Whether the window is turned over. One bit, written by the chord, the
 * palette row, the top bar's button and Escape, and read by Canvas (which
 * makes the front inert) and the stage (which draws the back), so the front
 * can never be left dead with no back over it.
 *
 * Not persisted: the back is a way of looking, and an app that reopened on it
 * would hide the work from someone who had not asked. No three.js here, so
 * first-chunk code may import it.
 */
let turned = false
const listeners = new Set<() => void>()

export function isTurned(): boolean {
  return turned
}

export function setTurned(next: boolean): void {
  if (next === turned) return
  turned = next
  for (const l of listeners) l()
}

export function toggleTurned(): void {
  setTurned(!turned)
}

export function useTurned(): boolean {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, isTurned, () => false)
}
