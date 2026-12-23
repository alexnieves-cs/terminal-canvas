import { useLayoutEffect, type RefObject } from 'react'
import type { Camera } from './camera'
import { holdScale, SETTLE_MS } from './held-scale'
import type { Viewport } from './viewport'

/** The ground's light is far away: it follows the camera at this share of its movement (M109). */
export const AURA_DRIFT = 0.09

/** What the camera writes on the page. `held` is the zoom names and handles are counter-scaled by (held-scale.ts). */
export function cameraStyle(view: Viewport, held: number): { world: string; aura: string; chromeScale: string; farScale: string } {
  return {
    world: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
    aura: `translate(${view.x * AURA_DRIFT}px, ${view.y * AURA_DRIFT}px)`,
    // M144. `--chrome-scale`: the counter-scale every frame's chrome bar and
    // resize handles read (backlog #60), clamped to [1, 2.5]: 1x at the working
    // zoom and above, 2.5x at 0.4 and below, where the panels are cards. ONE
    // variable on the world, and a CSS transform on the chrome only, so no
    // layout box moves and no agent is reflowed.
    chromeScale: String(Math.min(2.5, Math.max(1, 1 / held))),
    // M395. `--far-scale`: the UNCLAMPED 1/scale the far tiers set a card's name
    // in, so it holds a minimum SCREEN size where --chrome-scale has stopped
    // growing; read only under .world[data-detail="summary"|"block"].
    farScale: String(1 / held)
  }
}

/** What the painter needs of an element, so `verify:camera` can hand it a plain object. */
export interface Painted { style: { transform: string; setProperty: (name: string, value: string) => void } }

/**
 * M1021. The camera's one writer: the world's transform, the aura's, and the two
 * counter-scales, straight to the elements once per frame. Canvas hands React the
 * values it mounted with and never others, so a render can never put an old camera
 * back. Returns the stop.
 */
export function paintCamera(camera: Camera, worldOf: () => Painted | null, auraOf: () => Painted | null): () => void {
  let held = camera.view().scale
  let wrote: number | null = null
  let settle: ReturnType<typeof setTimeout> | null = null
  const write = (view: Viewport): void => {
    const world = worldOf()
    if (world === null) return
    const style = cameraStyle(view, held)
    world.style.transform = style.world
    const aura = auraOf()
    if (aura !== null) aura.style.transform = style.aura
    // M940. Writing these restyles every element of every panel, so only when the held zoom moves.
    if (wrote === held) return
    wrote = held
    world.style.setProperty('--chrome-scale', style.chromeScale)
    world.style.setProperty('--far-scale', style.farScale)
  }
  write(camera.view())
  const off = camera.onPaint((view) => {
    held = holdScale(held, view.scale)
    write(view)
    if (settle !== null) { clearTimeout(settle); settle = null }
    if (held !== view.scale) settle = setTimeout(() => { settle = null; held = camera.view().scale; write(camera.view()) }, SETTLE_MS)
  })
  return () => { off(); if (settle !== null) clearTimeout(settle) }
}

export function useCameraPaint(camera: Camera, worldRef: RefObject<HTMLElement | null>, auraRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => paintCamera(camera, () => worldRef.current, () => auraRef.current), [camera, worldRef, auraRef])
}
