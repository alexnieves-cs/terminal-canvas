/**
 * Stage 1 prototype. The Studio's state: panels, wires, kit switches and
 * runs, and the agents the Command deck shows. Everything that decides
 * something lives in src/shared/studio (wires, kit rules, lanes, agent
 * state); this file only holds the state and calls those rules.
 */
import { addWire, approveWire, applyOp, EMPTY_HISTORY, record, redo, removeWire, runningSet, undo, type PortRef, type Wire, type WireHistory, type WireNode, type WireOp } from '@shared/studio/wires'
import type { PortType } from '@shared/studio/port-types'
import type { KitManifest } from '@shared/studio/kit-manifest'
import { NO_SWITCHES, OFF, type KitRun, type KitSwitches } from '@shared/studio/kit-supervisor'
import type { DeckAgent } from '@shared/studio/command-lanes'
import { createStore } from './store'

export type PanelKind = 'video' | 'log' | 'file' | 'outward' | 'kit' | 'agent'
export interface Panel { id: string; kind: PanelKind; kit?: string; agent?: string; title: string; sub?: string; x: number; y: number; w: number; h: number }
export interface Cam { x: number; y: number; z: number }
export interface ToastAction { label: string; run: () => void }

export interface Studio {
  view: 'canvas' | 'command'
  lens: 'deck' | 'airspace'
  cam: Cam
  panels: Panel[]
  wires: Wire[]
  history: WireHistory
  selWire: string | null
  selPanel: string | null
  kits: Record<string, KitManifest>
  switches: KitSwitches
  runs: Record<string, KitRun>
  status: Record<string, string>
  dormant: string[]
  /** The kit GPU budget (kit-gpu.ts): gpu-heavy panels drawing now, and those paused on their last frame. */
  gpu: { drawing: string[]; paused: string[] }
  agents: DeckAgent[]
  screens: Record<string, string>
  focus: string | null
  sheet: null | { kind: 'kits' } | { kind: 'review'; kit: string }
  toast: null | { text: string; bad?: boolean; action?: ToastAction; at: number }
  consoleOut: Array<{ cls: 'me' | 'ok' | 'no' | ''; text: string }>
}

const BUILT_IN: Record<Exclude<PanelKind, 'kit' | 'agent'>, { inputs: Record<string, PortType>; outputs: Record<string, PortType>; outward?: { what: string } }> = {
  video: { inputs: {}, outputs: { frames: 'frames', time: 'time' } },
  log: { inputs: {}, outputs: { track: 'track', alt: 'series' } },
  file: { inputs: {}, outputs: { code: 'text' } },
  outward: { inputs: { boxes: 'boxes' }, outputs: {}, outward: { what: 'writes labels.json in drones/labels, outside the canvas' } }
}

export function portsOf(p: Panel, kits: Record<string, KitManifest>): { inputs: Record<string, PortType>; outputs: Record<string, PortType>; outward?: { what: string } } {
  if (p.kind === 'kit') { const k = p.kit ? kits[p.kit] : undefined; return { inputs: k?.inputs ?? {}, outputs: k?.outputs ?? {} } }
  if (p.kind === 'agent') return { inputs: {}, outputs: {} }
  return BUILT_IN[p.kind]
}

/** A panel without a GPU slot rests like a dormant one: nothing is made or sent for it until it draws again. */
export function nodesOf(s: Pick<Studio, 'panels' | 'kits' | 'dormant'> & { gpu?: Studio['gpu'] }): WireNode[] {
  const resting = (id: string): boolean => s.dormant.includes(id) || !!s.gpu?.paused.includes(id)
  return s.panels.map((p) => ({ id: p.id, title: p.title, ...portsOf(p, s.kits), dormant: resting(p.id) }))
}

// Three columns with room between them for port labels; wires run behind panels.
const START_PANELS: Panel[] = [
  { id: 'video', kind: 'video', title: 'flight-0412.mp4', sub: 'footage/', x: 40, y: 40, w: 560, h: 380 },
  { id: 'term', kind: 'agent', agent: 'a-shader', title: 'Claude', sub: 'renderer/canvas', x: 40, y: 470, w: 560, h: 290 },
  { id: 'log', kind: 'log', title: 'flight-0412.csv', sub: 'logs/', x: 40, y: 810, w: 560, h: 170 },
  { id: 'vision', kind: 'kit', kit: 'vision', title: 'Vision', x: 760, y: 40, w: 400, h: 250 },
  { id: 'edges', kind: 'file', title: 'edges.frag', sub: 'shaders/', x: 760, y: 340, w: 400, h: 330 },
  { id: 'labels', kind: 'outward', title: 'labels.json', sub: 'drones/labels', x: 760, y: 840, w: 400, h: 140 },
  { id: 'chart', kind: 'kit', kit: 'chart', title: 'Objects in view', x: 1320, y: 40, w: 520, h: 250 },
  { id: 'shader', kind: 'kit', kit: 'shader', title: 'Edges', sub: 'shaders/', x: 1320, y: 340, w: 560, h: 330 },
  { id: 'scene', kind: 'kit', kit: 'scene', title: 'Scene', sub: 'flight 0412', x: 1320, y: 720, w: 560, h: 340 }
]
const START_WIRES: Wire[] = [
  { id: 'w1', from: { panel: 'video', port: 'frames' }, to: { panel: 'vision', port: 'frames' } },
  { id: 'w2', from: { panel: 'vision', port: 'roofs' }, to: { panel: 'chart', port: 'a' } },
  { id: 'w3', from: { panel: 'vision', port: 'pools' }, to: { panel: 'chart', port: 'b' } },
  { id: 'w4', from: { panel: 'video', port: 'frames' }, to: { panel: 'shader', port: 'frames' } },
  { id: 'w5', from: { panel: 'vision', port: 'count' }, to: { panel: 'shader', port: 'uCount' }, by: 'Claude' },
  { id: 'w6', from: { panel: 'edges', port: 'code' }, to: { panel: 'shader', port: 'code' } },
  { id: 'w7', from: { panel: 'log', port: 'track' }, to: { panel: 'scene', port: 'track' } },
  { id: 'w8', from: { panel: 'video', port: 'time' }, to: { panel: 'scene', port: 'time' } },
  { id: 'w9', from: { panel: 'vision', port: 'boxes' }, to: { panel: 'scene', port: 'boxes' } },
  // Claude proposed this one. It writes outside the canvas, so it waits for the person.
  { id: 'w10', from: { panel: 'vision', port: 'boxes' }, to: { panel: 'labels', port: 'boxes' }, pending: true, by: 'Claude' }
]

const SWITCH_KEY = 'tc-studio-kits'
function loadSwitches(): KitSwitches {
  try { const v = JSON.parse(localStorage.getItem(SWITCH_KEY) ?? 'null'); if (v && Array.isArray(v.enabled)) return v } catch { /* none */ }
  return NO_SWITCHES
}

export const studio = createStore<Studio>({
  view: 'canvas', lens: 'deck', cam: { x: 30, y: 46, z: 0.62 },
  panels: START_PANELS, wires: START_WIRES, history: EMPTY_HISTORY, selWire: null, selPanel: null,
  kits: {}, switches: loadSwitches(), runs: {}, status: {}, dormant: [], gpu: { drawing: [], paused: [] },
  agents: [], screens: {}, focus: null, sheet: null, toast: null, consoleOut: []
})
studio.sub(() => { try { localStorage.setItem(SWITCH_KEY, JSON.stringify(studio.get().switches)) } catch { /* private mode */ } })

let toastTimer = 0
export function toast(text: string, opts: { bad?: boolean; action?: ToastAction } = {}): void {
  studio.set((s) => ({ ...s, toast: { text, ...opts, at: Date.now() } }))
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => studio.set((s) => ({ ...s, toast: null })), opts.action ? 6000 : opts.bad ? 4200 : 3200)
}

let wireN = 100
function commit(op: WireOp, wires: Wire[]): void {
  studio.set((s) => ({ ...s, wires, history: record(s.history, op) }))
}

/** Wire two ports, or say why not. Returns the reason on refusal. */
export function connect(from: PortRef, to: PortRef, opts: { by?: string; replace?: boolean } = {}): { ok: true; wire: Wire } | { ok: false; reason: string } {
  const s = studio.get()
  const r = addWire(s.wires, nodesOf(s), from, to, { id: `w${++wireN}`, ...opts })
  if (!r.ok) return r
  commit({ op: 'add', wire: r.wire, ...(r.replaced ? { replaced: r.replaced } : {}) }, r.wires)
  return { ok: true, wire: r.wire }
}

export function disconnect(id: string): boolean {
  const s = studio.get()
  const wire = s.wires.find((w) => w.id === id)
  if (!wire) return false
  commit({ op: 'remove', wire }, removeWire(s.wires, id))
  studio.set((st) => ({ ...st, selWire: st.selWire === id ? null : st.selWire }))
  return true
}

/** Only the person's press reaches here: the tc socket refuses `wire approve`. */
export function approve(id: string): void {
  const s = studio.get()
  const wire = s.wires.find((w) => w.id === id)
  if (!wire?.pending) return
  commit({ op: 'approve', wire }, approveWire(s.wires, id))
}

export function undoWire(): void {
  const s = studio.get()
  const r = undo(s.wires, s.history)
  if (r) { studio.set((st) => ({ ...st, wires: r.wires, history: r.history })); toast('Undid the last wire change', { action: { label: 'Redo', run: redoWire } }) }
}
export function redoWire(): void {
  const s = studio.get()
  const r = redo(s.wires, s.history)
  if (r) studio.set((st) => ({ ...st, wires: r.wires, history: r.history }))
}

export function running(): Set<string> {
  const s = studio.get()
  return runningSet(s.wires, nodesOf(s))
}

export function runOf(id: string): KitRun { return studio.get().runs[id] ?? OFF }

export const applyWireOp = applyOp
