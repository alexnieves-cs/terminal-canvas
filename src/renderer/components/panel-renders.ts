/**
 * M1021. How often each panel's frame has rendered. A pan or a zoom must render
 * none of them, and the only way that stays true is a number a check can read:
 * the regression looks right on screen and only costs frames.
 *
 * Read by `scripts/verify-camera-app.cjs` through `window.__panelRenders`.
 */
const counts = new Map<string, number>()

export function countPanelRender(id: string): void {
  counts.set(id, (counts.get(id) ?? 0) + 1)
}

/** Canvas's own renders. A panel's element can outlive one (createPanelNodes), so the panels' counts alone would stay at zero over a canvas that renders every frame. */
let canvas = 0
export function countCanvasRender(): void {
  canvas += 1
}
export function canvasRenders(): number {
  return canvas
}

export function forgetPanelRenders(): void {
  canvas = 0
  counts.clear()
}

export function panelRenders(): Record<string, number> {
  return Object.fromEntries(counts)
}
