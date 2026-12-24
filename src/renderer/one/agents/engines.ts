import { useCallback, useEffect, useRef, useState } from 'react'
import type { EngineFacts } from '@shared/plan-use'

/** The last answer, for the moment before the next one: main asks each CLI again only after a few minutes (`main/plan-use.ts`). */
let last: readonly EngineFacts[] | null = null

export interface Engines { facts: readonly EngineFacts[] | null; asking: boolean; problem: string | null; again: () => void }

/** What every agent CLI says about itself, asked when somebody looks. */
export function useEngines(): Engines {
  const [at, setAt] = useState<{ facts: readonly EngineFacts[] | null; asking: boolean; problem: string | null }>({ facts: last, asking: true, problem: null })
  const mine = useRef(0)
  const ask = useCallback((afresh: boolean) => {
    const n = ++mine.current
    setAt((was) => ({ ...was, asking: true, problem: null }))
    window.canvas.env.engines(afresh).then(
      (facts) => { last = facts; if (n === mine.current) setAt({ facts, asking: false, problem: null }) },
      (e: unknown) => { if (n === mine.current) setAt((was) => ({ ...was, asking: false, problem: e instanceof Error ? e.message : String(e) })) }
    )
  }, [])
  useEffect(() => { ask(false); return () => { mine.current += 1 } }, [ask])
  return { ...at, again: useCallback(() => ask(true), [ask]) }
}
