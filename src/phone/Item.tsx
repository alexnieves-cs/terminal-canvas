import { useCallback, useEffect, useRef, useState, type JSX, type ReactNode } from 'react'
import { Button, Chip } from '@renderer/eight'
import type { DecideAct, DecideItem, DecideShort } from '@shared/decide'
import { PHONE_WORDS_MAX, PLAIN_BUTTON } from '@shared/phone-page'
import { answer, show } from './door'
import { counted, KIND, RISK } from './words'

/**
 * M1311. ONE THING THAT WAITS, and the answer to it.
 *
 * What is on screen is one look: the Mac gave a key for exactly this version.
 * An answer uses that key, and when nothing comes back it is the same key that is
 * sent again, so pressing twice, a lost network and a slow Mac all end in one answer.
 * The page never says something was done until the Mac has said so.
 */
type Now =
  | { at: 'looking' }
  | { at: 'shown' }
  | { at: 'sending'; act: DecideAct; slow: boolean }
  /** The Mac said what became of it. `again`: what is shown is not how it is any more. */
  | { at: 'said'; ok: boolean; text: string; again: boolean }
  | { at: 'silent'; act?: DecideAct }

const LABEL: Record<DecideAct, string> = { accept: 'Accept', 'send-back': 'Send back', 'send-back-plain': PLAIN_BUTTON, allow: 'Allow once', deny: 'Deny' }
/** A Mac that is only slow gets asked again by itself, this often, before a person is. */
const TRIES = 4
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

export const Next = (): JSX.Element => <svg className="next" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9.5 5.5L16 12l-6.5 6.5" /></svg>
const Part = ({ title, children }: { title: string; children: ReactNode }): JSX.Element => <section className="part"><h2>{title}</h2>{children}</section>

function Proof({ s }: { s: DecideShort }): JSX.Element {
  const c = s.changed
  return (
    <>
      {s.request !== undefined && (
        <Part title="What it wants to do">
          {!s.item.title.includes(s.request.tool) && <p className="quiet">{`With ${s.request.tool}`}</p>}
          <pre>{s.request.action}</pre>
          {s.request.rest !== undefined && (/^\s*[{[]/.test(s.request.rest) ? <pre>{s.request.rest}</pre> : <p className="long">{s.request.rest}</p>)}
          <Chip mark={s.request.risk === 'high' ? 'fail' : s.request.risk === 'medium' ? 'need' : 'idle'}>{RISK[s.request.risk]}</Chip>
        </Part>
      )}
      {s.open.length > 0 && <Part title="Not proven"><ul className="open">{s.open.map((o, i) => <li key={i}>{o}</li>)}</ul></Part>}
      {s.asked !== undefined && <Part title="What was asked"><p className="long">{s.asked}</p></Part>}
      {c !== undefined && (
        <Part title="What changed">
          <p>{counted(c.files, 'file')}, <span className="plus">{c.added} added</span>, <span className="minus">{c.removed} removed</span></p>
          {c.list !== undefined && c.list.length > 0 && <details><summary>Which files<Next /></summary><ul className="files">{c.list.map((f) => <li key={f.path}><code>{f.path}</code><span>{f.note !== undefined && `${f.note} `}{(f.note === undefined || f.added + f.removed > 0) && <><span className="plus">+{f.added}</span> <span className="minus">−{f.removed}</span></>}</span></li>)}</ul>{c.more !== undefined && <p className="quiet">{`And ${counted(c.more, 'more file')}, on the Mac.`}</p>}</details>}
        </Part>
      )}
      {s.story.length > 0 && (
        <Part title="How it went">
          <ol className="story">{s.story.map((h, i) => <li key={i}><b>{h.did}</b>{h.saw.map((x, k) => <span key={k}>{x}</span>)}{h.said.map((x, k) => <q key={k}>{x}</q>)}</li>)}</ol>
        </Part>
      )}
      {s.checks.length > 0 && (
        <Part title="Checks that ran"><ul className="files">{s.checks.map((k, i) => <li key={i}><code>{k.command}</code><span>{k.outcome}{k.onThisChange ? '' : ', on an earlier version'}</span></li>)}</ul></Part>
      )}
      {s.costUsd !== undefined && <p className="quiet">{`Cost ${s.costPartial ? 'at least ' : ''}$${s.costUsd.toFixed(2)}`}</p>}
    </>
  )
}

export function Item({ item, onDone, onUnpaired }: { item: DecideItem; onDone: () => void; onUnpaired: () => void }): JSX.Element {
  const [now, setNow] = useState<Now>({ at: 'looking' })
  const [seen, setSeen] = useState<{ short: DecideShort; key: string } | null>(null)
  const [words, setWords] = useState<string | null>(null)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const look = useCallback(async () => {
    setNow({ at: 'looking' })
    setWords(null)
    const r = await show(item.id)
    if (!here.current) return
    if (r.kind === 'unpaired') return onUnpaired()
    if (r.kind !== 'ok') { setSeen(null); return setNow({ at: 'silent' }) }
    if (!r.value.ok) { setSeen(null); return setNow({ at: 'said', ok: false, text: r.value.reason, again: r.value.no !== 'gone' && r.value.no !== 'answered' }) }
    setSeen(r.value)
    setNow({ at: 'shown' })
  }, [item.id, onUnpaired])
  useEffect(() => { void look() }, [look])

  const send = async (act: DecideAct): Promise<void> => {
    if (seen === null) return
    setNow({ at: 'sending', act, slow: false })
    const slow = setTimeout(() => { if (here.current) setNow((n) => (n.at === 'sending' ? { ...n, slow: true } : n)) }, 4000)
    for (let n = 0; n < TRIES && here.current; n++) {
      if (n > 0) await pause(1500 * n)
      const r = await answer(seen.key, act, act === 'send-back' ? words?.trim() : undefined)
      if (r.kind === 'unreachable') continue
      clearTimeout(slow)
      if (!here.current) return
      if (r.kind === 'unpaired') return onUnpaired()
      if (r.kind === 'refused') return setNow({ at: 'said', ok: false, text: 'The Mac did not take that answer, so nothing was done. Answer it there.', again: false })
      setNow({ at: 'said', ok: r.value.ok, text: r.value.ok ? r.value.said : r.value.reason, again: !r.value.ok && ['moved', 'old', 'quiet'].includes(r.value.no) })
      if (r.value.ok) onDone()
      return
    }
    clearTimeout(slow)
    if (here.current) setNow({ at: 'silent', act })
  }

  const s = seen?.short, can = s?.can ?? []
  // What this phone is not let do is said, not left as a gap.
  const only = s === undefined || s.cannot !== undefined ? s?.cannot
    : s.item.kind === 'work' && !can.includes('accept') ? 'Accepting it is done on the Mac.' : s.item.kind === 'request' && !can.includes('allow') ? 'Allowing it is done on the Mac.' : undefined
  const press = (act: DecideAct, look2: 'main' | 'soft' | 'danger' = 'soft'): JSX.Element | null => (can.includes(act) ? <Button key={act} look={look2} big onClick={() => { void send(act) }}>{LABEL[act]}</Button> : null)

  return (
    <main className="item">
      <div className="item__top">
        <span className="quiet">{KIND[item.kind]}{item.room === undefined ? '' : ` in ${item.room.name}`}</span>
        <h1 className="hello">{item.title}</h1>
        {item.kind !== 'request' && <p className="quiet">{s?.standing ?? item.why}</p>}
      </div>
      {now.at === 'looking' && <p className="quiet" role="status">Reading it on the Mac</p>}
      {s !== undefined && <Proof s={s} />}
      <div className="acts" role={now.at === 'said' || now.at === 'silent' ? 'alert' : undefined}>
        {now.at === 'shown' && (words !== null
          ? <>
              <label htmlFor="words">What should change?</label>
              <textarea id="words" rows={3} maxLength={PHONE_WORDS_MAX} value={words} autoFocus onChange={(e) => setWords(e.target.value)} />
              <div className="pair"><Button big onClick={() => setWords(null)}>Not now</Button><Button look="main" big disabled={words.trim() === ''} onClick={() => { void send('send-back') }}>Send back</Button></div>
            </>
          : <>
              {only !== undefined && <p>{only}</p>}
              {can.includes('accept') && s?.landing !== undefined && <p>{s.landing}</p>}
              {press('accept', 'main')}{press('allow', 'main')}
              {can.includes('send-back') ? <Button big onClick={() => setWords('')}>Send back</Button> : press('send-back-plain')}
              {press('deny', 'danger')}
            </>)}
        {now.at === 'sending' && <p role="status">{now.slow ? 'The Mac has not answered yet. It is asked again with the same answer, which counts once.' : 'Sending'}</p>}
        {now.at === 'said' && <><p className={now.ok ? 'good' : 'wrong'}>{now.text}</p>{now.again && <Button look="main" big onClick={() => { void look() }}>Look again</Button>}{now.ok && <Button big onClick={() => history.back()}>Back</Button>}</>}
        {now.at === 'silent' && (
          <><p className="wrong">{now.act === undefined ? 'No answer from the Mac. It may be asleep or on another network.' : 'No answer from the Mac, so nobody can say yet whether this went through. Trying again is safe: it counts once.'}</p>
            <Button look="main" big onClick={() => { void (now.act === undefined ? look() : send(now.act)) }}>Try again</Button></>
        )}
      </div>
    </main>
  )
}
