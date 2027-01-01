import { memo, useMemo, type JSX } from 'react'
import { shortPath } from '@renderer/palette/panel-name'
import { ChangeDepth, Depth, RunDepth, WordsDepth, type ChangeFile } from '../depth'
import { fileName, type DiffLine, type Moment } from './moments'
import '../depth/chat.css'

/**
 * M1121, M1222. One thing a chat agent did. `room` is how many lines there is space for. A full screen has space for
 * all of it, and there each thing is as deep as the person wants it. What a person wrote is never folded.
 */
export const MomentView = memo(function MomentView({ moment: m, room, of }: { moment: Moment; room: number; /** Whose it is: two agents may give a step the same number. */ of?: string }): JSX.Element {
  const full = room === Infinity, id = of === undefined ? m.id : `${of}/${m.id}`
  switch (m.kind) {
    case 'said': {
      const verdict = m.verdict !== undefined && <b className="zv-verdict">{m.verdict}</b>
      return full
        ? <WordsDepth className="zv-said" id={id} name="What it said" text={m.text} live={m.live} after={verdict} />
        : <div className="zv-said"><p>{plain(m.text)}</p>{verdict}</div>
    }
    case 'told':
      return full
        ? <Depth className="zv-order" id={id} name={`The order: ${m.what}`} line={<>{m.what}{m.undelivered !== undefined && <small>{m.undelivered}</small>}</>} full={<p>{m.text}</p>} />
        : <p className="zv-told">{m.what}</p>
    case 'you':
      return <div className="zv-you"><p>{m.text}</p>{m.undelivered !== undefined && <small>{m.undelivered}</small>}</div>
    case 'thinking':
      return <p className="zv-thinking">Thinking<i aria-hidden="true" /></p>
    case 'did':
      return <p className="zv-did" data-state={m.state}><b>{m.verb}</b> <span>{m.what}</span>{SAYS[m.state] !== undefined && <em>{SAYS[m.state]}</em>}</p>
    case 'ran':
      return full ? <RunDepth id={id} command={m.command} output={m.output} state={m.state} /> : (
        <Window title={m.command} sign="$" state={m.state} says={SAYS[m.state]}>
          {m.output !== '' && room > 0 && <pre>{last(m.output.split('\n'), room).join('\n')}</pre>}
        </Window>
      )
    case 'changed': {
      if (full) return <Changed m={m} id={id} />
      const added = m.lines.filter((l) => l.sign === '+').length
      const gone = m.lines.filter((l) => l.sign === '-').length
      return (
        <Window title={fileName(m.file) || 'a file'} state={m.state}
          says={m.state === 'error' ? 'not changed' : m.state === 'no result' || m.state === 'waits' ? SAYS[m.state] : [added > 0 ? `+${added}` : '', gone > 0 ? `-${gone}` : ''].filter(Boolean).join(' ')}>
          {room > 0 && (m.problem !== undefined ? <pre>{m.problem}</pre> : m.lines.length > 0 && <Diff lines={near(m.lines, room)} />)}
        </Window>
      )
    }
  }
})

function Changed({ m, id }: { m: Extract<Moment, { kind: 'changed' }>; id: string }): JSX.Element {
  const files = useMemo((): ChangeFile[] => {
    const cuts = [0, ...(m.cuts ?? []), m.lines.length]
    return [{ path: shortPath(m.file, 4), is: 'changed', hunks: cuts.slice(1).map((to, i) => ({ lines: m.lines.slice(cuts[i], to) })), ...(m.lines.length === 0 ? { note: 'It did not say what it changed' } : {}) }]
  }, [m])
  const problem = m.state === 'error' ? m.problem || 'It was not changed' : undefined
  return <ChangeDepth id={id} files={files} state={m.state} problem={problem} />
}

function Window({ title, sign, says, state, children }: { title: string; sign?: string; says?: string; state: string; children?: JSX.Element | false }): JSX.Element {
  return (
    <section className="zv-win" data-state={state}>
      <header>{sign !== undefined && <i aria-hidden="true">{sign}</i>}<b title={title}>{title}</b>{says !== undefined && says !== '' && <span>{says}</span>}</header>
      {children}
    </section>
  )
}

/** The sign is written as well as coloured, so it reads without the colour and aloud. */
function Diff({ lines }: { lines: readonly DiffLine[] }): JSX.Element {
  return <pre className="zv-diff">{lines.map((l, i) => <span key={i} data-sign={l.sign}>{`${l.sign} ${l.text}\n`}</span>)}</pre>
}

/** A step's outcome in a word, so its colour is not the only thing that says it. */
const SAYS: Partial<Record<string, string>> = { error: 'failed', running: 'running', 'no result': 'no result', waits: 'waits for you' }

const last = <T,>(list: readonly T[], n: number): readonly T[] => (list.length <= n ? list : list.slice(-n))
/** The part of a change around its first changed line, when there is no space for all of it. */
function near(lines: readonly DiffLine[], n: number): readonly DiffLine[] {
  const first = lines.findIndex((l) => l.sign !== ' ')
  const from = Math.max(0, Math.min(first - 1, lines.length - n))
  return lines.slice(from, from + n)
}
/** Markdown's marks are noise at a size where nobody reads the structure. */
const plain = (text: string): string => text.replace(/```[^\n]*\n?/g, '').replace(/(\*\*|__|`)/g, '').replace(/^#+\s*/gm, '')
