import { useEffect, useRef } from 'react'
import { useChatsVersion } from '@renderer/chat/chat-store'
import { useRooms } from '../use-rooms'
import type { OneEngine } from '../contract'
import { handsOf } from './hands'
import { createRunner, type Runner } from './run'

/** A run of a check ending, or git moving, tells nobody in the window, so it also looks by itself. */
const EVERY_MS = 4000
/** A conversation changes with every word an agent writes. */
const SOON_MS = 250

/**
 * M1110. Gives each piece of work to the next agent. Always mounted, draws
 * nothing. It is told when something moved and looks at everything again;
 * what it finds and does is `run.ts`.
 */
export default function RoomRunner({ engine }: { engine: OneEngine }): null {
  const live = useRef(engine)
  live.current = engine
  const { workspaceId, rooms: client } = engine
  const runner = useRef<Runner | null>(null)
  const soon = useRef<ReturnType<typeof setTimeout> | null>(null)
  const rooms = useRooms(client)
  const chats = useChatsVersion()

  useEffect(() => {
    const mine = createRunner(handsOf(live, workspaceId, client))
    runner.current = mine
    const timer = setInterval(() => { void mine.look() }, EVERY_MS)
    return () => {
      mine.stop()
      clearInterval(timer)
      if (soon.current !== null) clearTimeout(soon.current)
      soon.current = null
    }
  }, [workspaceId, client])

  useEffect(() => {
    // The first of many: waiting for a pause would wait for as long as an agent writes.
    if (soon.current !== null) return
    soon.current = setTimeout(() => { soon.current = null; void runner.current?.look() }, SOON_MS)
  }, [rooms, chats, engine.workItems, engine.panels])

  return null
}
