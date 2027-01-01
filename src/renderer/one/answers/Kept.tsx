import { useMemo, useState, type JSX } from 'react'
import { IconButton } from '@renderer/eight'
import { DepthRoom } from '../depth'
import type { OneEngine } from '../contract'
import { ago } from '../lead/words'
import { answerTo, useFolders } from './AnswerPanel'
import { AnswerView } from './AnswerView'
import { answersOf, useAnswers, type KeptAnswer } from './store'
import { useFacts } from './use-facts'

/** M1232. The questions kept in a room, each answered again from the record as it is now. */
export function KeptAnswers({ engine, roomId }: { engine: OneEngine; roomId: string }): JSX.Element | null {
  const store = answersOf(engine.workspaceId), kept = useAnswers(store).kept.filter((k) => k.roomId === roomId)
  if (kept.length === 0) return null
  return (
    <section className="answer-kept" aria-label="Kept answers">
      <h3>Kept</h3>
      <ul>{[...kept].reverse().map((k) => <One key={k.id} kept={k} engine={engine} onDrop={() => store.drop(k.id)} go={(to) => store.travel.go?.(to)} />)}</ul>
    </section>
  )
}

function One({ kept: k, engine, onDrop, go }: { kept: KeptAnswer; engine: OneEngine; onDrop: () => void; go: Parameters<typeof AnswerView>[0]['go'] }): JSX.Element {
  const [open, setOpen] = useState(false)
  const facts = useFacts(engine, open)
  const a = useMemo(() => (facts === undefined ? undefined : k.question !== undefined ? answerTo({ question: k.question }, facts) : k.judged !== undefined ? answerTo({ judged: k.judged }, facts) : undefined), [facts, k])
  useFolders(engine, a)
  return (
    <li>
      <div className="answer-kept__row">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><b>{k.text}</b><small>Asked {ago(k.at, Date.now())}</small></button>
        <IconButton label={`Take “${k.text}” off this room`} onClick={(e) => { const row = e.currentTarget.closest('li'), to = (row?.nextElementSibling ?? row?.previousElementSibling)?.querySelector<HTMLElement>('button') ?? e.currentTarget.closest('.lead-plan')?.querySelector<HTMLElement>('h2'); onDrop(); to?.focus({ preventScroll: true }) }}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></IconButton>
      </div>
      {open && (a === undefined || facts === undefined ? <p className="answer__asof">Reading the record.</p> : <DepthRoom id={k.roomId}><AnswerView answer={a} engine={engine} now={facts.now} place={{ level: 'room', roomId: k.roomId }} go={go} /></DepthRoom>)}
    </li>
  )
}
