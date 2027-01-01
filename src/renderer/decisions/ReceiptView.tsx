import { useEffect, useState, type JSX } from 'react'
import { checkWords, type CheckRecord } from '@shared/check-evidence'
import { latestChecks, type Receipt } from '@shared/receipt'
import { outward, outwardLines } from '@shared/outward'
import type { ReviewDiff, ReviewFile } from '@shared/review'
import { CheckRunOutput } from '@renderer/checks/CheckRunOutput'
import type { ReviewTaskContext } from '@renderer/review/ReviewNode'
import { shellControl } from '@renderer/shell/shell-control'
import { formatAgo } from '@renderer/shell/format-ago'
import { BUSY_TONE, type Tone } from '@renderer/panels/panel-state'
import { openPoints } from './decisions-model'

/**
 * M911. THE RECEIPT, DRAWN: what was asked, what changed, what was checked on
 * this exact change, what it cost, and what nobody has proven. One column, in
 * that order, because it is read top to bottom once and then decided on.
 *
 * It draws `receiptOf`'s answer and adds no fact of its own. The two things a
 * person can do inside it are the two readings only they can make: open a
 * file's diff, and confirm a criterion.
 */
const FILES_SHOWN = 12

const OUTCOME: Record<CheckRecord['outcome'], { word: string; tone: Tone; mark: string }> = {
  passed: { word: 'passed on this change', tone: 'done', mark: '✓' },
  failed: { word: 'failed', tone: 'exited', mark: '✕' },
  stale: { word: 'ran on an older version', tone: 'needs-you', mark: '○' },
  running: { word: 'running', tone: BUSY_TONE, mark: '○' },
  'not-run': { word: 'not run', tone: 'idle', mark: '○' },
  unknown: { word: 'result unknown', tone: 'idle', mark: '○' }
}

const money = (n: number): string => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`)

/** The app's own shorthand for what is missing, as a sentence to a person who has not read the code. */
export function pointWords(point: string): string {
  const said: Record<string, string> = {
    'no check has run on this revision': 'No check has run on this change.',
    'checks ran on an earlier revision; run them again': 'The checks ran on an older version of this change.',
    'the changes moved since your review': 'It changed after you last read it.',
    'your review predates revision tracking; review again': 'Your last reading was not tied to an exact version.',
    'the checks have not been read yet': 'The checks are still being read.'
  }
  return said[point] ?? `${point.charAt(0).toUpperCase()}${point.slice(1)}.`
}

export interface Drawn {
  file: (f: ReviewFile, base: string, root: string, plain: JSX.Element) => JSX.Element
  check: (c: Receipt['checks'][number], row: JSX.Element) => JSX.Element
}

export function ReceiptView({ receipt, checks, files, context, onChecksStarted, story, missing = [], told = false, draw }: {
  receipt: Receipt
  checks: readonly CheckRecord[] | null
  files: readonly ReviewFile[] | null
  context?: ReviewTaskContext
  onChecksStarted: () => void
  /** M1141. How it was made, from a room's record. After what was asked and before what came of it. */
  story?: React.ReactNode
  /** M1141. What a room knows did not happen, as sentences. Said after an acceptance too: it stays true. */
  missing?: readonly string[]
  /** M1214. How a file and a check are drawn where there is another way to open them. `plain` and `row` are what stands here without it. */
  draw?: Drawn
  /** M1213. What was asked for is said above it already, so only its criteria are drawn. */
  told?: boolean
}): JSX.Element {
  const points = openPoints(receipt)
  const accepted = receipt.verdict === 'accepted'
  return (
    <div className="receipt" data-receipt={receipt.itemId} data-receipt-verdict={receipt.verdict}>
      {(!told || receipt.asked.criteria.length > 0) && <Section name={told ? 'It has to' : 'Asked for'} id="asked">
        {!told && <p className="receipt__text">{receipt.asked.brief ?? receipt.title}</p>}
        {receipt.asked.criteria.length > 0 && (
          <ul className="receipt__criteria">
            {receipt.asked.criteria.map((c) => (
              <li key={c.text}>
                <label>
                  <input type="checkbox" checked={c.met} data-receipt-criterion={c.met ? 'met' : 'open'} disabled={accepted || context?.onToggleCriterion === undefined}
                    onChange={(e) => context?.onToggleCriterion?.(receipt.itemId, c.text, e.target.checked)} />
                  <span>{outward(c.text, 'what was asked').text}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </Section>}

      {story !== undefined && <Section name="How it got here" id="story">{story}</Section>}

      <Section name="Changed" id="changed">
        {receipt.changed === null
          ? <p className="receipt__none">{accepted ? 'Its branch has already been merged.' : context === undefined ? 'This task has no branch of its own, so its changes cannot be told apart from yours.' : 'No changes yet.'}</p>
          : (
            <>
              <p className="receipt__text">
                {receipt.changed.files} file{receipt.changed.files === 1 ? '' : 's'}
                <span className="receipt__delta"><b data-sign="add">+{receipt.changed.added}</b> <b data-sign="del">−{receipt.changed.removed}</b></span>
              </p>
              <Files files={files} base={receipt.change?.base} root={context?.lanePath} draw={draw?.file} />
            </>
          )}
      </Section>

      <Section name="Checked" id="checked">
        <Checks receipt={receipt} records={checks} subject={receipt.title} draw={draw?.check} />
        {!accepted && context?.onRunChecks !== undefined && receipt.changed !== null && !receipt.checks.some((c) => c.onThisChange && c.outcome === 'passed') && (
          <RunChecks key={receipt.itemId} context={context} onStarted={onChecksStarted} />
        )}
      </Section>

      {/* In a room every line is always there, so what nobody measured is said and not left out. */}
      {receipt.agents.length === 0 && story !== undefined && <Section name="Cost" id="cost"><p className="receipt__none">Not measured.</p></Section>}
      {receipt.agents.length > 0 && (
        <Section name="Cost" id="cost">
          <ul className="receipt__rows">
            {receipt.agents.map((a, i) => (
              <li key={`${a.name}:${i}`} className="receipt__row">
                <span className="receipt__row-name">{a.name}{a.tool !== '' && <span className="receipt__quiet">{a.tool}</span>}</span>
                <span className="receipt__row-end">{a.costUsd === undefined ? <span className="receipt__quiet">{story === undefined ? 'not reported' : 'not measured'}</span> : money(a.costUsd)}</span>
              </li>
            ))}
            {receipt.agents.length > 1 && receipt.costUsd !== undefined && (
              <li className="receipt__row receipt__row--total"><span>{receipt.costPartial === true ? 'At least' : 'Total'}</span><span className="receipt__row-end">{money(receipt.costUsd)}</span></li>
            )}
          </ul>
        </Section>
      )}

      {(!accepted || missing.length > 0) && (
        <Section name={accepted ? 'Never happened' : 'Still unproven'} id="unproven">
          {(accepted || points.length === 0) && missing.length === 0
            ? <p className="receipt__none" data-receipt-clear>Nothing.</p>
            : <ul className="receipt__points">{(accepted ? [] : points.map(pointWords)).concat(missing).map((p) => <li key={p}>{p}</li>)}</ul>}
        </Section>
      )}
      {receipt.accepted !== undefined && (
        <Section name="Accepted" id="accepted">
          <p className="receipt__text">Into {receipt.accepted.into}, {formatAgo(receipt.accepted.at)} ago, as <code>{receipt.accepted.sha.slice(0, 7)}</code></p>
        </Section>
      )}
    </div>
  )
}

function Section({ name, id, children }: { name: string; id: string; children: React.ReactNode }): JSX.Element {
  return <section className="receipt__section" data-receipt-section={id} aria-label={name}><h3 className="receipt__name">{name}</h3><div className="receipt__body">{children}</div></section>
}

function Checks({ receipt, records, subject, draw }: { receipt: Receipt; records: readonly CheckRecord[] | null; subject: string; draw?: Drawn['check'] }): JSX.Element {
  const [open, setOpen] = useState<string | null>(null)
  if (receipt.checks.length === 0) return <p className="receipt__none">{records === null && receipt.verdict !== 'accepted' && receipt.changed !== null ? 'Reading…' : 'Nothing has been run.'}</p>
  const latest = records === null ? [] : latestChecks(records)
  return (
    <ul className="receipt__rows">
      {receipt.checks.map((c) => {
        const o = OUTCOME[c.outcome]
        const record = latest.find((r) => r.command === c.command)
        const on = open === c.command, title = record === undefined ? undefined : checkWords(record)
        const row = (
          <>
            <span className="receipt__mark" data-tone={o.tone} aria-hidden="true">{o.mark}</span>
            <code className="receipt__command">{outward(c.command, 'a check').text}</code>
            <span className="receipt__row-end">{o.word}<span className="receipt__quiet">{formatAgo(c.at)}</span></span>
          </>
        )
        if (draw !== undefined) return <li key={c.command} data-receipt-check={c.outcome}>{draw(c, <div className="receipt__row" title={title}>{row}</div>)}</li>
        return (
          <li key={c.command} data-receipt-check={c.outcome}>
            <button type="button" className="receipt__row receipt__row--press" aria-expanded={on} title={title} {...shellControl(() => setOpen(on ? null : c.command))}>{row}</button>
            {on && <CheckRunOutput outputId={c.outputId} subject={subject} />}
          </li>
        )
      })}
    </ul>
  )
}

function RunChecks({ context, onStarted }: { context: ReviewTaskContext; onStarted: () => void }): JSX.Element {
  const [command, setCommand] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const start = (c: string): void => {
    if (c.trim() === '' || busy) return
    setBusy(true)
    void (context.onRunChecks?.(context.itemId, c.trim()) ?? Promise.resolve('checks cannot be run here')).then(
      (refused) => { setBusy(false); setNote(refused ?? 'Running. The result lands here.'); if (refused === null) { setCommand(null); onStarted() } },
      (e: unknown) => { setBusy(false); setNote(String(e)) }
    )
  }
  // The suggestion is shown before it runs: it is a command on the person's machine.
  const ask = (): void => {
    setNote(null)
    setBusy(true)
    void (context.suggestCheck?.() ?? Promise.resolve(null)).catch(() => null).then((s) => { setBusy(false); setCommand(s ?? '') })
  }
  return (
    <div className="receipt__run">
      {command === null
        ? <button type="button" className="decide__button" data-receipt-run-checks disabled={busy} {...shellControl(ask)}>Run checks</button>
        : (
          <form onSubmit={(e) => { e.preventDefault(); start(command) }}>
            <label className="sr-only" htmlFor="receipt-check">Command to run</label>
            <input id="receipt-check" className="decide__input decide__input--mono" value={command} placeholder="npm test" autoFocus onChange={(e) => setCommand(e.target.value)} />
            <button type="submit" className="decide__button" disabled={busy || command.trim() === ''}>Run</button>
          </form>
        )}
      {note !== null && <p className="receipt__quiet" role="status">{note}</p>}
    </div>
  )
}

function Files({ files, base, root, draw }: { files: readonly ReviewFile[] | null; base?: string; root?: string; draw?: Drawn['file'] }): JSX.Element | null {
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  if (files === null) return null
  const shown = all ? files : files.slice(0, FILES_SHOWN)
  return (
    <ul className="receipt__rows">
      {shown.map((f) => {
        const on = open === f.path
        const plain = (
          <>
            <button type="button" className="receipt__row receipt__row--press" aria-expanded={on} disabled={base === undefined || root === undefined} {...shellControl(() => setOpen(on ? null : f.path))}>
              <code className="receipt__command">{outward(f.path, 'a file name').text}</code>
              <span className="receipt__row-end">{f.binary ? 'binary' : f.untracked ? 'new' : <><b data-sign="add">+{f.added}</b> <b data-sign="del">−{f.removed}</b></>}</span>
            </button>
            {on && base !== undefined && root !== undefined && <FileDiff root={root} base={base} file={f} />}
          </>
        )
        return <li key={f.path} data-receipt-file={outward(f.path, 'a file name').text}>{draw === undefined || f.binary || base === undefined || root === undefined ? plain : draw(f, base, root, plain)}</li>
      })}
      {files.length > shown.length && <li><button type="button" className="receipt__more" {...shellControl(() => setAll(true))}>Show {files.length - shown.length} more</button></li>}
    </ul>
  )
}

function FileDiff({ root, base, file }: { root: string; base: string; file: ReviewFile }): JSX.Element {
  const [diff, setDiff] = useState<ReviewDiff | null>(null)
  useEffect(() => {
    let live = true
    void window.canvas.review.diff({ repoRoot: root, baselineSha: base, path: file.path, untracked: file.untracked }).then(
      (d) => { if (live) setDiff(d) }, () => { if (live) setDiff({ kind: 'unavailable' }) })
    return () => { live = false }
  }, [root, base, file.path, file.untracked])
  if (diff === null) return <p className="receipt__none">Reading…</p>
  if (diff.kind !== 'diff') return <p className="receipt__none">{diff.kind === 'binary' ? 'A binary file, with no text to show.' : 'This file could not be read.'}</p>
  const shown = outwardLines(diff.lines.map((l) => l.text))
  return (
    <pre className="orch__diff receipt__diff" tabIndex={0} aria-label={`Changes in ${outward(file.path, 'a file name').text}`}>
      {diff.lines.map((l, i) => <span key={i} className={`orch__diff-line orch__diff-line--${l.kind}`}>{shown[i]}{'\n'}</span>)}
      {diff.truncated > 0 && <span className="orch__diff-line orch__diff-line--meta">{`${diff.truncated} more lines. Open the task to read them all.`}</span>}
    </pre>
  )
}
