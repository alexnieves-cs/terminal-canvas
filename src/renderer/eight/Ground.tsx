import { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type JSX, type Ref } from 'react'
import type { WaveKind } from './ground-colour'
import type { Mark } from './palette'
import { GroundPainter, type GroundCamera, type GroundLight } from './ground-painter'
import { themeAt, useStill, useThemeAt } from './environment'
import './ground.css'

export interface GroundHandle {
  /** Call it from the camera's own frame. No React, no re-render. */
  setCamera(camera: GroundCamera): void
  /** A wave of light from a point in the viewport. Without the last two it is accepted work's. */
  ripple(clientX: number, clientY: number, mark?: Mark, kind?: WaveKind): void
  /** Frames drawn so far; it stops climbing when nothing moves. */
  readonly frames: number
}

export interface GroundProps {
  lights: readonly GroundLight[]
  /** 0..1, how hard the lead is thinking. */
  thinking?: number
  ref?: Ref<GroundHandle>
}

/** Every ground on the page: one, in the app. What happens is heard far from whoever draws the ground (one/feel/). */
const grounds = new Set<GroundHandle['ripple']>()
export const rippleGround: GroundHandle['ripple'] = (...wave) => { for (const ripple of grounds) ripple(...wave) }

/** The canvas under everything. Fills its nearest positioned ancestor and takes no pointer. */
export function Ground({ lights, thinking = 0, ref }: GroundProps): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const painter = useRef<GroundPainter | null>(null)
  const camera = useRef<GroundCamera>({ x: 0, y: 0, scale: 1 })
  const [flat, setFlat] = useState(false)
  const still = useStill()
  const theme = useThemeAt(host)

  useLayoutEffect(() => {
    const box = host.current
    if (box === null) return
    // A new canvas each time. A canvas keeps its one context for life, and React can take this
    // effect down and put it up again on the same element (a Suspense pause does): that context is gone.
    const el = box.appendChild(document.createElement('canvas'))
    const p = GroundPainter.on(el)
    setFlat(p === null)
    if (p === null) { el.remove(); return }
    painter.current = p
    p.setCamera(camera.current)
    // Before the first frame, which is drawn as soon as it has a size: a light one in the dark is a flash.
    p.setTheme(themeAt(box))
    const fit = (): void => p.setSize(box.clientWidth, box.clientHeight, window.devicePixelRatio)
    fit()
    const seen = new ResizeObserver(fit)
    seen.observe(box)
    // Dragged to a screen of another density, a window keeps its size: only this says so.
    window.addEventListener('resize', fit)
    return () => { seen.disconnect(); window.removeEventListener('resize', fit); p.dispose(); el.remove(); painter.current = null }
  }, [])
  useLayoutEffect(() => { painter.current?.setTheme(theme) }, [theme])
  useLayoutEffect(() => { painter.current?.setStill(still) }, [still])
  // All before paint, and all of them: a remount makes a new painter, and one that was not told is bare.
  useLayoutEffect(() => { painter.current?.setLights(lights) }, [lights])
  useLayoutEffect(() => { painter.current?.setThinking(thinking) }, [thinking])

  const ripple = useCallback<GroundHandle['ripple']>((x, y, mark, kind) => { const box = host.current, b = box?.getBoundingClientRect(); if (!box || !b) return; /* What a check can ask: a wave leaves nothing else to read. */ box.dataset.wave = `${mark ?? 'done'} ${kind ?? 'wide'}`; painter.current?.ripple(x - b.left, y - b.top, mark, kind) }, [])
  useLayoutEffect(() => { grounds.add(ripple); return () => { grounds.delete(ripple) } }, [ripple])
  useImperativeHandle(ref, () => ({
    setCamera: (c) => { camera.current = c; painter.current?.setCamera(c) },
    ripple,
    get frames() { return painter.current?.frames ?? 0 }
  }), [ripple])

  return <div ref={host} className="z8-ground" data-flat={flat || undefined} aria-hidden="true" />
}
