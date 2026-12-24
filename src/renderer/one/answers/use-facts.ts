import { useEffect, useMemo, useRef, useState } from 'react'
import type { AnswerFacts } from '@shared/answers'
import { useApprovals, useChatsVersion } from '@renderer/chat/chat-store'
import { onAgentTransition } from '@renderer/session/agent-state-store'
import type { OneEngine } from '../contract'
import { useRooms } from '../use-rooms'
import { runsSoon } from './ask-lead'
import { factsNow, NO_RUNS, type Runs } from './facts'

const AGAIN_MS = 20_000

/**
 * M1232. The facts, for as long as an answer is on the screen: made again when a
 * room, a chat, a terminal's agent or the clock moves, so what is open stays
 * true. Undefined until what ran has been read once, because an answer that said
 * "not read" for a blink and then something else would be two answers.
 *
 * `runs: false` leaves out what ran, which only main can say: for the line the
 * lead speaks first, which is up all day and must cost nothing.
 */
export function useFacts(engine: OneEngine, wanted: boolean, withRuns = true): AnswerFacts | undefined {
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
    if (!wanted || !withRuns) return undefined
    let live = true
    void runsSoon(ref.current).then((r) => { if (live) setRuns(r) })
    return () => { live = false }
  }, [wanted, withRuns, rooms, beat])
  const ran = withRuns ? runs : NO_RUNS
  return useMemo(() => (wanted && ran !== undefined ? factsNow(engine, ran) : undefined), [engine, wanted, ran, chats, asks, rooms, beat]) // eslint-disable-line react-hooks/exhaustive-deps
}
