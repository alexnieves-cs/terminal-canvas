import { ROOM_TEXT_MAX } from '@shared/rooms'
import { composeFollowUp, type ReviewComment } from '@shared/review-comments'

/** The comments that go along with your words, in order, as many as one message in the room can hold. The rest stay unsent. */
export function commentsThatFit(title: string, all: readonly ReviewComment[], words: string): { comments: ReviewComment[]; points: string } {
  let kept = { comments: [] as ReviewComment[], points: '' }
  for (const c of all) {
    const comments = [...kept.comments, c]
    const points = composeFollowUp({ title, comments, failing: [], unmet: [] })
    if (points.length + (words === '' ? 0 : words.length + 2) > ROOM_TEXT_MAX) break
    kept = { comments, points }
  }
  return kept
}
