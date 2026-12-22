/**
 * M905. A task opened from the goal door drafts its team at once. The door
 * (the palette's text mode) and the plan page are far apart, so the request
 * crosses as one remembered id, TAKEN by the first plan page that mounts for
 * that task: a second visit to the page never drafts again by surprise.
 */
const pending = new Set<string>()

export function requestGoalDraft(itemId: string): void { pending.add(itemId) }

export function takeGoalDraft(itemId: string): boolean { return pending.delete(itemId) }
