import { useEffect, useRef, useState, type CSSProperties, type JSX } from 'react'
import type { Answer, Card, Claim, Source } from '@shared/answers'
import { checkOutputShown } from '@shared/check-output'
import { AgentShape, Button, IconButton, type Mark } from '@renderer/eight'
import { endedWords, useCheckOutput } from '@renderer/checks/CheckRunOutput'
import type { OneEngine, Place } from '../contract'
import { Depth } from '../depth'
import { ago, money } from '../lead/words'
import { linked, openWords, placeOf, samePlace, sourceWords } from './words'
import './answers.css'

/**
 * M1232. One answer, wherever it is drawn: above the bar, or kept in a room.
 * The names in a sentence are ways in, what it rests on besides is at its end, and every card opens the
 * thing it is about. What a run printed opens here, because it has no place of its own.
 */
export interface AnswerViewProps {
  answer: Answer
  engine: OneEngine
  /** Now, from the facts: what the ages are counted from. */
  now: number
  place: Place
  go: (place: Place) => void
}

type Output = Extract<Source, { at: 'output' }>
const keyOf = (s: Source): string => JSON.stringify(s)
/** The first are enough to check it by. The rest are one more press away. */
const FIRST = 2

export function AnswerView({ answer: a, engine, now, place, go }: AnswerViewProps): JSX.Element {
  const [output, setOutput] = useState<Output>()
  const came = useRef<HTMLElement | null>(null), all = useRef<HTMLDivElement>(null)
  const open = (s: Source): void => {
    const to = placeOf(s)
    if (to !== undefined) { go(to); return }
    came.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setOutput(output !== undefined && keyOf(output) === keyOf(s) ? undefined : (s as Output))
  }
  const shared = { engine, place, open, now, output }
  // One card is the thing the sentence is about: its name is on it already. And a cost's rows are its sources.
  const only = a.cards.length === 1 ? [keyOf((a.cards[0] as Card).from)] : [], rows = a.cards.flatMap((c) => (c.kind === 'cost' ? c.parts.map((p) => keyOf(p.from)) : []))
  return (
    <div ref={all} tabIndex={-1} className="answer">
      {a.say.map((c, i) => <Said key={i} claim={c} {...shared} told={[...only, ...a.say.slice(0, i).flatMap((x) => x.from.map(keyOf))]} rows={rows} />)}
      {a.asOf !== undefined && <p className="answer__asof">The lead wrote this {ago(a.asOf, now)}. The cards show how things are now.</p>}
      {a.unknown !== undefined && <div className="answer__unknown"><p>{a.unknown.say}</p><p><b>What would tell you: </b>{a.unknown.tells}</p></div>}
      {a.cards.length > 0 && <ul className="answer__cards">{a.cards.map((c) => <li key={c.id}><CardView card={c} {...shared} /></li>)}</ul>}
      {output !== undefined && <Printed key={keyOf(output)} source={output} onClose={() => { setOutput(undefined); /* A card that is at another depth by now has no such button any more. */ (came.current?.isConnected ? came.current : all.current)?.focus({ preventScroll: true }) }} />}
    </div>
  )
}

interface Shared { engine: OneEngine; place: Place; now: number; output: Output | undefined; open: (s: Source) => void; /** The sources named already, which need no name again. */ told?: readonly string[]; /** The ones a card's own rows open. */ rows?: readonly string[] }

function Said({ claim, ...rest }: { claim: Claim } & Shared): JSX.Element {
  return <p className="answer__say"><Told claim={claim} {...rest} /></p>
}

/** A sentence, with its names as links. */
function Told({ claim: c, ...rest }: { claim: Claim } & Shared): JSX.Element {
  const once = c.from.filter((s, i) => c.from.findIndex((x) => keyOf(x) === keyOf(s)) === i), cut = linked(c.text, once, rest.engine)
  return (
    <>
      {cut.parts.map((p, i) => {
        const s = p.to, to = s === undefined ? undefined : placeOf(s)
        // A span and not a button: a title is long, and a button does not break over two lines.
        return s === undefined || to === undefined || samePlace(to, rest.place) ? p.text
          : <span key={i} className="answer__name" role="link" tabIndex={0} aria-label={sourceWords(s, rest.engine)} title={sourceWords(s, rest.engine)} onClick={() => rest.open(s)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); rest.open(s) } }}>{p.text}</span>
      })}
      {' '}<Sources from={cut.rest.filter((s) => rest.rows?.includes(keyOf(s)) !== true)} when={c.when} {...rest} />
    </>
  )
}

function Sources({ from, when, told, engine, place, open, output, now }: { from: readonly Source[]; when: number | undefined } & Shared): JSX.Element | null {
  const [all, setAll] = useState(false)
  const rest = from.length - FIRST
  if (from.length === 0 && when === undefined) return null
  return (
    <span className="answer__from">
      {(all || rest === 1 ? from : from.slice(0, FIRST)).map((s) => {
        const to = placeOf(s), full = sourceWords(s, engine), words = s.at === 'proof' && told?.includes(keyOf(s)) === true ? 'Its proof' : full
        // Where you are already: said, and not a button that does nothing.
        if (to !== undefined && samePlace(to, place)) return <span key={keyOf(s)} className="answer__here">This {place.level === 'floor' ? 'floor' : place.level}</span>
        return <button key={keyOf(s)} type="button" title={full} aria-label={full} aria-expanded={to === undefined ? output !== undefined && keyOf(output) === keyOf(s) : undefined} onClick={() => open(s)}><span>{words}</span><Arrow down={to === undefined} /></button>
      })}
      {!all && rest > 1 && <button type="button" onClick={() => setAll(true)}>{rest} more</button>}
      {when !== undefined && <time dateTime={new Date(when).toISOString()}>{ago(when, now)}</time>}
    </span>
  )
}

const Arrow = ({ down = false }: { down?: boolean }): JSX.Element => <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d={down ? 'M2.5 4.5 6 8l3.5-3.5' : 'M4 2.5h5.5V8M9.2 2.8 2.8 9.2'} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>

const MORE: Record<Card['kind'], string> = { work: 'What happened', run: 'About this run', cost: 'What is not counted', agent: 'More about it' }

/**
 * M1236. At three depths: what it is and how it is, then what shows that and the way to it, then all the record says.
 * What the line said is over the other two, so they do not say it again.
 */
function CardView({ card: c, ...rest }: { card: Card } & Shared): JSX.Element {
  // The bars say what each cost already.
  const claims = c.kind === 'cost' ? c.more.slice(c.parts.length) : c.more
  const to = placeOf(c.from), here = to !== undefined && samePlace(to, rest.place)
  const most = c.kind === 'cost' && c.parts.length > 4 ? c.parts.length - 3 : 0
  const shows = (whole: boolean): JSX.Element | null => c.kind === 'work' && c.changed !== undefined ? <Changed {...c.changed} />
    : c.kind === 'cost' && c.parts.length > 0 ? <Parts card={c} cut={whole ? 0 : most} {...rest} /> : null
  const way = here ? null : <Button look="quiet" aria-label={`${openWords(c)}: ${c.title}`} onClick={() => rest.open(c.from)}>{openWords(c)}</Button>
  const body = (whole: boolean): JSX.Element => { const s = shows(whole); return <>{s !== null && <div className="answer-card__shows" data-at="shows">{s}</div>}{way !== null && <div className="answer-card__way" data-at="way">{way}</div>}</> }
  const more = [most > 0 ? `${most} more` : '', claims.length > 0 ? MORE[c.kind] : ''].filter((x) => x !== '').join(' and ').replace('and What', 'and what')
  return (
    <Depth id={c.id} name={c.title} className="answer-card" state={c.mark} start="short"
      line={<div className="answer-card__line">
        {c.kind === 'agent' ? <AgentShape id={c.agentId} name={c.title} mark={c.mark as Mark} size={34} /> : c.kind !== 'cost' && <i className="answer-card__dot" aria-hidden="true" />}
        <div>
          <h4>{c.kind === 'run' ? <code>{c.title}</code> : c.title}</h4>
          {c.kind === 'cost' && c.usd !== undefined ? <p className="answer-card__sum">{c.partial && c.usd >= 0.01 && <small>at least </small>}{money(c.usd)}</p> : <p>{c.line}</p>}
        </div>
      </div>}
      short={shows(false) === null && way === null && more === '' ? undefined : body(false)} more={more}
      full={more === '' ? undefined : <>{body(true)}
        {/* What rests on the thing the card itself opens says so no more: that is the button above it. */}
        {claims.length > 0 && <ul className="answer-card__more">{claims.map((m, i) => <li key={i}><Told claim={{ ...m, from: m.from.filter((s) => keyOf(s) !== keyOf(c.from)) as unknown as Claim['from'] }} {...rest} /></li>)}</ul>}</>} />
  )
}

function Changed({ files, added, removed }: { files: number; added: number; removed: number }): JSX.Element {
  const all = added + removed
  return (
    <div className="answer-card__changed">
      <span aria-hidden="true">{all > 0 && [added, removed].map((n, i) => n > 0 && <i key={i} data-gone={i === 1 || undefined} style={{ flexGrow: n } as CSSProperties} />)}</span>
      <small>{files} {files === 1 ? 'file' : 'files'}, {added.toLocaleString('en-US')} {added === 1 ? 'line' : 'lines'} added, {removed.toLocaleString('en-US')} removed</small>
    </div>
  )
}

/** Who the money went to, each a way to its screen, without the last few of a long list. */
function Parts({ card, cut, open, place }: { card: Extract<Card, { kind: 'cost' }>; cut: number } & Shared): JSX.Element {
  const most = card.parts[0]?.usd ?? 0, shown = card.parts.slice(0, card.parts.length - cut)
  return (
    <ul className="answer-card__parts">
      {shown.map((p, i) => {
        const to = placeOf(p.from), inside = <><span>{p.name}</span><i aria-hidden="true"><b style={{ width: `${most > 0 ? Math.max(2, (p.usd / most) * 100) : 0}%` }} /></i><em>{money(p.usd)}</em></>
        return <li key={i}>{to === undefined || samePlace(to, place) ? <div>{inside}</div> : <button type="button" title={`Go to ${p.name}`} onClick={() => open(p.from)}>{inside}</button>}</li>
      })}
    </ul>
  )
}

/** What one run printed, from the record of that run and not from whatever the terminal holds now. */
function Printed({ source, onClose }: { source: Output; onClose: () => void }): JSX.Element {
  const read = useCheckOutput(source.outputId), host = useRef<HTMLElement>(null), log = useRef<HTMLPreElement>(null)
  const record = read?.kind === 'ok' ? read.record : undefined
  useEffect(() => { host.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => {
    // The end is where a run says why it failed.
    if (log.current !== null) log.current.scrollTop = log.current.scrollHeight
    // Only what scrolls the answer: `scrollIntoView` would move the page around it as well. This is the last thing in
    // it, so its end is the end. Measured on the screen it would be wrong while the panel is still growing.
    const box = host.current?.closest<HTMLElement>('[data-answer-scroll]')
    if (box) box.scrollTop = box.scrollHeight
  }, [record])
  const text = record === undefined ? '' : checkOutputShown(record, `panel ${record.panelId}`)
  return (
    <section ref={host} tabIndex={-1} className="answer__out" aria-label="What the run printed" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() } }}>
      <header><code>{source.command}</code>{record !== undefined && <small>{endedWords(record.exitCode, record.signal)}</small>}<IconButton label="Close what it printed" onClick={onClose}><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></IconButton></header>
      {read === null || read.kind === 'loading' ? <p>Reading it.</p>
        : read.kind === 'missing' ? <p>This is not kept any more. Only the most recent runs are.</p>
          : read.kind === 'unreadable' ? <p role="alert">It could not be read: {read.why}</p>
            : <><pre ref={log} tabIndex={0}>{text === '' ? 'It printed nothing.' : text}</pre>{read.record.elided > 0 && <p>{read.record.elided.toLocaleString('en-US')} characters from the middle were not kept.</p>}</>}
    </section>
  )
}
