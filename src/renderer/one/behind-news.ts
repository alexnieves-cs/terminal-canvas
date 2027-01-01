import type { QuickWait } from '@shared/voice'
import type { ToastOutcome } from '@renderer/shell/toast-decision'

/**
 * M1408. What the canvas has no way of saying by itself. An agent's question
 * and its permission show on its own panel there, and so does whoever needs you
 * outside any room. Finished work, a task that is stuck and a plan do not.
 */
export const news = (waits: readonly QuickWait[]): QuickWait[] => waits.filter((w) => w.id !== 'outside' && !/\/(?:question|request|asking)\//.test(w.id))

/** Work that cannot go on is not good news, and not a failure of the app's either. */
const stopped = (w: QuickWait): boolean => /\/(?:stuck|blocked)\//.test(w.id) || (w.id.startsWith('plan/') && w.plan === undefined)

/** Several at once, as at a launch, are one message and not a pile of them. */
export function newsToast(fresh: readonly QuickWait[]): { sentence: string; detail: string; outcome: ToastOutcome } | null {
  const one = fresh[0]
  if (one === undefined) return null
  if (fresh.length === 1) return { outcome: stopped(one) ? 'refused' : 'done', sentence: one.line, detail: `In ${one.room}. To see it: View, then Your Rooms.` }
  const outcome = fresh.some(stopped) ? 'refused' : 'done'
  const rooms = [...new Set(fresh.map((w) => w.room))]
  return { outcome, sentence: `${fresh.length} things in your rooms wait to be looked at`, detail: `In ${rooms.length > 2 ? `${rooms.slice(0, 2).join(', ')} and ${rooms.length - 2} more` : rooms.join(' and ')}. To see them: View, then Your Rooms.` }
}
