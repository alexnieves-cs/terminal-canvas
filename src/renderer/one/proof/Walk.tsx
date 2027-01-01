import { useEffect, useMemo, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import { sinceStartWords } from '@shared/replay'
import { CheckRunOutput } from '@renderer/checks/CheckRunOutput'
import { AgentShape, Button, IconButton, useStill } from '@renderer/eight'
import { browsedWords } from './browse'
import { FileSheet } from './FileSheet'
import { agentIn, eventWords } from './hops'
import { Page } from './Page'
import { quoted, type NameOf } from './Story'
import { opensAt, outputOf, safe, trackOf, type Step } from './steps'
import { breaksOf, comparedWith, filesAt, paceOf, partOf } from './stops'
import { useHistory, type Made, type Work } from './use-history'
import './walk.css'

const TOLD = 'told'
const NO_STEPS: readonly Step[] = []
const and = (all: readonly string[]): string => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1] as string}`)
const some = (paths: readonly string[]): string => and(paths.length > 3 ? [...paths.slice(0, 2).map(quoted), `${paths.length - 2} more files`] : paths.map(quoted))

/**
 * M1212. Drag back through how it was made: every file as it stood, what had
 * just come into it, who had it, what broke and what fixed it. All of it was
 * recorded while it happened, and where the record has a hole it says so.
 *
 * Grew out of the walk of M1141. `useHistory` reads it, `stops.ts` says where it stands.
 */
export function Walk({ nameOf, ...work }: Work & { nameOf: NameOf }): JSX.Element | null {
  const made = useHistory(work)
  const steps = made?.steps ?? NO_STEPS
  // Until you touch it, it stands on the last thing that was made. 'end' is the end wherever that is: more can be recorded while this is open.
  const [picked, setPicked] = useState<number | 'end' | null>(null)
  const [playing, setPlaying] = useState(false)
  /** What you chose to look at. Null: whatever the step is about. */
  const [pinned, setPinned] = useState<string | null>(null)
  const [dragged, setDragged] = useState(false)
  const still = useStill()
  const box = useRef<HTMLElement>(null)
  const track = useMemo(() => trackOf(steps), [steps]), pace = useMemo(() => paceOf(steps), [steps]), breaks = useMemo(() => breaksOf(steps), [steps])
  const last = steps.length - 1
  const at = picked === null ? opensAt(steps) : picked === 'end' ? last : Math.min(picked, last)
  const go = (n: number, by: 'drag' | 'play' | 'press'): void => { setDragged(by === 'drag'); setPicked(n >= last ? 'end' : Math.max(0, n)) }
  const next = pace.find((p) => p.at > at)?.at ?? last

  // Going somewhere else takes away what was pressed to get there. The keyboard goes to the slider and stays in the walk.
  const keep = (): void => { requestAnimationFrame(() => { const el = box.current, has = document.activeElement; if (el !== null && (has === null || has === document.body)) el.querySelector<HTMLElement>('input[type="range"]')?.focus({ preventScroll: true }) }) }

  useEffect(() => {
    if (!playing) return undefined
    if (at >= last || still) { setPlaying(false); return undefined }
    const timer = setTimeout(() => {
      // Playing on takes away a picture or a button the keyboard may be on.
      const inside = box.current?.contains(document.activeElement) === true
      go(next, 'play')
      if (inside) keep()
    }, pace.find((p) => p.at >= at)?.ms ?? 700)
    return () => clearTimeout(timer)
  }, [playing, at, last, next, still]) // eslint-disable-line react-hooks/exhaustive-deps

  if (work.events.length === 0) return null
  if (made === null) return <section className="proof-walk" aria-label="How it was made" aria-busy="true"><p className="proof-walk__wait">Reading how it was made…</p></section>
  const step = steps[at]
  if (step === undefined) return null
  const play = (): void => {
    if (playing) { setPlaying(false); return }
    const over = picked === null || at >= last
    // With Reduce Motion nothing runs by itself: each press goes on to the next stop.
    if (still) { go(over ? 0 : next, 'press'); return }
    if (over) go(0, 'play')
    setPlaying(true)
  }
  /** The hand-over before or after this one: what the shift key steps by. */
  const moment = (by: 1 | -1): number => { let i = at + by; while (i > 0 && i < last && steps[i]?.kind !== 'event' && steps[i]?.kind !== 'hole') i += by; return i }
  const onKey = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement)) return
    const on = e.target.matches('input[type="range"]')
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.shiftKey && !e.target.matches('pre, .proof-file__box')) { e.preventDefault(); setPlaying(false); go(moment(e.key === 'ArrowRight' ? 1 : -1), 'press'); keep() }
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !e.shiftKey && !on && !e.target.matches('pre, .proof-file__box, .proof-walk__event')) { e.preventDefault(); setPlaying(false); go(at + (e.key === 'ArrowRight' ? 1 : -1), 'press'); keep() }
    else if (e.key === ' ' && on) { e.preventDefault(); if (!e.repeat) play() }
  }

  const said = sentence(step, made, nameOf)
  const when = sinceStartWords(step.at, (steps[0] as Step).at)
  const part = partOf(step)
  const pressTo = (n: number): void => { setPlaying(false); setPinned(null); go(n, 'press'); keep() }
  const pin = (p: string | null): void => { setPinned(p); keep() }
  return (
    <section ref={box} className="proof-walk" aria-label="How it was made" data-proof-walk={steps.length} onKeyDown={onKey}>
      <div className="proof-walk__top" data-mark={step.mark}>
        {part !== null && <em>{part}</em>}
        <p className="proof-walk__said" data-proof-step={at}><b>{said}</b></p>
        <span>{when}</span>
      </div>
      <Stop key={made.history === null ? at : undefined} made={made} at={at} nameOf={nameOf} pinned={pinned} setPinned={pin} calm={dragged || still} go={pressTo} breaks={breaks} pause={() => setPlaying(false)} />
      {at === last && <More n={made.more} />}
      {at === last && made.unbrowsed !== null && <p className="proof-walk__why">{made.unbrowsed === 'unread' ? 'What was done in a browser could not be read just now, so it is not shown.' : 'Only the newest steps in a browser are kept here. There may have been more before them.'}</p>}
      <div className="proof-walk__foot">
        <IconButton label={still ? 'Next step' : playing ? 'Pause' : 'Play it back'} onClick={play}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : still ? 'M6 5.2v13.6L15.500 12zM16 5h2.600v14H16z' : 'M8 5.2v13.6L19 12z'} /></svg>
        </IconButton>
        <div className="proof-walk__track">
          <div className="proof-walk__marks">
            {breaks.map((b) => <button key={b.at} type="button" data-on={b.at === at} style={{ left: `${(b.at / Math.max(1, last)) * 100}%` }} title={`Where it broke, ${sinceStartWords((steps[b.at] as Step).at, (steps[0] as Step).at)}`} aria-label="Go to where it broke" onClick={() => pressTo(b.at)}>
              <svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true"><path fill="currentColor" d="M8 12 1 1h5l1.500 3L9 1h6z" /></svg>
            </button>)}
          </div>
          <input type="range" min={0} max={last} step={1} value={at} aria-label="Step in how it was made" aria-valuetext={`${part === null ? '' : `${part}. `}${said}, ${when}`} style={{ '--z-proof-track': track } as React.CSSProperties}
            onChange={(e) => { setPlaying(false); go(Number(e.target.value), 'drag') }} />
        </div>
        <span className="proof-walk__at">{at + 1} of {steps.length}</span>
      </div>
    </section>
  )
}

function sentence(s: Step, made: Made, nameOf: NameOf): string {
  if (s.kind === 'edit') return `${nameOf(s.agent)} changed ${some(s.made.length === 0 ? [s.path] : s.made.map((t) => made.relative(t.path) ?? t.path))}`
  if (s.kind === 'run') return `${nameOf(s.agent)} ran a command${s.failed ? ', and it failed' : ''}`
  if (s.kind === 'browse') return `${nameOf(s.agent)} ${quoted(browsedWords(s.did))}`
  if (s.kind === 'hole') return s.blind?.length === s.paths.length ? `${some(s.paths)} changed, and the text of it was not recorded` : `${some(s.paths)} changed, and the record does not say how`
  const agent = agentIn(s.event), { did } = eventWords(s.event)
  return agent === undefined ? quoted(did) : `${nameOf(agent)} ${did}`
}

/** What a hole is, and as much of why as is known. */
function holeWords(hole: Extract<Step, { kind: 'hole' }>, made: Made, nameOf: NameOf): string {
  const one = hole.paths.length === 1, now = hole.now === true
  const what = `${now ? 'In the folder as it is,' : 'By the next hand-over'} ${one ? 'this file' : 'these files'} ${now ? (one ? 'is' : 'are') : one ? 'was' : 'were'} not what the recorded edits make of ${one ? 'it' : 'them'}.`
  const { silent, blind = [] } = hole, other = hole.paths.length - blind.length
  // Nobody is said to have done it, and not when either: a commit shows what came at any time since the one before it.
  const why = [
    ...(blind.length === 0 ? [] : [`An edit of ${one ? 'it' : other === 0 ? 'each' : some(blind)} is recorded, without the text it left.`]),
    ...(other === 0 ? [] : silent !== undefined ? [`${nameOf(silent.agent)} had the work, and that conversation ${made.lost(silent.panelId) === 'unread' ? 'could not be read just now' : 'was not kept'}.`]
      : [`Nothing recorded in this work says what changed ${one ? 'it' : blind.length > 0 ? 'the rest' : 'them'}. It may have been a command, or a person.`])
  ].join(' ')
  return `${what} ${why} From here on it shows what ${now ? 'is in the folder' : 'git has'}.`
}

const SEEN = { new: 'new', edited: '', gone: 'gone', lost: 'not known here' } as const

/** What is in front of you at one step: the files of the change down the side, and one of them, or what happened. */
function Stop({ made, at, nameOf, pinned, setPinned, calm, go, breaks, pause }: { pause: () => void; made: Made; at: number; nameOf: NameOf; pinned: string | null; setPinned: (p: string | null) => void; calm: boolean; go: (at: number) => void; breaks: ReturnType<typeof breaksOf> }): JSX.Element {
  const { steps, orders, history, relative } = made, step = steps[at] as Step
  const order = orders[at] as number, back = comparedWith(steps, at), before = back < 0 ? -1 : orders[back] as number
  const here = filesAt(steps, at, relative)
  const about = step.kind === 'edit' || step.kind === 'hole' ? here.find((p) => history?.paths.includes(p) === true) ?? TOLD : TOLD
  const open = pinned ?? about
  const side = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const ul = side.current, li = ul?.querySelector<HTMLElement>('[aria-pressed="true"]')?.parentElement
    if (ul == null || li == null || li.parentElement !== ul) return
    if (li.offsetTop < ul.scrollTop || li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = li.offsetTop - ul.clientHeight / 2
  }, [open])
  const told = <Told made={made} at={at} nameOf={nameOf} go={go} breaks={breaks} files={here} open={setPinned} pause={pause} />
  if (history === null) return <><div className="proof-walk__body proof-walk__body--alone"><div className="proof-walk__pane">{told}</div></div><p className="proof-walk__why">The files as they stood cannot be shown. {quoted(made.why ?? '')}</p></>
  const event = back < 0 ? undefined : steps[back]
  const since = back === at - 1 ? 'in this step' : event?.kind === 'event' && event.event.kind === 'assigned' ? 'since the work began' : 'since the last hand-over'
  return (
    <div className="proof-walk__body">
      <div className="proof-walk__side">
        <button type="button" className="proof-walk__told" aria-pressed={open === TOLD} onClick={() => setPinned(TOLD)}>What happened</button>
        <ul ref={side} aria-label="The files of this change">
          {history.paths.map((p) => {
            const seen = history.seen(p, order), cut = p.lastIndexOf('/') + 1
            return (
              <li key={p}><button type="button" title={quoted(p)} aria-pressed={open === p} data-seen={seen ?? 'not yet'} data-here={here.includes(p)} onClick={() => setPinned(p)}>
                <span>{quoted(p.slice(cut))}</span>{cut > 0 && <small>{quoted(p.slice(0, cut - 1))}</small>}
                {seen !== null && SEEN[seen] !== '' && <em>{SEEN[seen]}</em>}
              </button></li>
            )
          })}
        </ul>
        {pinned !== null && <button type="button" className="proof-walk__follow" onClick={() => setPinned(null)}>Follow each step</button>}
      </div>
      <div className="proof-walk__pane" data-calm={calm}>
        {open === TOLD ? told : <FileSheet key={open} path={open} history={history} order={order} before={before} since={since} calm={calm} />}
      </div>
    </div>
  )
}

/** What happened at a step, in the words it was recorded in. */
function Told({ made, at, nameOf, go, breaks, files, open, pause }: { pause: () => void; made: Made; at: number; nameOf: NameOf; go: (at: number) => void; breaks: ReturnType<typeof breaksOf>; files: readonly string[]; open: (path: string) => void }): JSX.Element {
  const step = made.steps[at] as Step
  const box = useRef<HTMLPreElement>(null)
  // A command's end is where it says how it went.
  useEffect(() => { const el = box.current; if (el !== null && step.kind === 'run') el.scrollTop = el.scrollHeight }, [step])
  if (step.kind === 'run') return <pre className="proof-walk__log" ref={box} tabIndex={0} aria-label="What it ran"><b>$ {safe(step.command)}</b>{'\n'}{outputOf(step.output)}</pre>
  if (step.kind === 'browse') return <Page key={`${step.at} ${step.did.picture ?? ''}`} step={step} pause={pause} ahead={made.steps.slice(at + 1, at + 12).find((s) => s.kind === 'browse' && s.did.picture !== undefined)} />
  if (step.kind === 'edit') {
    if (step.lines.length === 0) return <div className="proof-walk__event" tabIndex={0}><p>The record has the name of the file and not what was typed in it.</p></div>
    return (
      <pre className="proof-walk__log" ref={box} tabIndex={0} aria-label="What it changed">
        {step.lines.map((l, i) => <span key={i} data-sign={l.sign === '+' ? 'add' : l.sign === '-' ? 'del' : undefined}>{l.sign} {l.text}{'\n'}</span>)}
        {step.more > 0 && <span>{`… and ${step.more} more lines`}</span>}
      </pre>
    )
  }
  if (step.kind === 'hole') {
    return (
      <div className="proof-walk__event" tabIndex={0}><div>
        <p>{holeWords(step, made, nameOf)}</p>
        <Files paths={step.paths} open={open} />
      </div></div>
    )
  }
  const { event } = step
  const { words } = eventWords(event)
  const runs = event.kind === 'held' ? event.checks : event.kind === 'found' && event.check !== undefined ? [event.check] : []
  const agent = agentIn(event)
  const broke = breaks.find((b) => b.at === at), answers = event.kind === 'fixed' || event.kind === 'built' ? breaks.filter((b) => b.fix === at).at(-1) : undefined
  const asked = answers === undefined ? undefined : made.steps[answers.at]
  const lost = step.lost === undefined ? null : made.lost(step.lost)
  const last = at === made.steps.length - 1
  return (
    <div className="proof-walk__event" tabIndex={0} data-broke={broke !== undefined || undefined}>
      {agent !== undefined && <AgentShape id={agent} name={nameOf(agent)} mark={step.mark} progress={1} size={56} />}
      <div>
        {asked?.kind === 'event' && <p className="proof-walk__asked">It answers this: {eventWords(asked.event).words.map((w) => quoted(w)).join(' ')}</p>}
        {words.map((w, i) => <blockquote key={i}>{quoted(w)}</blockquote>)}
        {at === 0 && event.kind === 'assigned' && <p>Nothing has been changed yet. This is where the work began.{made.history === null ? '' : ' Between two hand-overs a file is shown as the recorded edits make it, and at each hand-over as git has it.'}</p>}
        {words.length === 0 && runs.length === 0 && at !== 0 && <p>{event.kind === 'accepted' ? event.by === 'outside' ? 'It was merged by something that is not this room, so the room cannot say whether that is what was read here.' : `What was merged is change ${event.change.content.slice(0, 7)}.` : 'change' in event ? `The app read the change as ${event.change.content.slice(0, 7)}.` : 'Nothing more was recorded about this step.'}</p>}
        {lost !== null && <p>{lost === 'unread' ? 'Its conversation could not be read just now, so what it typed is not shown.' : 'Its conversation was not kept, so what it typed cannot be shown step by step.'}</p>}
        {last && made.squashed && <p>It landed as one commit, so the versions on the way there were not kept by git.</p>}
        {files.length > 0 && <Files paths={files} open={open} />}
        {runs.map((c, i) => <CheckRunOutput key={i} outputId={c.outputId} subject="a check" fallback={`${quoted(c.command)} ended with exit ${c.exitCode}. Its output was not kept.`} />)}
        {(broke?.fix !== undefined || answers !== undefined) && <p className="proof-walk__jump">
          {broke?.fix !== undefined && <Button onClick={() => go(broke.fix as number)}>See the fix</Button>}
          {answers !== undefined && <Button onClick={() => go(answers.at)}>Back to where it broke</Button>}
        </p>}
      </div>
    </div>
  )
}

const More = ({ n }: { n: number }): JSX.Element | null => (n === 0 ? null : <p className="proof-walk__why">{n.toLocaleString('en-US')} more new files lie in the folder. That is too many to look through, so they are not listed here.</p>)

function Files({ paths, open }: { paths: readonly string[]; open: (path: string) => void }): JSX.Element {
  return <ul className="proof-walk__files">{paths.slice(0, 12).map((p) => <li key={p}><button type="button" title={quoted(p)} onClick={() => open(p)}>{quoted(p)}</button></li>)}{paths.length > 12 && <li>and {paths.length - 12} more</li>}</ul>
}
