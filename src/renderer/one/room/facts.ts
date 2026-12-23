import { getChat } from '@renderer/chat/chat-store'
import { handoverState, type AgentRequest, type Room, type RoomFacts } from '@shared/rooms'
import { insideDirectory } from '@shared/work-scope'

/**
 * M1110. What `@shared/rooms` has to be told about the world to say what waits
 * for you: read from the conversations, in one place, so the runner, the room,
 * the floor and whoever lands finished work can never count differently.
 */

/** Asked of the person, whatever the rule: these ARE questions. */
export const isQuestion = (tool: string): boolean => tool === 'AskUserQuestion' || tool === 'ExitPlanMode'

const PATH_KEYS = ['file_path', 'path', 'notebook_path', 'filePath'] as const

/** `~` is a home folder, and `..` may be anywhere: neither is inside. */
export function reachesOutside(input: Record<string, unknown>, folder: string): boolean {
  return PATH_KEYS.some((k) => {
    const p = input[k]
    if (typeof p !== 'string' || p === '') return false
    if (p.startsWith('~')) return true
    return p.startsWith('/') ? p.split('/').includes('..') || !insideDirectory(folder, p) : p.split('/').includes('..')
  })
}

const asRequest = (tool: string, input: Record<string, unknown>, folder: string | undefined): AgentRequest => ({ tool, input, ...(folder !== undefined && reachesOutside(input, folder) ? { outside: true as const } : {}) })

export function roomFacts(room: Room, chatOf: typeof getChat = getChat): RoomFacts {
  const requests: (RoomFacts['requests'][number])[] = []
  const questions: { id: string; agentId: string }[] = []
  for (const seat of room.team) {
    if (seat.lentTo !== undefined || seat.panelId === undefined) continue
    const snap = chatOf(seat.panelId).snapshot
    for (const p of snap?.pending ?? []) {
      if (isQuestion(p.toolName)) questions.push({ id: p.requestId, agentId: seat.agentId })
      else requests.push({ id: p.requestId, agentId: seat.agentId, ...asRequest(p.toolName, p.input, snap?.cwd) })
    }
  }
  return { requests, questions, requestsOf: (itemId) => requestsOf(room, itemId, chatOf) }
}

/**
 * Everything the agents asked for or ran while they made it. Null when one of
 * those conversations is not here to be read: not recorded is not "nothing".
 */
function requestsOf(room: Room, itemId: string, chatOf: typeof getChat): AgentRequest[] | null {
  const h = room.handovers.find((x) => x.itemId === itemId)
  if (h === undefined) return null
  const s = handoverState(h)
  const seen = new Map<string, number>(), known = new Set<string>()
  for (const e of h.events) {
    // Where it was when it said something. An `assigned` still names the panel it came from.
    if (!('agent' in e) || e.agent === undefined || e.panelId === undefined || e.kind === 'assigned') continue
    seen.set(e.panelId, Math.min(seen.get(e.panelId) ?? Infinity, h.events[0]?.at ?? e.at))
    known.add(e.agent)
  }
  if (known.size === 0 || [...s.builders, ...s.breakers, ...s.readers].some((a) => !known.has(a))) return null
  const out: AgentRequest[] = []
  for (const [panelId, since] of seen) {
    const chat = chatOf(panelId)
    if (chat.snapshot === null || chat.turns.length === 0) return null
    for (const t of chat.turns) if (t.role === 'assistant' && t.at >= since) for (const b of t.blocks) if (b.type === 'tool_use') out.push(asRequest(b.name, b.input, chat.snapshot.cwd))
  }
  return out
}
