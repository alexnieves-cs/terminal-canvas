import { useEffect, useRef } from 'react'
import { onAgentTransition } from '@renderer/session/agent-state-store'
import { onChatTurnEnd, onChatTurnStart } from '@renderer/chat/chat-store'
import type { OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { deskFor, factsFor, opened } from './desk-for'

/** Several things change at once when a piece moves on. One look answers them all. */
const SETTLE_MS = 400

/**
 * M1131. Looks at the rooms again whenever something in them has changed, and
 * does what `@shared/lead` says there is to do. Always mounted, draws nothing.
 * It has no clock of its own: a room where nothing changes needs nothing.
 */
export default function LeadKeeper({ engine }: { engine: OneEngine }): null {
  const rooms = useRooms(engine.rooms)
  const latest = useRef(engine)
  latest.current = engine
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const desk = deskFor(engine)
  const soon = useRef(() => {})
  soon.current = () => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => { void desk.look((teammates) => factsFor(latest.current, teammates)) }, SETTLE_MS)
  }
  const { workItems, teammates, workspaceId } = engine
  // Before the look below, which asks whether this workspace is the open one.
  useEffect(() => { desk.back(); return opened(workspaceId) }, [desk, workspaceId])
  useEffect(() => { if (rooms !== null) soon.current() }, [desk, rooms, workItems, teammates])
  // An agent that has just gone quiet may be the one another room is waiting for.
  useEffect(() => {
    const look = (): void => soon.current()
    const off = [onAgentTransition(look), onChatTurnStart(look), onChatTurnEnd(look)]
    return () => { for (const f of off) f(); clearTimeout(timer.current) }
  }, [])
  return null
}
