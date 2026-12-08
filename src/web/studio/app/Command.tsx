/**
 * Stage 1 prototype (M704). The Command deck: every agent in four lanes by
 * state, a peek at the focused one, and keys to get through the asks.
 * ⌘↵ answers the focused ask (or the oldest) with its default; ⌘] moves to
 * the next ask. The Airspace lens shows the same agents over your repos.
 */
import { lazy, Suspense, useMemo, useState, type JSX } from 'react'
import { LANES, LANE_WORDS, deckLanes, deckWords, median, type DeckAgent, type Lane } from '@shared/studio/command-lanes'
import { SOURCE_WORDS } from '@shared/studio/agent-signal'
import { studio } from './model'
import { useStore } from './store'
import { answer, answered } from './agents'
import { markOf } from './Bay'

const AirspaceView = lazy(() => import('./Airspace'))

const secs = (ms: number): string => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 60_000).toFixed(1)} min`)

export function Command(): JSX.Element {
  const agents = useStore(studio, (s) => s.agents)
  const focus = useStore(studio, (s) => s.focus)
  const lens = useStore(studio, (s) => s.lens)
  const lanes = useMemo(() => deckLanes(agents), [agents])
  const now = Date.now()
  const focused = agents.find((a) => a.id === focus) ?? lanes.needs[0] ?? null
  return (
    <div className="deck">
      <div className="deckl">
        <div className="deckh">
          <div className="places" role="group" aria-label="Lens">
            <button aria-pressed={lens === 'deck'} onClick={() => studio.set((s) => ({ ...s, lens: 'deck' }))}>Deck</button>
            <button aria-pressed={lens === 'airspace'} onClick={() => studio.set((s) => ({ ...s, lens: 'airspace' }))}>Airspace</button>
          </div>
          <span className="src">{agents.length} agents in 5 repos. Their state comes from what their terminals say, whatever the agent.</span>
        </div>
        {lens === 'deck' ? (
          <div className="lanes">
            {LANES.map((l) => (
              <div key={l} className="lane" aria-label={LANE_WORDS[l]}>
                <h4 className={l === 'needs' ? 'need' : ''}>{LANE_WORDS[l]}<span>{lanes[l].length}</span></h4>
                {lanes[l].map((a) => <Card key={a.id} a={a} lane={l} focus={focused?.id === a.id} now={now} />)}
              </div>
            ))}
          </div>
        ) : (
          <Suspense fallback={<div className="blank">Loading Airspace</div>}><AirspaceView /></Suspense>
        )}
        <Keys />
      </div>
      <Peek a={focused} />
    </div>
  )
}

function Card({ a, lane, focus, now }: { a: DeckAgent; lane: Lane; focus: boolean; now: number }): JSX.Element {
  const w = deckWords(a, now)
  const pick = (): void => studio.set((s) => ({ ...s, focus: a.id }))
  return (
    <div className={`card ${lane}${focus ? ' focus' : ''}`} role="button" tabIndex={0} onClick={pick} onKeyDown={(e) => { if (e.key === 'Enter') pick() }} aria-current={focus || undefined}>
      <div className="cm">
        <div className="who"><span className={`mk ${markOf(a)}`} />{w.who}<span className="age">{w.age}</span></div>
        <div className="tt">{w.task}</div>
        <div className="fd">{w.folder}</div>
        {lane !== 'needs' && w.line && <div className="ln">{lane === 'review' && <span className={`dot ${a.review?.checks === 'green' ? 'done' : a.review?.checks === 'red' ? 'failed' : 'working'}`} />}{w.line}{w.meta && <span className="m">{w.meta}</span>}</div>}
        {a.tries && <div className="tries">{a.tries.map((t, i) => <i key={i} className={t === 'running' ? '' : t} />)}</div>}
      </div>
      {lane === 'needs' && a.ask && (
        <div className="qa">
          <p>{a.ask.text}</p>
          <div className="bs">
            {a.ask.choices.length
              ? a.ask.choices.map((c, i) => <button key={c} className={`btn sm ${i === (a.ask?.primary ?? a.ask!.choices.length - 1) ? 'p' : 's'}`} onClick={(e) => { e.stopPropagation(); answer(a.id, c) }}>{c}</button>)
              : <span className="src">Type the answer in the peek</span>}
          </div>
        </div>
      )}
    </div>
  )
}

function Peek({ a }: { a: DeckAgent | null }): JSX.Element {
  const screen = useStore(studio, (s) => (a ? s.screens[a.id] : undefined)) ?? ''
  const [typed, setTyped] = useState('')
  if (!a) return <aside className="peek"><div className="blank">Nothing needs you. Agents show here as they start.</div></aside>
  const state = a.state === 'wants-you' ? ['needs', 'Needs you'] : a.state === 'busy' ? ['working', 'Working'] : a.state === 'idle' ? ['done', 'Idle'] : ['', a.state]
  const lines = screen.trimEnd().split('\n').slice(-18)
  return (
    <aside className="peek" aria-label="Peek">
      <div className="ph">
        <div className="who"><span className={`mk ${markOf(a)}`} />{deckWords(a, Date.now()).who} <span>{a.task}</span><span className="st"><span className={`dot ${state[0]}`} />{state[1]}</span></div>
        <div className="src" style={{ marginTop: 6 }}>{a.folder}{a.source ? `. State from ${SOURCE_WORDS[a.source]}` : ''}</div>
      </div>
      <div className="pb">
        <div className="screen">{lines.map((l, i) => <div key={i} className={a.ask && l.includes(a.ask.text) ? 'y' : undefined}>{l || ' '}</div>)}{a.state === 'wants-you' && a.ask && !screen.includes(a.ask.text) && <div className="y">{a.ask.text}</div>}</div>
        {a.after && <p className="src" style={{ marginTop: 12 }}>Starts after {a.after}.</p>}
        {a.review && <p className="src" style={{ marginTop: 12 }}>{deckWords(a, Date.now()).meta}, {a.review.checks === 'green' ? 'checks green' : a.review.checks === 'red' ? 'a check failed' : 'checks running'}.</p>}
      </div>
      {a.state === 'wants-you' && a.ask && (
        <div className="pa">
          {a.ask.choices.length ? (
            <>
              <span style={{ flex: 1, fontWeight: 500 }}>{a.ask.text}</span>
              {a.ask.choices.map((c, i) => <button key={c} className={`btn ${i === (a.ask?.primary ?? a.ask!.choices.length - 1) ? 'p' : 's'}`} onClick={() => answer(a.id, c)}>{c}{i === (a.ask?.primary ?? a.ask!.choices.length - 1) ? ' ⌘↵' : ''}</button>)}
            </>
          ) : (
            <input value={typed} placeholder={`Answer ${deckWords(a, Date.now()).who}, then Return`} aria-label="Answer" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && typed.trim()) { answer(a.id, typed.trim()); setTyped('') } }} />
          )}
        </div>
      )}
    </aside>
  )
}

function Keys(): JSX.Element {
  useStore(studio, (s) => s.agents) // answered[] grows as agents change
  const ms = answered.map((x) => x.ms)
  return (
    <div className="keys">
      <span><b>⌘↵</b>answer</span><span><b>⌘]</b>next ask</span><span><b>↑ ↓</b>move</span><span><b>⌘O</b>canvas</span>
      <span style={{ marginLeft: 'auto' }}>{ms.length ? `${ms.length} answered here, median ${secs(median(ms))} from ask to answer` : 'No asks answered yet'}</span>
    </div>
  )
}
