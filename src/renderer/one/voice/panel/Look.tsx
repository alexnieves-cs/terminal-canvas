import { useEffect, useRef, useState, type JSX, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { Button, Chip, IconButton } from '@renderer/eight'
import { VoiceGlyph } from '@renderer/eight/glyphs'
import { riskWords } from '@shared/approval-risk'
import { QUICK_BACK_MAX, type QuickAct, type QuickLook, type QuickTold } from '@shared/voice'
import type { TalkStage } from './use-talk'

/**
 * M1261. ONE THING THAT WAITS, READ IN THE PANEL, with its answer under it.
 *
 * What is drawn is one look: main gave a key for exactly this version, and an
 * answer uses that key. What moved in between is refused, never taken. Words an
 * agent wrote are in quotation marks, and what the app saw for itself is not.
 */
export interface LookProps {
  look: QuickLook
  /** The answer that is on its way. */
  sending: QuickAct | undefined
  /** It stopped waiting since this was read. */
  stale: boolean
  /** Kept by the panel: an answer that was refused must not cost what was typed. */
  words: string | undefined
  onWords: (words: string | undefined) => void
  onAnswer: (act: QuickAct, words?: string) => void
  onOpen: () => void
  /** M1262. Its own microphone: the words go into this sentence. */
  speak: { label: string; onPointerDown: (e: PointerEvent<HTMLButtonElement>) => void; onClick: (e: MouseEvent<HTMLButtonElement>) => void }
  talking: TalkStage
  /** Closes it and throws away what was being said. Gives back what stood there before. */
  onQuiet: () => string
}

/** The last of them say where it stands. All of it is in the app. */
const STORY = 4
const FILES = 4
const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`
const RAN: Record<string, string> = { passed: 'passed', failed: 'failed', running: 'still running', 'not-run': 'not run', stale: 'on an earlier version' }

export function Look({ look: { short: s }, sending, stale, words, onWords, onAnswer, onOpen, speak, talking, onQuiet }: LookProps): JSX.Element {
  const [all, setAll] = useState(false)
  const c = s.changed, files = c?.list ?? [], shown = all ? files : files.slice(0, FILES)
  const can = (act: QuickAct): boolean => !stale && s.can.includes(act)
  const [writing, setWriting] = useState(words !== undefined)
  const proof = useRef<HTMLDivElement>(null)
  // The end of a long command can be the part that matters, and a thin scrollbar says too little about it.
  const [end, setEnd] = useState(false)
  const last = useRef<HTMLDivElement>(null)
  // On the screen, and not only in its box: the box itself can be below the edge of the window, or under the row of answers that stays there.
  useEffect(() => {
    if (last.current === null) return
    const seen = new IntersectionObserver((all) => { if (all.some((x) => x.isIntersecting)) setEnd(true) }, { threshold: 0.5, rootMargin: '0px 0px -64px 0px' })
    seen.observe(last.current)
    return () => seen.disconnect()
  }, [])
  const field = useRef<HTMLTextAreaElement>(null)
  const pressed = useRef(false)
  // By your press always. When it opens by itself with words you left in it, only if you are not typing somewhere else by then.
  useEffect(() => {
    if (!writing) return
    const on = document.activeElement
    if (pressed.current || on === null || on === document.body || on.getAttribute('aria-expanded') === 'true') field.current?.focus()
  }, [writing])
  // Said aloud when it arrives, and then the arrows scroll it. Only from the button that opened it, never out of a field.
  useEffect(() => { if (!writing && document.activeElement?.getAttribute('aria-expanded') === 'true') proof.current?.focus({ preventScroll: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // The field goes away with the keyboard in it, and on nothing at all no key is heard.
  const notNow = (): void => { proof.current?.focus({ preventScroll: true }); setWriting(false); if ((talking === 'off' ? words : onQuiet()) === '') onWords(undefined) }
  const label = (act: QuickAct, word: string, going: string): string => (sending === act ? going : word)
  const keys = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
    // Only out of the words, which are kept. Escape again closes the look. While they are being sent it does neither.
    e.preventDefault()
    if (sending === undefined) notNow()
  }
  // No count is not nought: a file that is new and not committed has none yet.
  const uncounted = files.some((f) => f.note === 'new' && f.added + f.removed === 0)
  const text = words ?? ''
  const more = files.length - shown.length + (c?.more ?? 0)
  return (
    <div className="quick__plan quick__look" aria-busy={sending !== undefined}>
      <div className="quick__proof" ref={proof} data-more={!end || undefined} tabIndex={0} role="group" aria-label={s.item.title}>
        {s.request !== undefined && (
          <>
            <p className="quick__head"><b>{s.request.tool}</b><Chip mark={s.request.risk === 'high' ? 'fail' : s.request.risk === 'medium' ? 'need' : 'idle'}>{riskWords(s.request.risk)}</Chip></p>
            <pre>{s.request.action}</pre>
            {s.request.rest !== undefined && <pre>{s.request.rest}</pre>}
          </>
        )}
        {s.standing !== undefined && <p className="quick__head"><b>{s.standing}</b></p>}
        {s.open.length > 0 && <section><h3>Not proven</h3><ul className="quick__open">{s.open.map((o, i) => <li key={i}>{o}</li>)}</ul></section>}
        {c !== undefined && (
          <section>
            <h3>What changed</h3>
            <p>{uncounted ? `${count(c.files, 'file')}. Lines in a new file are counted once it is committed` : `${count(c.files, 'file')}, ${c.added} ${c.added === 1 ? 'line' : 'lines'} added, ${c.removed} removed`}</p>
            <ul className="quick__files">{shown.map((f) => <li key={f.path}><code title={f.path}>{f.path.slice(f.path.lastIndexOf('/') + 1)}{' '}<i>{f.path.slice(0, Math.max(0, f.path.lastIndexOf('/')))}</i></code><span>{[f.note, f.note === undefined || f.added + f.removed > 0 ? `+${f.added} −${f.removed}` : undefined].filter((x) => x !== undefined).join(' ')}</span></li>)}</ul>
            {more > 0 && (files.length > shown.length ? <Button look="quiet" onClick={() => setAll(true)}>{`${more} more`}</Button> : <p>{`And ${count(more, 'more file')}, in the app`}</p>)}
          </section>
        )}
        {s.checks.length > 0 && <section><h3>Checks that ran</h3><ul className="quick__files">{s.checks.map((k, i) => <li key={i}><code title={k.command}>{k.command}</code><span data-bad={k.outcome === 'failed' || undefined}>{`${RAN[k.outcome] ?? 'nobody knows how it ended'}${k.onThisChange || k.outcome === 'stale' ? '' : ', on an earlier version'}`}</span></li>)}</ul></section>}
        {s.story.length > 0 && (
          <section>
            <h3>{s.story.length > STORY ? `The last ${STORY} of ${s.story.length} steps` : 'How it went'}</h3>
            <ol className="quick__story">{s.story.slice(-STORY).map((h, i) => <li key={i}><b>{h.did}</b>{h.saw.map((x, k) => <small key={k}>{x}</small>)}{h.said.map((x, k) => <q key={k}>{x}</q>)}</li>)}</ol>
          </section>
        )}
        {s.asked !== undefined && <section><h3>What was asked</h3><p className="quick__long">{s.asked}</p></section>}
        {s.costUsd !== undefined && <small>{`Cost ${s.costPartial === true ? 'at least ' : ''}$${s.costUsd.toFixed(2)}`}</small>}
        <div className="quick__end" ref={last} aria-hidden="true" />
      </div>
      {writing && (stale || can('send-back')) ? (
        <div className="quick__back" onKeyDown={keys}>
          <div className="quick__backhead"><label htmlFor="quick-back">What should change?</label><IconButton {...speak} label={talking === 'open' ? 'Stop listening' : speak.label} on={talking === 'open'} disabled={stale || sending !== undefined}><VoiceGlyph /></IconButton></div>
          <textarea id="quick-back" ref={field} rows={2} value={text} readOnly={sending !== undefined || talking !== 'off'} onChange={(e) => onWords(e.target.value)} />
          {stale && <p className="quick__not">It has changed since you read it, so this was not sent. Close it and read it again. Your words are kept</p>}
          {text.length > QUICK_BACK_MAX && <p className="quick__not">{`That is ${text.length - QUICK_BACK_MAX} more letters than the room keeps`}</p>}
          <div className="quick__acts">
            <Button look="main" disabled={stale || talking !== 'off' || text.trim() === '' || text.length > QUICK_BACK_MAX} onClick={() => onAnswer('send-back', text.trim())}>{label('send-back', 'Send it back', 'Sending it back')}</Button>
            <Button disabled={sending !== undefined} onClick={notNow}>Not now</Button>
          </div>
        </div>
      ) : (
        <>
          {stale && <p className="quick__not">It has changed since you read it. Close it and read it again</p>}
          {can('allow') && !end && <p className="quick__not">There is more of it. Scroll to the end before you allow it</p>}
          {s.cannot !== undefined && <p className="quick__not">{s.cannot}</p>}
          {can('accept') && s.landing !== undefined && <p>{s.landing}</p>}
          <div className="quick__acts">
            {can('accept') && <Button look="main" onClick={() => onAnswer('accept')}>{label('accept', 'Accept', 'Accepting')}</Button>}
            {can('allow') && <Button look="main" disabled={!end} onClick={() => onAnswer('allow')}>{label('allow', 'Allow once', 'Allowing')}</Button>}
            {can('send-back') && <Button onClick={() => { onWords(text); pressed.current = true; setWriting(true) }}>Send back</Button>}
            {can('deny') && <Button onClick={() => onAnswer('deny')}>{label('deny', 'Deny', 'Denying')}</Button>}
            <Button look="quiet" onClick={onOpen}>See all of it in the app</Button>
          </div>
        </>
      )}
    </div>
  )
}

/** What the lead answered. The cards are how it can be checked, so they are buttons and not decoration. */
export function Told({ told: t, onOpen, onClose }: { told: QuickTold; onOpen: (place: QuickTold['cards'][number]['place']) => void; onClose: () => void }): JSX.Element {
  return (
    <section className="quick__told" aria-label="The lead’s answer">
      <p className="quick__asked"><span>{t.asked}</span><Button look="quiet" onClick={onClose}>Done</Button></p>
      <p className="quick__answer">{t.said}</p>
      {t.cards.length > 0 && <ul className="quick__rooms">{t.cards.map((c) => <li key={c.id}><button type="button" onClick={() => onOpen(c.place)}><i data-mark={c.mark} aria-hidden="true" /><b>{c.title}</b><span>{c.line}</span></button></li>)}</ul>}
    </section>
  )
}
