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

export function newsFor(waits: readonly Waits[], told: ReadonlySet<string>, looking: (w: Waits) => boolean): { news?: News; seen: string[] } {
  const fresh = waits.filter((w) => !told.has(w.key)), seen = fresh.filter(looking).map((w) => w.key), left = fresh.filter((w) => !seen.includes(w.key)), first = left[0]
  if (first === undefined) return { seen }
  return { seen, news: left.length === 1 ? { text: first.text, keys: [first.key], from: first.from } : { text: `${left.length} things wait for you.`, keys: left.map((w) => w.key) } }
}
