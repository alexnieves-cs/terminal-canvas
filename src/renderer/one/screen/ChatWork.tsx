import { memo, type JSX } from 'react'
import { Markdown } from '@renderer/chat/Markdown'
import { shortPath } from '@renderer/palette/panel-name'
import { fileName, type DiffLine, type Moment } from './moments'

/** M1121. One thing a chat agent did. `room` is how many lines there is space for; a full screen has space for all. */
export const MomentView = memo(function MomentView({ moment: m, room }: { moment: Moment; room: number }): JSX.Element {
  switch (m.kind) {
    case 'said':
      return <div className="zv-said">{room === Infinity ? <Markdown text={m.text} /> : <p>{plain(m.text)}</p>}{m.verdict !== undefined && <b className="zv-verdict">{m.verdict}</b>}</div>
    case 'told':
      return room === Infinity
        ? <details className="zv-told"><summary>{m.what}</summary><p>{m.text}</p>{m.undelivered !== undefined && <small>{m.undelivered}</small>}</details>
        : <p className="zv-told">{m.what}</p>
    case 'you':
      return <div className="zv-you"><p>{m.text}</p>{m.undelivered !== undefined && <small>{m.undelivered}</small>}</div>
    case 'thinking':
      return <p className="zv-thinking">Thinking<i aria-hidden="true" /></p>
    case 'did':
      return <p className="zv-did" data-state={m.state}><b>{m.verb}</b> <span>{m.what}</span>{SAYS[m.state] !== undefined && <em>{SAYS[m.state]}</em>}</p>
    case 'ran':
      return (
        <Window title={m.command} sign="$" state={m.state} says={SAYS[m.state]}>
          {m.output !== '' && room > 0 && <pre>{last(m.output.split('\n'), room).join('\n')}</pre>}
        </Window>
      )
    case 'changed': {
      const added = m.lines.filter((l) => l.sign === '+').length
      const gone = m.lines.filter((l) => l.sign === '-').length
      return (
        <Window title={room === Infinity ? shortPath(m.file, 4) : fileName(m.file) || 'a file'} state={m.state}
          says={m.state === 'error' ? 'not changed' : m.state === 'no result' ? 'no result' : [added > 0 ? `+${added}` : '', gone > 0 ? `-${gone}` : ''].filter(Boolean).join(' ')}>
          {room > 0 && (m.problem !== undefined ? <pre>{m.problem}</pre> : m.lines.length > 0 && <Diff lines={room === Infinity ? m.lines : near(m.lines, room)} />)}
        </Window>
      )
    }
  }
})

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
  const some = lines.slice(0, MOST)
  return <pre className="zv-diff">{some.map((l, i) => <span key={i} data-sign={l.sign}>{`${l.sign} ${l.text}\n`}</span>)}{lines.length > MOST && `\n${lines.length - MOST} more lines, in the file.`}</pre>
}

/** Nobody reads further than this in a conversation, and each line is an element. */
const MOST = 600

/** A step's outcome in a word, so its colour is not the only thing that says it. */
const SAYS: Partial<Record<string, string>> = { error: 'failed', running: 'running', 'no result': 'no result' }

const last = <T,>(list: readonly T[], n: number): readonly T[] => (list.length <= n ? list : list.slice(-n))
/** The part of a change around its first changed line, when there is no space for all of it. */
function near(lines: readonly DiffLine[], n: number): readonly DiffLine[] {
  const first = lines.findIndex((l) => l.sign !== ' ')
  const from = Math.max(0, Math.min(first - 1, lines.length - n))
  return lines.slice(from, from + n)
}
/** Markdown's marks are noise at a size where nobody reads the structure. */
const plain = (text: string): string => text.replace(/```[^\n]*\n?/g, '').replace(/(\*\*|__|`)/g, '').replace(/^#+\s*/gm, '')
