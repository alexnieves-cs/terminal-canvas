import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import { IconButton } from '@renderer/eight'
import { Markdown } from '@renderer/chat/Markdown'
import { Depth, type ComingAt, type DepthProps } from './Depth'
import { Lines } from './Lines'
import { baseName, changeForms, differs, rowsOf, sameTo, tally, tallyOf, type ChangeFile, type Row } from './change'
import { planForms, runForms, wordForms, type PlanStep, type RunState, type Stretch } from './forms'
import './kinds.css'

/** M1221. The things agents make, each at three depths. The forms are `forms.ts` and `change.ts`; this draws them. */
type Of = Pick<DepthProps, 'id' | 'start' | 'className' | 'ref'>

/** What somebody wrote. With `live` it is all of it, as it comes. `after`: said under every form, a verdict. */
export const WordsDepth = memo(function WordsDepth({ text, name, live = false, after, start = 'full', ...of }: Of & { text: string; name: string; live?: boolean; after?: ReactNode }): JSX.Element {
  const f = useMemo(() => wordForms(text), [text])
  const show = (n: number): JSX.Element => <div className="zd-words">{f.blocks.slice(0, n).map((b, i) => <div key={i} data-at={`b${i}`}><Markdown text={b} /></div>)}{after}</div>
  // What somebody has selected in it as it came stays selected when it ends: it gets its marks once they let go.
  const box = useRef<HTMLDivElement>(null), [held, setHeld] = useState(live)
  useLayoutEffect(() => {
    const picked = (): boolean => { const s = getSelection(); return s !== null && !s.isCollapsed && box.current !== null && s.containsNode(box.current, true) }
    const look = (): void => { setHeld(live || picked()) }
    look()
    if (live) return
    document.addEventListener('selectionchange', look)
    return () => document.removeEventListener('selectionchange', look)
  }, [live])
  // Nothing to fold, or still being written: as it is.
  if (live || held || f.whole || f.blocks.length === 0) return <div ref={box} className={`zd-plain${of.className === undefined ? '' : ` ${of.className}`}`}>{show(f.blocks.length)}</div>
  const all = f.short >= f.blocks.length
  return <Depth {...of} name={name} title={false} start={start} line={<div className="zd-words zd-words--line"><p data-at="b0" title={f.line}>{f.line}</p>{after}</div>} short={f.short === 0 ? undefined : show(f.short)} full={all ? undefined : () => show(f.blocks.length)} more={f.more} />
})

const SAYS: Partial<Record<string, string>> = { error: 'Failed', running: 'Running', 'no result': 'No result', waits: 'Waits for you' }

/** A command and what it printed. */
export const RunDepth = memo(function RunDepth({ command, output, state, start = 'short', ...of }: Of & { command: string; output: string; state: RunState }): JSX.Element {
  const f = useMemo(() => runForms(output, state), [output, state])
  const wide = useMemo(() => f.lines.reduce((n, l) => Math.max(n, l.length), 0), [f])
  const has = f.lines.length > 0, most = roomOf(f.short.flatMap((p) => p.lines)), more = f.more || (wide > most ? WHOLE_LINES : '')
  return (
    <Depth {...of} name={`What ${command.split('\n')[0]?.slice(0, 80)} printed`} start={start} state={state}
      line={<div className="zd-run"><i aria-hidden="true">$</i><b title={command}>{command.replace(/\s*\n\s*/g, ' ⏎ ')}</b><span title={f.line}>{SAYS[state] !== undefined && <em>{SAYS[state]}</em>} {f.line}</span></div>}
      short={has ? <Printed parts={f.short} count={f.lines.length} most={most} /> : undefined}
      full={more === '' ? undefined : (at) => <Lines at={at} label="Everything it printed" count={f.lines.length} wide={wide} heightOf={ROW} keyOf={(i) => `o${i}`} draw={(i) => <code className="zd-out">{f.lines[i]}</code>} />}
      more={more} />
  )
})
const ROW = (): number => 20

/** A line may be a whole file. The short form has this much of it, from near `at` where something in it matters, and says how much more there is. */
const LONG = 600, MANY = 160
/** Less of each when there are many, or the short form is the longer one. */
const roomOf = (lines: readonly string[]): number => (lines.filter((l) => l.length > MANY).length > 3 ? MANY : LONG)
function partOf(text: string, most: number, at = 0): { from: number; to: number; rest: JSX.Element | null } {
  if (text.length <= most) return { from: 0, to: text.length, rest: null }
  const from = at > most * 0.66 ? Math.max(0, Math.min(at - Math.round(most / 6), text.length - most)) : 0
  return { from, to: from + most, rest: <em> {(text.length - most).toLocaleString('en')} more letters</em> }
}
const WHOLE_LINES = 'The long lines in full'

function Printed({ parts, count, most }: { parts: readonly Stretch[]; count: number; most: number }): JSX.Element {
  const last = parts[parts.length - 1]
  const skipped = (from: number, to: number): JSX.Element | null => (to <= from ? null : <div key={`g${from}`} className="zd-row zd-gap">{to - from === 1 ? '1 line' : `${to - from} lines`}</div>)
  return (
    <div className="zd-rows">
      {parts.map((p, n) => { const before = parts[n - 1]; return [skipped(before === undefined ? 0 : before.from + before.lines.length, p.from), ...p.lines.map((l, i) => <div key={p.from + i} data-at={`o${p.from + i}`} className="zd-row"><code className="zd-out">{l.slice(0, most)}{partOf(l, most).rest}</code></div>)] })}
      {last !== undefined && skipped(last.from + last.lines.length, count)}
    </div>
  )
}

/** A change: one file or many. `problem`: it was not made, and why. */
export const ChangeDepth = memo(function ChangeDepth({ files, name, state, problem, start = 'short', ...of }: Of & { files: readonly ChangeFile[]; /** What it is called over it. The file's own name when it is one. */ name?: string; state?: string; problem?: string }): JSX.Element {
  // Open, it says the whole path of one file too. Short, the name of one is over it already.
  const rows = useMemo(() => rowsOf(files, false), [files])
  const f = useMemo(() => changeForms(files, files.length === 1 ? rowsOf(files) : rows), [files, rows])
  const shown = f.short.flatMap((r) => (r.kind === 'line' ? [r.line.text] : [])), most = roomOf(shown)
  const more = f.more || (shown.some((l) => l.length > most) ? WHOLE_LINES : '')
  const one = files.length === 1 ? files[0] : undefined
  const called = name ?? (one === undefined ? '' : baseName(one.path) || 'A file')
  const much = tally(tallyOf(files)), own = problem ?? f.line
  // What it was to be is not what was done.
  const unsure = problem === undefined && state !== undefined ? SAYS[state] : undefined
  return (
    <Depth {...of} name={one === undefined ? name ?? `${files.length} files` : one.path || 'A file'} start={start} state={state}
      line={<div className="zd-change">{called !== '' && <b title={one?.path}>{called}</b>}{name === undefined && one !== undefined && one.path.includes('/') && <span className="zd-where" title={one.path}>{one.path.slice(0, one.path.lastIndexOf('/'))}</span>}{(own !== much || unsure !== undefined) && <span title={own}>{unsure !== undefined && <em>{unsure}</em>} {own !== much && own}</span>}{one !== undefined && problem === undefined && <Tallied much={much} />}</div>}
      short={problem !== undefined ? <pre className="zd-problem">{problem}</pre> : rows.length === 0 ? undefined : <div className="zd-rows">{f.short.map((r) => <div key={r.key} data-at={r.key} className="zd-row" data-kind={r.kind}><OneRow row={r} files={files} most={most} /></div>)}</div>}
      full={problem !== undefined || more === '' ? undefined : (at) => <WholeChange files={files} rows={rows} at={at} />}
      more={more} />
  )
})

const Tallied = ({ much }: { much: string }): JSX.Element => <span className="zd-tally">{much.split(' ').map((x) => <i key={x} data-sign={x[0]}>{x}</i>)}</span>

/** All of it, to review in: by file, each line with its number, and the part of a line that changed. */
export function WholeChange({ files, rows, at }: { files: readonly ChangeFile[]; rows: readonly Row[]; at: ComingAt | null }): JSX.Element {
  const wide = useMemo(() => rows.reduce((n, r) => (r.kind === 'line' ? Math.max(n, r.line.text.length + 3 * tabs(r.line.text)) : n), 0), [rows])
  const heads = useMemo(() => rows.flatMap((r, i) => (r.kind === 'file' ? [i] : [])), [rows])
  const tallies = useMemo(() => files.map((f) => tally(tallyOf([f]))), [files])
  const heightOf = useCallback((i: number): number => rowHeight(rows[i]), [rows])
  return (
    <Lines at={at} label="The whole change" count={rows.length} wide={wide} heightOf={heightOf} keyOf={(i) => rows[i]?.key ?? String(i)} draw={(i) => <OneRow row={rows[i] as Row} files={files} much={tallies[rows[i]?.file ?? 0]} />}
      {...(files.length === 0 ? {} : { headHeight: 36, head: (first: number, to: (i: number) => void) => {
        const n = rows[first]?.file ?? 0, f = files[n]
        return <><b title={f?.path}>{f?.path}</b><Tallied much={tallies[n] ?? ''} />{files.length > 1 && <><span>{n + 1} of {files.length}</span>
          <IconButton label="The file before" disabled={n === 0} onClick={() => to(heads[n - 1] ?? 0)}><Arrow up /></IconButton><IconButton label="The next file" disabled={n === files.length - 1} onClick={() => to(heads[n + 1] ?? 0)}><Arrow /></IconButton></>}</>
      } })} />
  )
}
const tabs = (s: string): number => s.split('\t').length - 1
const rowHeight = (r: Row | undefined): number => (r?.kind === 'file' ? 36 : r?.kind === 'line' ? 20 : 26)
const Arrow = ({ up = false }: { up?: boolean }): JSX.Element => <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d={up ? 'M3.5 10L8 5.5 12.5 10' : 'M3.5 6L8 10.5 12.5 6'} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>

const OneRow = memo(function OneRow({ row, files, much, most }: { row: Row; files: readonly ChangeFile[]; much?: string; /** How many letters of a line there is room for. All of them when it does not say. */ most?: number }): JSX.Element {
  if (row.kind === 'file') { const f = files[row.file]; return <div className="zd-file"><b title={f?.path}>{f?.path}</b>{f?.from !== undefined && <span>was {f.from}</span>}{f?.is !== 'changed' && <span>{f?.is === 'added' ? 'New' : 'Deleted'}</span>}{much !== undefined && <Tallied much={much} />}</div> }
  if (row.kind !== 'line') return <div className="zd-gap">{row.words}</div>
  const { sign, text, was, now } = row.line, part = row.twin === undefined ? null : differs(text, row.twin)
  const { from, to, rest } = most !== undefined ? partOf(text, most, part?.[0] ?? (row.twin === undefined ? 0 : sameTo(text, row.twin))) : { from: 0, to: text.length, rest: null }, cut = (a: number, b: number): string => text.slice(Math.max(a, from), Math.max(from, Math.min(b, to)))
  // The sign is written as well as coloured, so it reads without the colour and aloud.
  return <code className="zd-diff" data-sign={sign}><i data-n={sign === '+' ? now : was} /><u>{sign}</u>{from > 0 && '…'}{part === null ? cut(0, to) : <>{cut(0, part[0])}<mark>{cut(...part)}</mark>{cut(part[1], to)}</>}{rest}{row.line.bare === true && <em> no newline at the end</em>}</code>
})

const MARK: Record<PlanStep['is'], string> = { done: '✓', waiting: '!', 'under way': '◐', 'to come': '○', dropped: '–' }
/** A plan: how far it is and what needs you, then what is left, then every task. */
export const PlanDepth = memo(function PlanDepth({ steps, name = 'The plan', start, ...of }: Of & { steps: readonly PlanStep[]; name?: string }): JSX.Element {
  const f = useMemo(() => planForms(steps), [steps])
  const list = (some: readonly PlanStep[]): JSX.Element => <ul className="zd-plan">{some.map((s) => <li key={s.id} data-at={s.id} data-is={s.is}><i aria-hidden="true">{MARK[s.is]}</i><span><b>{s.title}</b><small>{s.says}</small></span></li>)}</ul>
  return <Depth {...of} name={name} start={start} line={f.line} short={f.short.length === 0 ? undefined : list(f.short)} full={f.more === '' ? undefined : list(steps)} more={f.more} />
})
