import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { HandoverEvent } from '@shared/rooms'
import type { TranscriptTurn } from '@shared/transcript'
import { outward } from '@shared/outward'
import { replayPath, sinceStartWords } from '@shared/replay'
import { CheckRunOutput } from '@renderer/checks/CheckRunOutput'
import { AgentShape, IconButton } from '@renderer/eight'
import { agentIn, eventWords } from './hops'
import { quoted, type NameOf } from './Story'
import { opensAt, outputOf, trackOf, walkOf, walkPanels, type Step } from './steps'

const STEP_MS = 650

/** 'unread' is a read that failed, which says nothing about whether the conversation was kept. */
type Turns = ReadonlyMap<string, readonly TranscriptTurn[] | 'unread'>

/** The conversations of everybody who had it, read again whenever the room records something. Null until they are here. */
function useTurns(panels: readonly string[], recorded: number): Turns | null {
  const [turns, setTurns] = useState<Turns | null>(null)
  const key = `${recorded}\n${panels.join('\n')}`
  useEffect(() => {
    let live = true
    void Promise.all(panels.map(async (id): Promise<[string, readonly TranscriptTurn[] | 'unread']> => {
      try { return [id, (await window.canvas.agentSession.transcript(id)).turns] } catch { return [id, 'unread'] }
    })).then((read) => { if (live) setTurns(new Map(read)) })
    return () => { live = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return turns
}

/** M1141. Drag back through how it was made. Everything shown was recorded while it happened. */
export function Walk({ events, nameOf, root }: { events: readonly HandoverEvent[]; nameOf: NameOf; root: string | undefined }): JSX.Element | null {
  const turns = useTurns(useMemo(() => walkPanels(events), [events]), events.length)
  const steps = useMemo(() => walkOf(events, (id) => { const t = turns?.get(id); return t === undefined || t === 'unread' ? null : t }, Date.now()), [events, turns])
  // Until you touch it, it stands on the last thing that was made. 'end' is the end wherever that is: more can be recorded while this is open.
  const [picked, setPicked] = useState<number | 'end' | null>(null)
  const [playing, setPlaying] = useState(false)
  const last = steps.length - 1
  const at = picked === null ? opensAt(steps) : picked === 'end' ? last : Math.min(picked, last)
  useEffect(() => {
    if (!playing) return undefined
    const timer = setTimeout(() => { if (at >= last) setPlaying(false); else setPicked(at + 1 === last ? 'end' : at + 1) }, STEP_MS)
    return () => clearTimeout(timer)
  }, [playing, at, last])

  const step = steps[at]
  if (step === undefined) return null
  const said = sentence(step, nameOf, root)
  const when = sinceStartWords(step.at, steps[0]!.at)
  return (
    <section className="proof-walk" aria-label="How it was made" data-proof-walk={steps.length}>
      <div className="proof-walk__pane"><Pane key={at} step={step} nameOf={nameOf} lost={turns === null || step.kind !== 'event' || step.lost === undefined ? null : turns.get(step.lost) === 'unread' ? 'unread' : 'gone'} /></div>
      <div className="proof-walk__foot">
        <p className="proof-walk__said" data-proof-step={at}><b data-mark={step.mark}>{said}</b><span>{when}, {at + 1} of {steps.length}</span></p>
        <div className="proof-walk__track">
          <IconButton label={playing ? 'Pause' : 'Play it back'} onClick={() => { if (!playing && (picked === null || at >= last)) setPicked(0); setPlaying(!playing) }}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d={playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5.2v13.6L19 12z'} /></svg>
          </IconButton>
          <input type="range" min={0} max={last} step={1} value={at} aria-label="Step" aria-valuetext={`${said}, ${when}`} style={{ '--z-proof-track': trackOf(steps) } as React.CSSProperties}
            onChange={(e) => { const n = Number(e.target.value); setPlaying(false); setPicked(n >= last ? 'end' : n) }} />
        </div>
      </div>
    </section>
  )
}

function sentence(s: Step, nameOf: NameOf, root: string | undefined): string {
  if (s.kind === 'edit') return `${nameOf(s.agent)} changed ${quoted(replayPath(s.path, root))}`
  if (s.kind === 'run') return `${nameOf(s.agent)} ran a command${s.failed ? ', and it failed' : ''}`
  const agent = agentIn(s.event), { did } = eventWords(s.event)
  return agent === undefined ? quoted(did) : `${nameOf(agent)} ${did}`
}

function Pane({ step, lost, nameOf }: { step: Step; lost: 'gone' | 'unread' | null; nameOf: NameOf }): JSX.Element {
  const box = useRef<HTMLPreElement>(null)
  // A command's end is where it says how it went.
  useEffect(() => { const el = box.current; if (el !== null && step.kind === 'run') el.scrollTop = el.scrollHeight }, [step])
  if (step.kind === 'run') {
    return <pre ref={box} tabIndex={0} aria-label="What it ran"><b>$ {outward(step.command, 'an agent').text}</b>{'\n'}{outputOf(step.output)}</pre>
  }
  if (step.kind === 'edit') {
    if (step.lines.length === 0) return <p>The record has the name of the file and not what was typed in it.</p>
    return (
      <pre ref={box} tabIndex={0} aria-label="What it changed">
        {step.lines.map((l, i) => <span key={i} data-sign={l.sign === '+' ? 'add' : l.sign === '-' ? 'del' : undefined}>{l.sign} {l.text}{'\n'}</span>)}
        {step.more > 0 && <span>{`… and ${step.more} more lines`}</span>}
      </pre>
    )
  }
  const { event } = step
  const { words } = eventWords(event)
  const runs = event.kind === 'held' ? event.checks : event.kind === 'found' && event.check !== undefined ? [event.check] : []
  const agent = agentIn(event)
  return (
    <div className="proof-walk__event" tabIndex={0}>
      {agent !== undefined && <AgentShape id={agent} name={nameOf(agent)} mark={step.mark} progress={1} size={56} />}
      <div>
      {words.map((w, i) => <blockquote key={i}>{quoted(w)}</blockquote>)}
      {words.length === 0 && runs.length === 0 && <p>{'change' in event ? `The app read the change as ${event.change.content.slice(0, 7)}.` : 'Nothing more was recorded about this step.'}</p>}
      {lost !== null && <p>{lost === 'unread' ? 'Its conversation could not be read just now, so what it typed is not shown.' : 'Its conversation was not kept, so what it typed cannot be shown.'}</p>}
      {runs.map((c, i) => <CheckRunOutput key={i} outputId={c.outputId} subject="a check" fallback={`${c.command} ended with exit ${c.exitCode}. Its output was not kept.`} />)}
      </div>
    </div>
  )
}
