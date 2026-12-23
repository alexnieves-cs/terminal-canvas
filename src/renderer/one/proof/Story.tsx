import type { JSX } from 'react'
import type { AgentId } from '@shared/rooms'
import { outward } from '@shared/outward'
import { AgentShape } from '@renderer/eight'
import type { Hop } from './hops'

/** Who an id is now. An agent that has gone keeps its shape and is called what it is: gone. */
export type NameOf = (agent: AgentId) => string

const upper = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`
/** Scrubbed when the room kept it, and again here: this is a page other people are shown. */
export const quoted = (s: string): string => outward(s, 'an agent').text

/** M1141. Every handover, oldest first. */
export function Story({ hops, nameOf }: { hops: readonly Hop[]; nameOf: NameOf }): JSX.Element {
  if (hops.length === 0) return <p className="receipt__none">Nobody handed this over in the room, so there is no record of who checked it.</p>
  return (
    <ol className="proof-story" data-proof-story>
      {hops.map((h, i) => (
        <li key={i} data-mark={h.mark}>
          {h.agent === undefined ? <span className="proof-story__own" aria-hidden="true" /> : <AgentShape id={h.agent} name={nameOf(h.agent)} mark={h.mark} progress={1} size={28} />}
          <div>
            <p>
              {h.agent === undefined ? upper(quoted(h.did)) : <><b>{nameOf(h.agent)}</b> {h.did}</>}
              {h.to !== undefined && <>, then <b>{nameOf(h.to)}</b> had it</>}
              {h.earlier && <span className="proof-story__earlier">an earlier version</span>}
            </p>
            {h.words.map((w, n) => <blockquote key={n}>{quoted(w)}</blockquote>)}
            {h.saw.map((w, n) => <p key={n} className="proof-story__saw">The app saw <code>{quoted(w)}</code></p>)}
          </div>
        </li>
      ))}
    </ol>
  )
}
