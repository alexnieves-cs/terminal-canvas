/**
 * M703. What the wire layer draws that is not the graph itself: when each
 * wire last carried a value (the flow pulse), the agents table as it was
 * last read (the agents panel shows it), and the refusal the last dropped
 * wire got. A tiny store, read with useSyncExternalStore.
 */
import { useSyncExternalStore } from 'react'
import type { AgentsRow } from './wire-sources'

export interface Refusal { reason: string; x: number; y: number; at: number; replace?: () => void }

export interface WireView {
  /** Wire id → when it last carried a value (ms). */
  flowedAt: Readonly<Record<string, number>>
  /** Wire id → how many values it has carried since the canvas opened. */
  carried: Readonly<Record<string, number>>
  agents: readonly AgentsRow[]
  refusal: Refusal | null
}

let state: WireView = { flowedAt: {}, carried: {}, agents: [], refusal: null }
const listeners = new Set<() => void>()

export const wireStore = {
  get: (): WireView => state,
  set: (fn: (s: WireView) => WireView): void => {
    const next = fn(state)
    if (next === state) return
    state = next
    for (const l of [...listeners]) l()
  },
  sub: (l: () => void): (() => void) => {
    listeners.add(l)
    return () => { listeners.delete(l) }
  }
}

export function useWireView(): WireView {
  return useSyncExternalStore(wireStore.sub, wireStore.get, wireStore.get)
}

export function markFlowed(ids: readonly string[], at: number): void {
  if (ids.length === 0) return
  wireStore.set((s) => {
    const flowedAt = { ...s.flowedAt }
    const carried = { ...s.carried }
    for (const id of ids) { flowedAt[id] = at; carried[id] = (carried[id] ?? 0) + 1 }
    return { ...s, flowedAt, carried }
  })
}

export function showRefusal(r: Refusal | null): void {
  wireStore.set((s) => ({ ...s, refusal: r }))
}

let agentsAdder: (() => string) | null = null
/** useWires registers the canvas's door; null removes it. */
export function setAgentsAdder(fn: (() => string) | null): void { agentsAdder = fn }
/** Add the agents source to the canvas; its id, or null when no canvas is listening. */
export function addAgentsPanel(): string | null { return agentsAdder === null ? null : agentsAdder() }
