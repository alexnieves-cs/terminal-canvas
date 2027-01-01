import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { answer, judgedAnswer, type Answer, type AnswerFacts } from '@shared/answers'
import { Button, IconButton, LeadOrb } from '@renderer/eight'
import { DepthRoom } from '../depth'
import type { OneEngine, Place } from '../contract'
import { askLead } from './ask-lead'
import { aloud } from './say'
import { AnswerView } from './AnswerView'
import { answersOf, useAnswers, type Asked } from './store'
import { useFacts } from './use-facts'
import './answers.css'

/**
 * M1232. The answer, grown out of the prompt bar. It does not take the keyboard:
 * you may be on the way to the next question. Escape in it, or in the bar,
 * closes it.
 *
 * Going to look at one of its sources puts it aside, and one press brings it back:
 * it would cover the very thing you went to see.
 */
export interface AnswerPanelProps {
  engine: OneEngine
  place: Place
  go: (place: Place) => void
  /** The keyboard's way back, when what it was on is gone. */
  onDone: () => void
  /** What it would be if it were work. Absent where it cannot be. */
  onWork?: { label: string; run: (text: string) => void }
}

/** The answer to it, from the facts as they are. */
export function answerTo(o: Pick<Extract<Asked, { kind: 'known' }>, 'question'> | { judged: Extract<Asked, { kind: 'judge'; state: 'said' }>['judged'] }, f: AnswerFacts): Answer {
  return 'question' in o ? answer(o.question, f) : judgedAnswer(o.judged, f)
}

export function AnswerPanel({ engine, place, go, onDone, onWork }: AnswerPanelProps): JSX.Element | null {
  const store = answersOf(engine.workspaceId), { open, aside, kept } = useAnswers(store)
  const settled = open !== undefined && (open.kind === 'known' || (open.kind === 'judge' && open.state === 'said'))
  const facts = useFacts(engine, settled && !aside)
  const a = useMemo(() => (facts === undefined || open === undefined ? undefined : open.kind === 'known' ? answerTo(open, facts) : open.kind === 'judge' && open.state === 'said' ? answerTo(open, facts) : undefined), [facts, open])
  useFolders(engine, a, open?.id)
  // Said once, when it comes, and only its sentences: a screen reader would read the cards, the ages and a whole log with them.
  const [heard, setHeard] = useState<{ key: string; text: string }>()
  const key = open === undefined ? '' : `${open.id}/${open.kind === 'judge' ? open.state : open.kind}`
  const now = open === undefined || aside ? undefined : a !== undefined ? aloud(a) : open.kind === 'which' ? whichOf(open.name, open.names.length) : open.kind === 'judge' && open.state === 'asking' ? THINKING : undefined
  useEffect(() => { if (now !== undefined && heard?.key !== key) setHeard({ key, text: now }) }, [now, key, heard])
  // The button that brought it back has gone, and Escape has to reach the answer.
  const panel = useRef<HTMLElement>(null), back = useRef(false)
  useEffect(() => { if (!aside && back.current) { back.current = false; panel.current?.focus({ preventScroll: true }) } }, [aside])
  // Round all of it, so that a card is as you left it when you come back from what it opened, or ask again.
  return <DepthRoom id="answer">{shown()}{/* There before its words are, or they are not heard. */}<div className="answer-heard" role="status">{open !== undefined && heard !== undefined && <span key={heard.key}>{heard.text}</span>}</div></DepthRoom>

  function shown(): JSX.Element | null {
    if (open === undefined) return null
    const close = (): void => { store.open(undefined); onDone() }
    if (aside) return (
      <div className="answer-aside">
        <button type="button" onClick={() => { back.current = true; store.aside(false) }}><LeadOrb size={18} /><span>Back to “{open.text}”</span></button>
        <IconButton label="Close the answer" onClick={close}><Cross /></IconButton>
      </div>
    )
    const travel = (to: Place): void => { store.aside(true); go(to) }
    const room = engine.rooms.get()?.find((r) => r.id === (open.kind === 'known' ? open.question.about.roomId ?? open.roomId : open.roomId))
    const isKept = room !== undefined && kept.some((k) => k.id === open.id && k.roomId === room.id)
    const thinking = open.kind === 'judge' && open.state === 'asking'
    return (
      <section ref={panel} tabIndex={-1} className="answer-panel" aria-label="The lead’s answer" onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close() } }}>
        <header><LeadOrb size={26} awake={thinking} energy={thinking ? 0.8 : 0} /><h2 title={open.text}>{open.text}</h2><IconButton label="Close the answer" onClick={close}><Cross /></IconButton></header>
        <div className="answer-panel__body" data-answer-scroll aria-busy={(thinking || (settled && a === undefined)) || undefined}>
          {open.kind === 'which' && (
            <div className="answer__which">
              <p>{whichOf(open.name, open.names.length)}</p>
              {open.names.map((n) => <Button key={`${n.kind}${n.id}`} onClick={() => { void askLead(engine, open.place, open.text, n); onDone() }}>{whichWords(n, engine)}</Button>)}
            </div>
          )}
          {thinking && <div className="answer__thinking"><p>{THINKING}</p><i aria-hidden="true" /><i aria-hidden="true" /></div>}
          {open.kind === 'judge' && open.state === 'refused' && <div className="answer__refused" role="alert"><p>There is no answer. {open.reason.replace(/\.$/, '')}.</p><Button onClick={() => { void askLead(engine, open.place, open.text); onDone() }}>Ask again</Button></div>}
          {settled && a === undefined && <p className="answer__asof">Reading the record.</p>}
          {a !== undefined && facts !== undefined && <AnswerView key={open.id} answer={a} engine={engine} now={facts.now} place={place} go={travel} />}
        </div>
        {(settled || onWork !== undefined) && !thinking && (
          <footer>
            {settled && room !== undefined && <Button look="quiet" aria-pressed={isKept} onClick={() => (isKept ? store.drop(open.id) : store.keep(room.id))}>{isKept ? `Kept in ${room.name}` : `Keep it in ${room.name}`}</Button>}
            {onWork !== undefined && <Button look="quiet" onClick={() => onWork.run(open.text)}>{onWork.label}</Button>}
          </footer>
        )}
      </section>
    )
  }
}

const THINKING = 'The record does not answer that by itself, so I am thinking about it. This can take a minute.'
const whichOf = (name: string, n: number): string => `${n === 2 ? 'Two' : n} things here are called “${name}”. Which one?`

/** The folders of what an answer tells are read again each time it comes into view: a change made since would be missing. */
export function useFolders(engine: OneEngine, a: Answer | undefined, of?: string): void {
  const there = a !== undefined, latest = useRef({ engine, a })
  latest.current = { engine, a }
  useEffect(() => {
    if (!there) return
    for (const c of latest.current.a?.cards ?? []) if (c.kind === 'work' || c.kind === 'run') latest.current.engine.taskContextFor(c.itemId)?.onRefresh()
  }, [there, of])
}

const Cross = (): JSX.Element => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>

const KIND = { work: 'The task', agent: 'The agent', room: 'The room', file: 'The file' } as const
function whichWords(n: Extract<Asked, { kind: 'which' }>['names'][number], engine: OneEngine): string {
  const room = n.kind === 'work' ? engine.rooms.get()?.find((r) => r.id === n.roomId)?.name : undefined
  return `${KIND[n.kind]}${room === undefined ? '' : ` in ${room}`}`
}
