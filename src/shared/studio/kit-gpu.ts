/**
 * Stage 1 prototype (M702). The kit GPU budget.
 *
 * The app keeps at most 8 live terminal WebGL contexts (lod.ts LIVE_BUDGET),
 * because browsers drop contexts near 16. Kits that ask for `gpu-heavy`
 * draw on the same GPU, so at most KIT_GPU_BUDGET of their panels draw at
 * once and the rest pause on their last frame. That keeps the review
 * sheet's promise for gpu-heavy: "It is the first to pause when the canvas
 * is busy."
 *
 * Why the order is what it is:
 * - the selected panel always draws, so selecting a paused panel is how a
 *   person asks for it;
 * - panels already drawing keep their slot while they stay in view, so
 *   panning along an edge never makes two panels trade a slot every frame
 *   (the same reason lod.ts culls with a margin);
 * - then the largest on screen, then the nearest the middle, then by id,
 *   so the answer never depends on array order.
 *
 * Panels of one kit share one process, which is a second reason for the
 * cap: twenty Scene panels would be twenty contexts in one process, past
 * the cliff. Pausing stops the drawing, not the context; giving contexts
 * back (unmount to a still, as terminals do) is for the app build.
 */

/** 16 contexts, minus the terminals' 8, minus 2 to stay under the cliff. */
export const KIT_GPU_BUDGET = 6

export interface GpuCandidate {
  id: string
  /** The kit asks for gpu-heavy. Other kits never take a slot and never pause for one. */
  heavy: boolean
  dormant: boolean
  x: number
  y: number
  w: number
  h: number
}

export interface GpuView { x0: number; y0: number; x1: number; y1: number }

export interface GpuOptions {
  focused?: string | null
  /** The panels drawing before this call. */
  held?: ReadonlySet<string>
  budget?: number
}

/** On-screen area of a panel in canvas units. */
function shown(c: GpuCandidate, v: GpuView): number {
  const w = Math.max(0, Math.min(c.x + c.w, v.x1) - Math.max(c.x, v.x0))
  const h = Math.max(0, Math.min(c.y + c.h, v.y1) - Math.max(c.y, v.y0))
  return w * h
}

/** Which gpu-heavy panels may draw now. Every other heavy, awake panel pauses. */
export function gpuDrawing(cands: readonly GpuCandidate[], view: GpuView, opts: GpuOptions = {}): Set<string> {
  const budget = Math.max(0, opts.budget ?? KIT_GPU_BUDGET)
  const held = opts.held ?? new Set<string>()
  const cx = (view.x0 + view.x1) / 2
  const cy = (view.y0 + view.y1) / 2
  const rank = (c: GpuCandidate): [number, number, number, number, string] => [
    c.id === opts.focused ? 0 : 1,
    held.has(c.id) ? 0 : 1,
    -shown(c, view),
    Math.hypot(c.x + c.w / 2 - cx, c.y + c.h / 2 - cy),
    c.id
  ]
  const order = cands
    .filter((c) => c.heavy && !c.dormant)
    .map((c) => ({ c, r: rank(c) }))
    .sort((a, b) => {
      for (let i = 0; i < 4; i++) if (a.r[i] !== b.r[i]) return (a.r[i] as number) - (b.r[i] as number)
      return a.r[4] < b.r[4] ? -1 : a.r[4] > b.r[4] ? 1 : 0
    })
  return new Set(order.slice(0, budget).map((x) => x.c.id))
}

/** The heavy, awake panels that pause because they did not get a slot. */
export function gpuPausedOf(cands: readonly GpuCandidate[], drawing: ReadonlySet<string>): string[] {
  return cands.filter((c) => c.heavy && !c.dormant && !drawing.has(c.id)).map((c) => c.id).sort()
}
