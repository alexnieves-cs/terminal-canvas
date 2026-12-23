import { useSyncExternalStore } from 'react'
import { labOn } from '@renderer/labs/useLabs'
import type { ReleaseAnswer } from '@renderer/session/hands'
import type { Registry } from '@renderer/session/session-registry'

/**
 * M1121. WHO HAS THE CONTROLS, for everything that draws an agent. The answer
 * itself lives where typing is decided (the session registry); this is the
 * window's one place to ask by panel, and to take and give.
 */
export interface Hands { since: number }

const held = new Map<string, Hands>()
const listeners = new Set<() => void>()
const tell = (): void => { for (const l of [...listeners]) l() }
let watched: Registry | null = null

/** The registry can end it without us (the panel closed, the agent was restarted), so it is read back on every change. */
function watch(registry: Registry): void {
  if (watched === registry) return
  watched = registry
  let off = false
  const look = (): void => {
    let changed = false
    for (const id of [...held.keys()]) if (!registry.get(id)?.held) { held.delete(id); changed = true }
    if (changed) tell()
    // This window was turned off, and the current app has no way to hand back. Not over words that are
    // not sent yet: it goes back when they are, which the registry says.
    if (off) for (const id of [...held.keys()]) handBack(registry, id)
  }
  registry.subscribe(look)
  // `labOn` re-reads on the same event and answers a moment later, however long that takes.
  window.canvas.settings.onChanged(() => { void window.canvas.settings.list().then(() => setTimeout(() => { off = !labOn('oneZoom'); look() }, 50)) })
}

export function takeOver(registry: Registry, panelId: string): boolean {
  watch(registry)
  if (!registry.hold(panelId)) return false
  held.set(panelId, { since: registry.get(panelId)?.held?.since ?? Date.now() })
  tell()
  return true
}

export function handBack(registry: Registry, panelId: string, options?: { anyway?: boolean }): ReleaseAnswer {
  const answer = registry.release(panelId, options)
  if (answer.kind !== 'unsent' && held.delete(panelId)) tell()
  return answer
}

/** Has the person taken this agent over? For an event handler or a rule. */
export function handsOn(panelId: string): Hands | null { return held.get(panelId) ?? null }
export function useHands(panelId: string): Hands | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => handsOn(panelId))
}
