import { useCallback, useEffect, useRef, useState } from 'react'
import type { EngineFacts } from '@shared/plan-use'

/** The last answer, for the moment before the next one: main asks each CLI again only after a few minutes (`main/plan-use.ts`). */
let last: readonly EngineFacts[] | null = null
/** When what is in `last` was asked for, and when anybody last asked. */
let from = 0, asked = 0
/** The last time the services themselves were asked, and not main's memory of them. `over`: they have answered, or will not. */
let fresh: { at: number; over: boolean; answer: Promise<readonly EngineFacts[]> } | null = null

function askAll(afresh: boolean): Promise<readonly EngineFacts[]> {
  // Main may still answer from before while it asks them, and that answer would pass for the newer one.
  if (!afresh && fresh !== null && !fresh.over && Date.now() - fresh.at < PATIENCE) return fresh.answer
  const at = Date.now()
  asked = at
  const answer = (async () => {
    const facts = await window.canvas.env.engines(afresh)
    // Two can be out at once, and the slow one may be the older.
    if (at >= from) { last = facts; from = at }
    return facts
  })()
  if (afresh) { const mine = { at, over: false, answer }, end = (): void => { mine.over = true }; fresh = mine; answer.then(end, end) }
  return answer
}

/** A room's runner looks several times a second while agents write. */
const EVERY = 30_000
/** Nobody waits longer than this for an answer. Work then goes on by what was known before. */
const PATIENCE = 60_000
let began = 0

/** For whoever is not drawn: what is known, with the next answer asked for behind it. Null while the first is on its way. */
export function enginesNow(now = Date.now()): readonly EngineFacts[] | null {
  if (began === 0) began = now
  if (asked === 0 || now - asked >= EVERY) void askAll(false).catch(() => { last ??= [] })
  return last ?? (now - began >= PATIENCE ? [] : null)
}

/** What the services said when they were asked after `since`, which may be long ago. Null until they have answered. */
export function enginesSince(since: number, now = Date.now()): readonly EngineFacts[] | null {
  if (fresh === null || fresh.at < since) void askAll(true).catch(() => { last ??= [] })
  if (fresh === null || (!fresh.over && now - fresh.at < PATIENCE)) return null
  return enginesNow(now) ?? []
}

export interface Engines { facts: readonly EngineFacts[] | null; asking: boolean; problem: string | null; again: () => void }

/** What every agent CLI says about itself, asked when somebody looks. */
export function useEngines(): Engines {
  const [at, setAt] = useState<{ facts: readonly EngineFacts[] | null; asking: boolean; problem: string | null }>({ facts: last, asking: true, problem: null })
  const mine = useRef(0)
  const ask = useCallback((afresh: boolean) => {
    const n = ++mine.current
    setAt((was) => ({ ...was, asking: true, problem: null }))
    askAll(afresh).then(
      (facts) => { if (n === mine.current) setAt({ facts, asking: false, problem: null }) },
      (e: unknown) => { if (n === mine.current) setAt((was) => ({ ...was, asking: false, problem: e instanceof Error ? e.message : String(e) })) }
    )
  }, [])
  useEffect(() => { ask(false); return () => { mine.current += 1 } }, [ask])
  return { ...at, again: useCallback(() => ask(true), [ask]) }
}
