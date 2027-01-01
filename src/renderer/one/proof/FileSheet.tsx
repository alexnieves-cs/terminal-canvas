import { useLayoutEffect, useMemo, useRef, useState, type JSX } from 'react'
import { isStill } from '@renderer/eight'
import type { History, Stood } from './history'
import { sheetOf } from './stops'
import { quoted } from './Story'

const ROW = 20, OVER = 12
/** A line longer than this was not written by hand. */
const WIDE = 2000

const NOT: Record<string, string> = {
  lost: 'The record does not say what was in this file here.',
  apart: 'Git was told not to keep this file, so what was in it here is not known.',
  binary: 'This is not a text file, so it is not shown.', large: 'This file is over 1 MB, so it is not shown.',
  link: 'This is a link, or a folder with a repository of its own, so there is no text to show.', unread: 'Git could not read this file.'
}
const nots = (s: Stood): string | null => (s !== null && 'not' in s ? NOT[s.not] ?? '' : null)
const count = (n: number, sign: '+' | '−'): JSX.Element | null => (n === 0 ? null : <b data-sign={sign === '+' ? 'add' : 'del'}>{sign}{n}</b>)

/**
 * M1212. One file, whole, as it stood at one stop. Lines that came or went since
 * the stop before are marked with a sign and a colour, and the lines of the
 * change that were there already have a bar beside them.
 *
 * Only the rows in sight are drawn: it is drawn again for every step the slider passes.
 */
export function FileSheet({ path, history, order, before, since, calm }: { path: string; history: History; order: number; before: number; /** What `before` is, in words. */ since: string; /** Being dragged: it goes there at once. */ calm: boolean }): JSX.Element {
  const is = history.stood(path, order), was = history.stood(path, before)
  const sheet = useMemo(() => sheetOf(is, was, history.base(path, order)), [is, was, history, path, order])
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [high, setHigh] = useState(400)
  useLayoutEffect(() => {
    const el = box.current
    if (el === null) return undefined
    const seen = new ResizeObserver(() => setHigh(el.clientHeight))
    seen.observe(el)
    return () => seen.disconnect()
  }, [sheet === null])
  // To what changed, unless it is in sight already: a page that jumps for nothing cannot be followed.
  useLayoutEffect(() => {
    const el = box.current
    if (el === null || sheet === null) return
    const y = sheet.first * ROW
    if (y < el.scrollTop + ROW || y > el.scrollTop + el.clientHeight - 4 * ROW) el.scrollTo({ top: Math.max(0, y - el.clientHeight / 3), behavior: calm || isStill() ? 'instant' : 'smooth' })
    setTop(el.scrollTop)
  }, [sheet]) // eslint-disable-line react-hooks/exhaustive-deps

  const not = nots(is), doubt = history.doubt(path, order)
  // What went and what came can both be a key, and then the lines look the same.
  const quiet = is !== null && was !== null && 'text' in is && 'text' in was && is.text !== was.text
  if (sheet === null) return <div className="proof-file proof-file--none" data-proof-file={quoted(path)}><p>{not}</p></div>
  if (is === null && sheet.rows.length === 0) return <div className="proof-file proof-file--none" data-proof-file={quoted(path)}><p>{doubt ? 'No recorded edit had made this file by now. Something else made it, and it may have been here already.' : was === null ? 'This file did not exist yet.' : 'This file is gone.'}</p></div>
  const from = Math.max(0, Math.floor(top / ROW) - OVER), to = Math.min(sheet.rows.length, Math.ceil((top + high) / ROW) + OVER)
  const unsure = nots(was)
  return (
    <div className="proof-file" data-proof-file={quoted(path)}>
      <p className="proof-file__head">
        <span title={quoted(path)}>{quoted(path)}</span>
        <span>{unsure !== null ? 'What changed here is not in the record' : sheet.added + sheet.removed === 0 ? (is === null ? 'Taken away' : quiet ? 'What changed here is hidden, or is only a line end' : 'Not changed in this step') : <>{count(sheet.added, '+')} {count(sheet.removed, '−')} {since}</>}</span>
        <span className="proof-file__all">{count(sheet.all.added, '+')} {count(sheet.all.removed, '−')} so far</span>
      </p>
      {doubt && <p className="proof-file__doubt">This is what the recorded edits make of it. Something the record does not hold changed it too, so it may have looked different here.</p>}
      <div className="proof-file__box" ref={box} tabIndex={0} role="group" aria-label={`${quoted(path)}, as it stood`} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        <pre style={{ height: sheet.rows.length * ROW, minWidth: `calc(${Math.min(sheet.wide, WIDE)}ch + 76px)` }}>
          {sheet.rows.slice(from, to).map((r, i) => (
            <span key={from + i} data-is={r.is} style={{ top: (from + i) * ROW }}><i>{r.n ?? ''}</i><i>{r.is === 'add' ? '+' : r.is === 'del' ? '−' : ''}</i>{r.text.length > WIDE ? `${r.text.slice(0, WIDE)}…` : r.text}{'\n'}</span>
          ))}
        </pre>
      </div>
    </div>
  )
}
