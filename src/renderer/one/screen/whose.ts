import type { AgentId } from '@shared/rooms'
import { agentIdOf } from '@shared/rooms'

/**
 * M1005. Whose screen this is. A chat that was hired for says so itself, and is
 * not on the list of chats in its agent's profile; an older one is only there.
 */
export function whose<T extends { id: string; chats: readonly string[] }>(panelId: string, says: string | undefined, teammates: readonly T[]): { id: AgentId | string; teammate: T | undefined } {
  const teammate = teammates.find((t) => (says === undefined ? t.chats.includes(panelId) : t.id === says))
  return { id: agentIdOf({ teammateId: says ?? teammate?.id, panelId }) ?? panelId, teammate }
}
