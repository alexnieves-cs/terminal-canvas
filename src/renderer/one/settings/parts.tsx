import { useId, type JSX, type ReactNode } from 'react'
import { Choice, Switch } from '@renderer/eight'

export interface LineProps {
  title: string
  /** One sentence, when the title does not say it all. */
  words?: ReactNode
  problem?: string | null
}

/** One setting: what it is on the left, its control on the right, and under both when there is no room. */
export function Line({ title, words, problem, children, ids }: LineProps & { children?: ReactNode; ids?: { title: string; words: string } }): JSX.Element {
  return (
    <div className="one-set__line">
      <div>
        <p className="one-set__title" id={ids?.title}>{title}</p>
        {words !== undefined && <p className="one-set__words" id={ids?.words}>{words}</p>}
        {problem != null && <p className="one-set__problem" role="alert">{problem}</p>}
      </div>
      {children}
    </div>
  )
}

export function SwitchLine({ on, onChange, disabled, ...line }: LineProps & { on: boolean; onChange: (on: boolean) => void; disabled?: boolean }): JSX.Element {
  const id = useId()
  const ids = { title: `${id}t`, words: `${id}w` }
  return <Line {...line} ids={ids}><Switch on={on} onChange={onChange} disabled={disabled} aria-labelledby={ids.title} aria-describedby={line.words === undefined ? undefined : ids.words} /></Line>
}

export function ChoiceLine<T extends string>({ value, options, onChange, ...line }: LineProps & { value: T; options: readonly { id: T; label: string }[]; onChange: (id: T) => void }): JSX.Element {
  return <Line {...line}><Choice label={line.title} value={value} options={options} onChange={onChange} /></Line>
}
