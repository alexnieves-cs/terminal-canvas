import type { AgentId } from '../rooms'

/**
 * M1233. WHO THE APP GIVES WORK TO BY ITSELF: an agent profile that still exists.
 * A conversation that came over from the canvas with no name works in a folder of
 * its own, so it can be in a room and still start nothing there. The lead counts
 * hands with this. Counted any other way, a room of such conversations has open
 * work that nobody takes and nobody hears of.
 */
export const takesWork = (agent: AgentId, isMate: (teammateId: string) => boolean): boolean => agent.startsWith('t:') && isMate(agent.slice(2))
