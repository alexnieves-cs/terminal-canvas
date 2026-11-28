/**
 * M702. The renderer's kit state: main's kit rows (read over kits:list,
 * re-read on kits:changed), the review sheet's open/closed, and each kit
 * panel's supervised run, status line and GPU slot.
 *
 * Main owns the switches. This store only mirrors them; the sheet's Turn on
 * and Keep off are the one write, and they go through main (kits:set).
 */
import { useSyncExternalStore } from 'react'
import type { KitAddReply, KitRow, KitSetResult } from '@shared/panel-kits'
import type { KitRun } from '@shared/studio/kit-supervisor'

export interface KitsState {
  rows: readonly KitRow[]
  loaded: boolean
  /** The review sheet: open, and the kit it scrolls to (or none). */
  sheet: { open: boolean; focus: string | null }
  /** Per kit PANEL id. */
  runs: Readonly<Record<string, KitRun>>
  status: Readonly<Record<string, string>>
  gpu: { drawing: readonly string[]; paused: readonly string[] }
  /** Panels the person asked to draw ("Draw this one"), first in the GPU order. */
  held: readonly string[]
}

let state: KitsState = {
  rows: [],
  loaded: false,
  sheet: { open: false, focus: null },
  runs: {},
  status: {},
  gpu: { drawing: [], paused: [] },
  held: []
}
const listeners = new Set<() => void>()

export const kitsStore = {
  get: (): KitsState => state,
  set: (fn: (s: KitsState) => KitsState): void => {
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

export function useKits(): KitsState {
  return useSyncExternalStore(kitsStore.sub, kitsStore.get, kitsStore.get)
}

export function kitRowOf(name: string): KitRow | undefined {
  return state.rows.find((r) => r.name === name)
}

let refreshing: Promise<void> | null = null
/** Re-read main's rows. Without the bridge (a hosted page, a harness) the list stays empty. */
export function refreshKits(): Promise<void> {
  const bridge = window.canvas?.kits
  if (bridge === undefined) {
    kitsStore.set((s) => (s.loaded ? s : { ...s, loaded: true }))
    return Promise.resolve()
  }
  if (refreshing !== null) return refreshing
  refreshing = bridge.list().then(
    (r) => { kitsStore.set((s) => ({ ...s, rows: r.kits, loaded: true })) },
    () => { kitsStore.set((s) => ({ ...s, loaded: true })) }
  ).finally(() => { refreshing = null })
  return refreshing
}

export function openKitsSheet(focus: string | null = null): void {
  void refreshKits()
  kitsStore.set((s) => ({ ...s, sheet: { open: true, focus } }))
}

export function closeKitsSheet(): void {
  kitsStore.set((s) => (s.sheet.open ? { ...s, sheet: { open: false, focus: null } } : s))
}

/** The sheet's Turn on / Keep off. Main writes the switch and says kits:changed. */
export async function setKitOn(name: string, on: boolean): Promise<KitSetResult> {
  const bridge = window.canvas?.kits
  if (bridge === undefined) return { ok: false, reason: 'kits are not available here' }
  const r = await bridge.set({ name, on })
  await refreshKits()
  return r
}

let wired = false
/** Once per renderer: the first read, and a re-read on every switch. */
export function wireKits(): void {
  if (wired) return
  wired = true
  void refreshKits()
  window.canvas?.kits?.onChanged(() => { void refreshKits() })
  window.canvas?.kits?.onReview(({ name }) => openKitsSheet(name))
}

/** The canvas's add door, set by useKitDoors; null before the canvas mounts. */
let adder: ((name: string) => KitAddReply) | null = null
export function setKitAdder(fn: ((name: string) => KitAddReply) | null): void { adder = fn }
export function addKitPanel(name: string): KitAddReply {
  return adder === null ? { kind: 'refused', reason: 'the canvas is still starting' } : adder(name)
}
