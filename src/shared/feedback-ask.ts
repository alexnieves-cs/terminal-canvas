/**
 * M875 (FB6). ONE QUIET ASK FOR FEEDBACK, after the first task the person
 * reviews in this app. Pure, so a plain-node suite drives every arm.
 *
 * "After a review" means a review mark recorded AFTER the app opened, read
 * from the mark's own `at` (work-items.ts). Counting marks instead would ask
 * on a workspace switch to a canvas with older reviews, and would ask someone
 * upgrading with reviews made before this existed; neither is a moment they
 * just finished something. Asked is a fact kept in the renderer's storage and
 * set the moment the ask shows, so it never comes twice, even when ignored.
 *
 * The ask sends nothing. Prepare feedback opens the same scrubbed draft as
 * Help, Prepare feedback; the person reads it and sends it themselves.
 */

export const FEEDBACK_ASK_KEY = 'tc.feedback.asked'

export const FEEDBACK_ASK = {
  sentence: 'You reviewed a task here. Is anything in the way so far?',
  hint: 'Prepare feedback opens a draft you read and send yourself.',
  go: 'Prepare feedback',
  no: 'No thanks'
} as const

export function shouldAsk(items: ReadonlyArray<{ reviewed?: { at: number } }>, openedAt: number, asked: boolean): boolean {
  if (asked) return false
  return items.some((item) => item.reviewed !== undefined && item.reviewed.at > openedAt)
}
