import { useSyncExternalStore } from 'react'
import { NO_RULES, type AcceptRulesRead } from '@shared/accept-rules'

/**
 * M962. The rules as main holds them, read once and again on every change. A
 * window with no such door (the web build) has no rules, which is also what a
 * failed read says: nothing here can put one in force.
 *
 * `waiting` is why a rule about a finished task did not take it, so the page
 * can say so instead of leaving a rule that looks broken.
 */
export type RulesRead = AcceptRulesRead & { waiting: Readonly<Record<string, string>> }

let read: RulesRead = { ...NO_RULES, waiting: {} }
let started = false
const listeners = new Set<() => void>()
const set = (next: RulesRead): void => { read = next; for (const l of listeners) l() }

export function refreshRules(): void {
  void window.canvas?.rules?.list?.().then(
    (r) => { if (Array.isArray(r?.rules) && Array.isArray(r.uses)) set({ ...r, waiting: read.waiting }) },
    () => undefined
  )
}

export function setWaiting(itemId: string, reason: string | null): void {
  if ((read.waiting[itemId] ?? null) === reason) return
  const { [itemId]: _was, ...rest } = read.waiting
  set({ ...read, waiting: reason === null ? rest : { ...rest, [itemId]: reason } })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!started) {
    started = true
    window.canvas?.rules?.onChanged?.(refreshRules)
    refreshRules()
  }
  return () => { listeners.delete(listener) }
}

export function useRules(): RulesRead {
  return useSyncExternalStore(subscribe, () => read)
}

/** The rules that may take something now. */
export const liveRules = (r: AcceptRulesRead): AcceptRulesRead['rules'] => (r.on ? r.rules.filter((x) => x.paused !== true) : [])
