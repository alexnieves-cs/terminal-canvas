import type { Room } from './types'

/**
 * M1110. What everybody after a room's first builder is under. Its opening words are the ones main turns into the
 * CLI's own deny list (`NO_PUBLISH_SENTENCE`), so for those commands it is a fact and not a request.
 */
export const ROOM_PROMPT = 'You are one of several agents working on one piece of work, each in turn, in a git worktree of its own. Never push, never merge, and never open a pull request. Each message says what your part is this time: do that part and stop.'

/**
 * The CLI keeps no record of it, so a conversation opened again after a relaunch would lose it, and the deny list
 * with it. The rooms are the record of which conversations are theirs.
 */
export function roomPromptFor(rooms: readonly Room[], panelId: string): string | undefined {
  return rooms.some((r) => r.team.some((s) => s.panelId === panelId) || r.handovers.some((h) => h.events.some((e) => 'panelId' in e && e.panelId === panelId))) ? ROOM_PROMPT : undefined
}
