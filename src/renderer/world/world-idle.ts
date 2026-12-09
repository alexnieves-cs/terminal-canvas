/**
 * M706. When the room may draw less (P0 of the vision, docs/build-log/m706-m713-world-lenses.md).
 *
 * The room ran `frameloop="always"` (WorldView header, (4b)) because the
 * robots' idle motion is the point. That is right while something is
 * happening and wasteful on a laptop at 3am with every agent idle and nobody
 * looking. Three answers, decided here and applied by `IdleGovernor` in
 * WorldView through fiber's own `frameloop` and `invalidate()`:
 *
 * - `full`   — draw every frame: anything changed in the last `IDLE_AFTER_MS`,
 *              a person is moving the camera, a morph is running, or a moment
 *              is playing.
 * - `idle`   — draw `IDLE_FPS` times a second: idle motion at that rate reads
 *              the same, and the next store change is back to `full` at once.
 * - `paused` — draw nothing: the document is hidden (a minimised or covered
 *              window keeps rAF alive in Electron when background throttling is
 *              off, so this is not free by default).
 *
 * Pure: the governor feeds it the facts and a clock.
 */

export type IdleMode = 'full' | 'idle' | 'paused'

export const IDLE_AFTER_MS = 5000
export const IDLE_FPS = 15

export interface IdleFacts {
  /** `document.hidden`. */
  hidden: boolean
  /** The last time the agent store's version moved, or anything else asked for full frames. */
  lastChangeAt: number
  /** A pointer is down on the scene, or the camera is travelling. */
  interacting: boolean
  /** A lens morph or a moment is mid-flight. */
  animating: boolean
  now: number
}

export function idleMode(f: IdleFacts): IdleMode {
  if (f.hidden) return 'paused'
  if (f.interacting || f.animating) return 'full'
  return f.now - f.lastChangeAt < IDLE_AFTER_MS ? 'full' : 'idle'
}

/** In `idle`, whether a frame is due: at most `IDLE_FPS` a second, measured from the last drawn one. */
export function idleFrameDue(lastFrameAt: number, now: number): boolean {
  return now - lastFrameAt >= 1000 / IDLE_FPS - 1
}

// ── the room's idle bit and its clock of change ─────────────────────────────

let idle = false
let changedAt = 0

/** True while the room is drawn at IDLE_FPS: the quality governor must not read those frames as a slow GPU. */
export function isIdle(): boolean {
  return idle
}

export function setIdle(next: boolean): void {
  idle = next
}

/** Something in the room changed or is about to move (an event, a lens, a Director cut): run full for a while. */
export function noteChange(now: number = typeof performance === 'undefined' ? Date.now() : performance.now()): void {
  changedAt = now
}

export function lastChangeAt(): number {
  return changedAt
}
