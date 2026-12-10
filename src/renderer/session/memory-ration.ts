import type { Tier } from '@renderer/canvas/lod'

/**
 * M508 (E5, backlog #64). Rationing terminal memory, not only WebGL contexts.
 *
 * LIVE_BUDGET rations contexts, and nothing rationed the buffers: every
 * session that ever attached keeps a Terminal with up to FULL_SCROLLBACK lines
 * for the renderer's whole lifetime, and since M4c sessions outlive days of
 * canvas use. This is the governor for that footprint, which no pid can see
 * (#18 measures processes; this is the renderer's own memory).
 *
 * TRIM, NEVER DISPOSE. A rationed session keeps its Terminal, its PTY, its
 * process and its last screen: xterm drops only the oldest scrollback rows
 * when `scrollback` shrinks, so the card's tail (#53's truthful last screen)
 * still reads the same lines. pty.kill keeps exactly its two callers and
 * nothing here can reach either. What is lost is old history in the renderer
 * only; main's scrollback log still holds it for search and the tail read.
 *
 * Pure so verify:registry can pin the decision without a terminal: the
 * registry owns applying it (session-registry.ts, rationMemory).
 */

/** What create-terminal.ts gives every terminal, and what a rationed one gets back. */
export const FULL_SCROLLBACK = 10_000
/** Enough to scroll back a screenful or two on return; a tenth of the full buffer. */
export const RATIONED_SCROLLBACK = 1_000
/** A session nobody has looked at for this long is rationed. */
export const RATION_AFTER_MS = 30 * 60 * 1000
/** How often the canvas asks the registry to ration. Low frequency: the threshold is half an hour. */
export const RATION_CHECK_MS = 60 * 1000
/**
 * M868 (RL5). THE CAP: at most this many sessions OFF screen keep the full
 * buffer, whatever their clock says. The half-hour rule alone is not a cap:
 * a person who sweeps the canvas every few minutes (the soak does exactly
 * that) resets every clock, and fifty terminals then hold fifty full buffers
 * for good. xterm keeps a buffer as typed arrays of about 12 bytes a cell, so
 * one full buffer at 120 columns is ~14 MB and fifty are ~700 MB that no
 * timer ever gave back. With this cap, the renderer's terminal memory is
 * bounded by (LIVE_BUDGET + this) full buffers plus a tenth of one for every
 * other session, however many there are and however often they are visited.
 * The ones kept are the most recently seen: those are the ones a person goes
 * back to, and going back to any of the others restores its buffer anyway.
 */
export const FULL_BUFFERS_OFFSCREEN = 8

export interface RationInput {
  id: string
  tier: Tier
  /** The later of the last focus and the last time the session went on or off screen. */
  seenAt: number
  rationed: boolean
}

/**
 * Which sessions to trim now. A LIVE session is never trimmed — it is on
 * screen, and someone may be scrolling it — and one already rationed is not
 * trimmed twice. Restoring is not decided here: the registry restores on the
 * way back to live, at the moment it happens, not on the next tick.
 *
 * Two rules, and a session meeting either is trimmed: unseen for
 * RATION_AFTER_MS, or (M868) past the FULL_BUFFERS_OFFSCREEN most recently
 * seen of the off-screen sessions still at full depth. Ties keep input order,
 * so the plan is the same on every call with the same input.
 */
export function rationPlan(sessions: readonly RationInput[], now: number, keepFull = FULL_BUFFERS_OFFSCREEN): string[] {
  const full = sessions.filter((s) => s.tier !== 'live' && !s.rationed)
  const stale = new Set(full.filter((s) => now - s.seenAt >= RATION_AFTER_MS).map((s) => s.id))
  const fresh = full.filter((s) => !stale.has(s.id))
  const over = new Set([...fresh].sort((a, b) => b.seenAt - a.seenAt).slice(Math.max(0, keepFull)).map((s) => s.id))
  return full.filter((s) => stale.has(s.id) || over.has(s.id)).map((s) => s.id)
}
