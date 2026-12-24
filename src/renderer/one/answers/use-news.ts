import { useEffect, useMemo } from 'react'
import { newsFor, waitsNow, type News } from '@shared/answers'
import type { OneEngine, Place } from '../contract'
import { answersOf, useAnswers } from './store'
import { useFacts } from './use-facts'
import { placeOf, samePlace } from './words'

/** M1233. The one thing to say without being asked, and what to do when it has been told. `quiet`: now is not the time, and nothing is lost by it. */
export function useNews(engine: OneEngine, place: Place, quiet: boolean): { news: News; told: () => void } | undefined {
  const store = answersOf(engine.workspaceId), { told } = useAnswers(store), facts = useFacts(engine, true, false)
  const waits = useMemo(() => (facts === undefined ? undefined : waitsNow(facts)), [facts])
  const now = useMemo(() => (waits === undefined ? undefined : newsFor(waits, new Set(told), (w) => {
    const to = placeOf(w.from)
    return (to !== undefined && samePlace(to, place)) || (place.level === 'proof' && place.itemId === w.itemId)
  })), [waits, told, place])
  useEffect(() => {
    if (waits === undefined || now === undefined) return
    // What was asked and answered is not kept for ever, and one with no name of its own may be asked again.
    const here = new Set(waits.flatMap((w) => w.keys))
    store.tell(now.seen, { forget: (k) => k.startsWith('asks/') && !here.has(k) })
  }, [store, waits, now])
  return quiet || now?.news === undefined ? undefined : { news: now.news, told: () => store.tell(now.news?.keys ?? []) }
}
