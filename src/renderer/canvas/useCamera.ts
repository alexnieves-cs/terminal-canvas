import { useCallback, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { getShownTier } from './card-detail'
import type { Camera } from './camera'
import { tierFor } from './zoom-tier'
import type { Viewport } from './viewport'

/**
 * M1021. React's one way to read the camera: an answer computed from it. The
 * component renders when the answer changes, not when the camera moves, so an
 * answer that names one of a few states (a tier, "ports hidden") costs nothing
 * during a pan. `equal` is for an answer that is not a primitive.
 */
export function useCamera<T>(camera: Camera, answer: (view: Viewport) => T, equal: (a: T, b: T) => boolean = Object.is): T {
  const held = useRef<{ value: T } | null>(null)
  // The selector may close over props, so it is a new function each render;
  // the held answer is what keeps the snapshot's identity.
  const snapshot = (): T => {
    const next = answer(camera.view())
    if (held.current === null || !equal(held.current.value, next)) held.current = { value: next }
    return held.current.value
  }
  const subscribe = useCallback((fn: () => void) => camera.subscribe(fn), [camera])
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/**
 * A leaf that draws the camera itself (the minimap, the pips, the HUD). It
 * renders on every frame of a pan, and nothing above it does.
 */
export function CameraView({ camera, children }: { camera: Camera; children: (view: Viewport) => ReactNode }): ReactNode {
  return children(useCamera(camera, whole))
}
const whole = (view: Viewport): Viewport => view

/**
 * The zoom, for NavigateTier: a new number only when it means another tier than
 * the one showing. `tierFor` from the shown tier is that component's own rule.
 * So the number is out of date within a tier on purpose: ask it which tier, and
 * never draw with it.
 */
export function TierScale({ camera, children }: { camera: Camera; children: (scale: number) => ReactNode }): ReactNode {
  return children(useCamera(camera, (view) => view.scale, sameTier))
}
const sameTier = (a: number, b: number): boolean => { const shown = getShownTier(); return tierFor(a, shown) === tierFor(b, shown) }

/** Two answers that name the same panels, for a selector that returns a set of ids. */
export function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}
