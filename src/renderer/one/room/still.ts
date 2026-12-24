import { getChat } from '@renderer/chat/chat-store'

/**
 * M1111. ENDING THE TURN AN AGENT IS IN, and knowing that it ended.
 *
 * Asking is not enough. The CLI may ignore the request, and then it is killed a
 * few seconds later; Codex and Copilot have no such request at all; and an agent
 * that is only starting has no turn to end yet. So this asks, ends the program
 * when asking is not possible or not heard, and waits until it is really over:
 * whoever gets the work next writes in the same folder.
 */

/** Longer than the runtime's own patience before it kills a CLI that ignored the request. */
const ASKED_MS = 7000
/** A program that was killed is gone within this. */
const KILLED_MS = 3000
const LOOK_MS = 40

/** It is in a turn, or about to begin one. */
export function going(panelId: string): boolean {
  const s = getChat(panelId).snapshot
  return s !== null && (s.status === 'starting' || s.status === 'streaming' || s.queued > 0 || s.pending.length > 0)
}

async function over(panelId: string, ms: number): Promise<boolean> {
  for (let left = ms; going(panelId); left -= LOOK_MS) {
    if (left <= 0) return false
    await new Promise((r) => { setTimeout(r, LOOK_MS) })
  }
  return true
}

/** True once nothing it was told is under way any more. The conversation is kept: its next message goes on from here. */
export async function still(panelId: string, asked = ASKED_MS, killed = KILLED_MS): Promise<boolean> {
  if (!going(panelId)) return true
  const { cancelQueued, interrupt, terminate } = window.canvas.agentSession
  // First what waits behind the turn, or ending the turn would begin the next.
  await cancelQueued(panelId).catch(() => 0)
  if (await interrupt(panelId).catch(() => false) && await over(panelId, asked)) return true
  if (!going(panelId)) return true
  await terminate(panelId).catch(() => false)
  return over(panelId, killed)
}
