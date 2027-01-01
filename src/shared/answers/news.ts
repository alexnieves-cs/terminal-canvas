import type { Waits } from './answer'
import type { Source } from './types'

/**
 * M1233. WHAT THE LEAD SAYS WITHOUT BEING ASKED: the one line above the prompt
 * bar when something waits for the person that they have not been told of.
 *
 * One line, however much there is: two things become a count. A thing is told
 * once. It is told when the person opens it, puts it away, or is already
 * looking at it, and not because a line about it was on the screen for a
 * moment while they looked elsewhere.
 */
export interface News { text: string; keys: string[]; /** Where it opens. Absent: there are several, and the answer lists them. */ from?: Source }

/** An agent is seen to need you a moment before its request has a name. Told of the one, you are told of the other, as long as it is one: two that come together are news. */
const unnamed = (key: string): string => key.slice(0, key.lastIndexOf('/') + 1)

export function newsFor(waits: readonly Waits[], told: ReadonlySet<string>, looking: (w: Waits) => boolean): { news?: News; seen: string[] } {
  const same = (w: Waits): boolean => w.keys.length === 1 && w.keys.every((k) => k.startsWith('asks/') && k !== unnamed(k) && told.has(unnamed(k)))
  const fresh = waits.filter((w) => w.keys.some((k) => !told.has(k)))
  return newsOf(fresh, (w) => same(w) || looking(w))
}

function newsOf(fresh: readonly Waits[], looking: (w: Waits) => boolean): { news?: News; seen: string[] } {
  const seen = fresh.filter(looking).flatMap((w) => w.keys), left = fresh.filter((w) => !looking(w)), first = left[0]
  if (first === undefined) return { seen }
  return { seen, news: left.length === 1 ? { text: first.text, keys: first.keys, from: first.from } : { text: `${left.reduce((n, w) => n + w.keys.length, 0)} things wait for you.`, keys: left.flatMap((w) => w.keys) } }
}
