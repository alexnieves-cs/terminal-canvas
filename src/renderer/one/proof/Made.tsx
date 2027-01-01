import { useEffect, useMemo, useState, type JSX, type ReactNode } from 'react'
import { checkOutputShown } from '@shared/check-output'
import { outward } from '@shared/outward'
import type { ReviewDiff, ReviewFile } from '@shared/review'
import { CheckRunOutput, useCheckOutput } from '@renderer/checks/CheckRunOutput'
import type { CheckRecord } from '@shared/check-evidence'
import { ChangeDepth, Depth } from '../depth'
import { runForms } from '../depth/forms'
import { asChange } from './as-change'

/**
 * M1214. What was changed and what was run, on the proof, at three depths: the
 * same control as everywhere else in a room. A file says in its one line what
 * was changed in it when that is small, so its diff is read before it is asked for.
 */

/** A change may have hundreds of files, and each is a git of its own. */
const AT_ONCE = 4
let busy = 0
const waiting: Array<() => void> = []
/** The next that somebody still waits for. */
function more(): void { while (busy < AT_ONCE && waiting.length > 0) waiting.shift()?.() }
function inTurn<T>(go: () => Promise<T>): { done: Promise<T>; drop: () => void } {
  let dropped = false
  const done = new Promise<T>((resolve, reject) => {
    waiting.push(() => {
      if (dropped) return
      busy += 1
      void Promise.resolve().then(go).then(resolve, reject).finally(() => { busy -= 1; more() })
    })
  })
  more()
  return { done, drop: () => { dropped = true } }
}

/** One file. `plain` is its row without a diff: while that is read, and where there is none to show or only the start of one. */
export function MadeFile({ id, file, root, base, now, plain }: { id: string; file: ReviewFile; root: string; base: string; /** Which change this is: another one is read again. */ now: string; plain: ReactNode }): JSX.Element {
  const [diff, setDiff] = useState<ReviewDiff | null>(null)
  useEffect(() => {
    let live = true
    const read = inTurn(() => window.canvas.review.diff({ repoRoot: root, baselineSha: base, path: file.path, untracked: file.untracked }))
    void read.done.then((d) => { if (live) setDiff(d) }, () => { if (live) setDiff({ kind: 'unavailable' }) })
    return () => { live = false; read.drop() }
  }, [root, base, file.path, file.untracked, now])
  const made = useMemo(() => (diff === null ? null : asChange(file, diff)), [diff]) // eslint-disable-line react-hooks/exhaustive-deps
  return made === null ? <>{plain}</> : <ChangeDepth id={id} files={made} start="line" />
}

/** One check. `row` is its line: what ran, what came of it and when. All of it also says where it ran and who saw it. */
export function MadeCheck({ id, command, outcome, outputId, subject, row }: { id: string; command: string; outcome: CheckRecord['outcome']; outputId: string | undefined; subject: string; row: ReactNode }): JSX.Element {
  const read = useCheckOutput(outputId)
  const text = useMemo(() => (read?.kind === 'ok' ? checkOutputShown(read.record, subject) : ''), [read, subject])
  const state = outcome === 'failed' ? 'error' : outcome === 'running' ? 'running' : outcome === 'passed' ? 'done' : 'no result'
  const forms = useMemo(() => runForms(text, state), [text, state])
  return (
    <Depth id={id} name={`${outward(command, 'a check').text}: what it printed`} start="line" state={state} line={<div className="proof-check">{row}</div>}
      short={forms.lines.length === 0 ? undefined : <div className="zd-rows">{forms.short.map((s, n) => <div key={s.from} className="proof-check__part">{n > 0 && <div className="zd-row zd-gap">Further on</div>}{s.lines.map((l, i) => <div key={i} className="zd-row"><code className="zd-out">{l.length > LONG ? `${l.slice(0, LONG)}…` : l}</code></div>)}</div>)}</div>}
      full={() => <div className="proof-check__all"><CheckRunOutput outputId={outputId} subject={subject} /></div>}
      more={forms.more === '' ? 'Where it ran, and who saw it' : `${forms.more}, and where it ran`} />
  )
}
const LONG = 600
