import { useEffect, useMemo, useRef, useState } from 'react'
import type { AnswerFacts } from '@shared/answers'
import { useApprovals, useChatsVersion } from '@renderer/chat/chat-store'
import { onAgentTransition } from '@renderer/session/agent-state-store'
import type { OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { runsSoon } from './ask-lead'
import { factsNow, type Runs } from './facts'

const AGAIN_MS = 20_000

/**
 * M1232. The facts, for as long as an answer is on the screen: made again when a
 * room, a chat, a terminal's agent or the clock moves, so what is open stays
 * true. Undefined until what ran has been read once, because an answer that said
 * "not read" for a blink and then something else would be two answers.
 */
export function useFacts(engine: OneEngine, wanted: boolean): AnswerFacts | undefined {
  const rooms = useRooms(engine.rooms), chats = useChatsVersion(), asks = useApprovals()
  const [runs, setRuns] = useState<Runs>()
  const [beat, setBeat] = useState(0)
  const ref = useRef(engine)
  ref.current = engine
  useEffect(() => {
    if (!wanted) { setRuns(undefined); return undefined }
    const off = onAgentTransition(() => setBeat((n) => n + 1))
    const t = setInterval(() => setBeat((n) => n + 1), AGAIN_MS)
    return () => { off(); clearInterval(t) }
  }, [wanted])
  useEffect(() => {
    if (!wanted) return undefined
    let live = true
    void runsSoon(ref.current).then((r) => { if (live) setRuns(r) })
    return () => { live = false }
  }, [wanted, rooms, beat])
  return useMemo(() => (wanted && runs !== undefined ? factsNow(engine, runs) : undefined), [engine, wanted, runs, chats, asks, rooms, beat]) // eslint-disable-line react-hooks/exhaustive-deps
}
