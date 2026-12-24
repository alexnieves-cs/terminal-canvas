import { useSyncExternalStore } from 'react'
import type { OneEngine } from '../contract'

/**
 * M1291. WHO THE FIRST CARD IS FOR: somebody with no rooms, nothing on the
 * canvas, and who has neither had a room nor put this card away on this
 * computer. Anybody else with no rooms has work to bring over, and the moving
 * lane shows them that instead; it asks this same question, so the two are
 * never on the floor together.
 *
 * Not asked: whether they used 7.x. Everybody who can turn the new window on
 * has been through 7.x's setup, so that would be nobody. (Ask again when `labs.oneZoom` is on for everybody.) Somebody with work in
 * another workspace can see the card in an empty one, and "Not now" ends it.
 *
 * False while the rooms are not read yet. Reads only.
 */
export function isNewHere(engine: Pick<OneEngine, 'rooms' | 'panels' | 'workItems'>): boolean {
  return engine.rooms.get()?.length === 0 && engine.panels.length === 0 && engine.workItems.length === 0 && !behindThem()
}

/** The same answer in a component, drawn again when the card is put away. */
export function useNewHere(engine: Pick<OneEngine, 'rooms' | 'panels' | 'workItems'>): boolean {
  useSyncExternalStore(listen, behindThem)
  return isNewHere(engine)
}

/** Of this computer and not of a workspace: a second workspace is not a second first time. */
const KEY = 'tc-first-room'
let behind: boolean | undefined
const listeners = new Set<() => void>()
const listen = (f: () => void): (() => void) => { listeners.add(f); return () => { listeners.delete(f) } }
const behindThem = (): boolean => {
  if (behind === undefined) { try { behind = localStorage.getItem(KEY) !== null } catch { behind = false } }
  return behind
}
/** A first room was made, or the card was put away. If storage refuses, it is remembered until the window closes. */
export function firstIsBehind(): void {
  if (behindThem()) return
  behind = true
  try { localStorage.setItem(KEY, '1') } catch { /* asked again next time */ }
  for (const f of listeners) f()
}
