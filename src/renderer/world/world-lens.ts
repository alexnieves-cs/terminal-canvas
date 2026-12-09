import { useSyncExternalStore } from 'react'

/**
 * M706. THE LENSES — one world seen five ways (docs/build-log/m706-m713-world-lenses.md).
 *
 * Every agent, file and finished thing keeps its identity in every lens; only
 * where it stands, how big it is and what lights it up changes. Switching lens
 * is a MORPH: each token flies from where it stood to where the next lens puts
 * it, rippling outward from the camera's target, so the person watches the
 * same agent become a star, a drone, a channel head. That is the reason a lens
 * is a layout over ONE token set and not five scenes.
 *
 * Pure: no three.js, no React beyond the store hook, so `verify:world-lens`
 * runs every rule in plain node. Its own file, NOT `world-set.ts`: that one is
 * in the agent store's import graph, and an HMR edit there re-instantiates the
 * store (M416's trap) — a lens is a camera choice and must not empty the room.
 *
 * Plain state, never persisted, like the World toggle: a reopened room starts
 * in the Studio, because the Studio is where the person's next action is.
 */

export type Lens = 'studio' | 'web' | 'city' | 'river' | 'hall'

export interface LensInfo {
  id: Lens
  /** The control's word. */
  label: string
  /** The one question the lens answers — the List twin's heading and the control's title. */
  question: string
}

export const LENSES: readonly LensInfo[] = [
  { id: 'studio', label: 'Studio', question: 'What is each agent doing right now?' },
  { id: 'web', label: 'Web', question: 'Who is working with whom, and on what?' },
  { id: 'city', label: 'City', question: 'Where in the code is the work happening?' },
  { id: 'river', label: 'River', question: 'What happened, in what order?' },
  { id: 'hall', label: 'Hall', question: 'What got finished?' }
]

export function lensInfo(id: Lens): LensInfo {
  return LENSES.find((l) => l.id === id) ?? LENSES[0]!
}

/** The next lens in the cycle (`L`), or the previous (`Shift+L`). */
export function stepLens(from: Lens, direction: 1 | -1): Lens {
  const i = LENSES.findIndex((l) => l.id === from)
  const n = LENSES.length
  return LENSES[(((i < 0 ? 0 : i) + direction) % n + n) % n]!.id
}

export function isLens(value: unknown): value is Lens {
  return typeof value === 'string' && LENSES.some((l) => l.id === value)
}

// ── the morph's clock ───────────────────────────────────────────────────────

/** The whole morph: the last token lands this long after the switch. */
export const MORPH_MS = 900
/** The widest a token's start is delayed — the ripple out from the target. */
export const MORPH_STAGGER_MS = 300
/** Lens-only scenery fades in after the tokens land, and out before they leave. */
export const SCENERY_FADE_MS = 200
/** Under reduced motion there is no flight: a cross-fade the length of world-transition's. */
export const REDUCED_FADE_MS = 120

/** ease-in-out cubic: a slow lift, a fast middle and a soft landing. */
export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t))
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
}

/**
 * One token's progress, 0 → 1, `elapsed` ms after the switch. A token waits its
 * `delay` and then flies for the rest of the span, so every token lands by
 * `MORPH_MS` whatever its delay. Reduced motion: a jump (the scene cross-fades).
 */
export function morphProgress(elapsed: number, delay: number, reduced: boolean): number {
  if (reduced) return 1
  const fly = MORPH_MS - MORPH_STAGGER_MS
  return easeInOutCubic((elapsed - Math.min(delay, MORPH_STAGGER_MS)) / fly)
}

/**
 * Per-token delays: proportional to the distance from `pivot`, the nearest at
 * 0 and the farthest at `MORPH_STAGGER_MS`. A room of one token, or of tokens
 * all at the pivot, has no ripple.
 */
export function staggerDelays(points: readonly { x: number; z: number }[], pivot: { x: number; z: number }, reduced = false): number[] {
  if (reduced) return points.map(() => 0)
  const d = points.map((p) => Math.hypot(p.x - pivot.x, p.z - pivot.z))
  const max = Math.max(0, ...d)
  return d.map((v) => (max === 0 ? 0 : (v / max) * MORPH_STAGGER_MS))
}

/** How visible a lens's own scenery is, `elapsed` ms after a switch TO it (it waits for the tokens). */
export function sceneryIn(elapsed: number, reduced: boolean): number {
  if (reduced) return Math.min(1, Math.max(0, elapsed / REDUCED_FADE_MS))
  return Math.min(1, Math.max(0, (elapsed - (MORPH_MS - SCENERY_FADE_MS)) / SCENERY_FADE_MS))
}

/** And of the lens being left: gone before the tokens leave their marks. */
export function sceneryOut(elapsed: number, reduced: boolean): number {
  const span = reduced ? REDUCED_FADE_MS : SCENERY_FADE_MS
  return 1 - Math.min(1, Math.max(0, elapsed / span))
}

/**
 * Where each lens puts the camera: a pose for `CameraApi.apply` (target on the
 * floor, distance, pitch down from the horizon). `span` is the lens's own
 * half-extent so a larger city or a longer river frames itself.
 */
export function lensPose(lens: Lens, span: number): { target: { x: number; z: number }; distance: number; pitch: number; azimuth: number | null } {
  const s = Math.max(4, span)
  switch (lens) {
    // The Web keeps the side the person was looking from: a cloud has no front.
    case 'web': return { target: { x: 0, z: 0 }, distance: s * 2.3, pitch: 0.3, azimuth: null }
    case 'city': return { target: { x: 0, z: 0 }, distance: s * 2.4, pitch: 0.78, azimuth: Math.PI / 4 }
    // The River is read upstream from now: the eye at +z, the hour running away from it.
    case 'river': return { target: { x: 0, z: -s * 0.45 }, distance: s * 1.9, pitch: 0.5, azimuth: 0 }
    // The Hall from its newest crystal, which stands nearest +z.
    case 'hall': return { target: { x: 0, z: 0 }, distance: s * 2.6, pitch: 0.42, azimuth: 0 }
    default: return { target: { x: 0, z: 0 }, distance: s * 2.75, pitch: 0.62, azimuth: null }
  }
}

// ── the store ───────────────────────────────────────────────────────────────

let current: Lens = 'studio'
/** `performance.now()` of the last switch, and the lens it left — the morph's clock. */
let switchedAt = -Infinity
let previous: Lens = 'studio'
const listeners = new Set<() => void>()

export function getLens(): Lens {
  return current
}

export function lensSwitch(): { from: Lens; to: Lens; at: number } {
  return { from: previous, to: current, at: switchedAt }
}

export function setLens(next: Lens, now: number = typeof performance === 'undefined' ? Date.now() : performance.now()): void {
  if (next === current) return
  previous = current
  current = next
  switchedAt = now
  for (const l of listeners) l()
}

/** Back to the Studio, with no morph: the room is closing (a reopened room starts in the Studio). */
export function resetLens(): void {
  previous = 'studio'
  current = 'studio'
  switchedAt = -Infinity
  for (const l of listeners) l()
}

export function subscribeLens(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useLens(): Lens {
  return useSyncExternalStore(subscribeLens, getLens, getLens)
}

// ── the City's map (M709) ───────────────────────────────────────────────────

/** The repository's shape the City is built on: tracked paths and lines changed, never contents. */
export interface CityMap { root: string | null; files: readonly { path: string; lines: number }[] }

let cityMap: CityMap = { root: null, files: [] }

export function getCityMap(): CityMap {
  return cityMap
}

export function setCityMap(next: CityMap): void {
  cityMap = next
}
