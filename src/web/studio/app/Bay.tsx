/**
 * Stage 1 prototype. The bay beside the canvas: every agent as a strip,
 * grouped by the same lanes as the Command deck, with asks answerable in
 * place.
 */
import { useMemo, type JSX } from 'react'
import { LANES, LANE_WORDS, age, agentName, deckLanes, type DeckAgent, type Lane } from '@shared/studio/command-lanes'
import { studio } from './model'
import { useStore } from './store'
import { answer } from './agents'

const EDGE: Record<Lane, string> = { needs: 'var(--state-needs)', working: 'var(--state-working)', review: 'var(--state-done)', queued: 'var(--sb-rule-2)' }
export const markOf = (a: Pick<DeckAgent, 'agent'>): string => (['claude', 'codex', 'shell'].includes(a.agent) ? a.agent : 'other')

export function Bay(): JSX.Element {
  const agents = useStore(studio, (s) => s.agents)
  const focus = useStore(studio, (s) => s.focus)
  const lanes = useMemo(() => deckLanes(agents), [agents])
  const now = Date.now()
  return (
    <aside className="bay" aria-label="Agents">
      {LANES.map((l) => lanes[l].length > 0 && (
        <section key={l} aria-label={LANE_WORDS[l]}>
          <div className={`bayh${l === 'needs' ? ' need' : ''}`}>{LANE_WORDS[l]}<span className="c">{lanes[l].length}</span></div>
          {lanes[l].map((a) => (
            <div key={a.id} className={`strip${l === 'needs' ? ' need' : ''}${focus === a.id ? ' sel' : ''}`} onClick={() => studio.set((s) => ({ ...s, focus: a.id }))}>
              <span className="edge" style={{ background: EDGE[l] }} />
              <div className="f"><div className="call"><span className={`mk ${markOf(a)}`} />{agentName(a)}</div><div className="sub">{age(now - a.since)}</div></div>
              <div className="f"><div className="task">{a.task}</div><div className="sub">{a.folder}</div></div>
              {l === 'needs' && a.ask && (
                <div className="ask">
                  <span className="q" title={a.ask.text}>{a.ask.text}</span>
                  {a.ask.choices.length > 0
                    ? a.ask.choices.map((c, i) => <button key={c} className={`btn sm ${i === (a.ask?.primary ?? a.ask!.choices.length - 1) ? 'p' : 's'}`} onClick={(e) => { e.stopPropagation(); answer(a.id, c) }}>{c}</button>)
                    : <button className="btn s sm" onClick={(e) => { e.stopPropagation(); studio.set((s) => ({ ...s, view: 'command', focus: a.id })) }}>Answer</button>}
                </div>
              )}
            </div>
          ))}
        </section>
      ))}
      <p className="note">The same lanes as Command. Press ⌘] for the next ask and ⌘↵ to give it the highlighted answer.</p>
    </aside>
  )
}
