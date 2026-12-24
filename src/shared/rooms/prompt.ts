import type { Room } from './types'

/**
 * M1110. What everybody after a room's first builder is under. Its opening words are the ones main turns into the
 * CLI's own deny list (`NO_PUBLISH_SENTENCE`), so for those commands it is a fact and not a request.
 */
export const ROOM_PROMPT = 'You are one of several agents working on one piece of work, each in turn, in a git worktree of its own. Never push, never merge, and never open a pull request. Each message says what your part is this time: do that part and stop.'

/**
 * The CLI keeps no record of it, so a conversation opened again after a relaunch would lose it, and the deny list
 * with it. The rooms are the record of which conversations are theirs. Both the agent and the panel must match:
 * a panel's name is used again once it is closed. A room nobody has looked over yet gives no orders, so a conversation
 * that was already going when it was brought into one keeps its own. The caller asks only about a conversation in a lane.
 */
export function roomPromptFor(rooms: readonly Room[], panelId: string, teammateId: string): string | undefined {
  const agent = `t:${teammateId}`
  return rooms.some((r) => r.reviewed !== false && (r.team.some((s) => s.panelId === panelId && s.agentId === agent) || r.handovers.some((h) => h.events.some((e) => 'agent' in e && e.agent === agent && e.panelId === panelId)))) ? ROOM_PROMPT : undefined
}
