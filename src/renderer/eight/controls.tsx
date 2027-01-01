import { useId, useLayoutEffect, useRef, type ButtonHTMLAttributes, type JSX, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import type { Mark } from './palette'
import './controls.css'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** One `main` in any group. `soft` for the rest, `quiet` for a button in a line of text, `danger` for a loss. */
  look?: 'main' | 'soft' | 'quiet' | 'danger'
  big?: boolean
  ref?: Ref<HTMLButtonElement>
}
export function Button({ look = 'soft', big = false, className, type = 'button', ...rest }: ButtonProps): JSX.Element {
  return <button type={type} className={`z8-btn${className ? ` ${className}` : ''}`} data-look={look} data-big={big || undefined} {...rest} />
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** A button with no words says its name to a screen reader and in its tooltip. */
  label: string
  on?: boolean
  ref?: Ref<HTMLButtonElement>
}
export function IconButton({ label, on, className, type = 'button', ...rest }: IconButtonProps): JSX.Element {
  return <button type={type} aria-label={label} title={label} aria-pressed={on} className={`z8-icon${className ? ` ${className}` : ''}`} {...rest} />
}

export interface SwitchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'role' | 'children'> {
  on: boolean
  onChange: (on: boolean) => void
  /** Name it with `aria-label`, or `aria-labelledby` the words beside it. */
  ref?: Ref<HTMLButtonElement>
}
/** On or off, at once. The mark inside says which without the colour. */
export function Switch({ on, onChange, className, ...rest }: SwitchProps): JSX.Element {
  return (
    <button type="button" role="switch" aria-checked={on} className={`z8-switch${className ? ` ${className}` : ''}`} onClick={() => onChange(!on)} {...rest}>
      <span aria-hidden="true"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={on ? 'M3 7.4l2.7 2.7L11 4.6' : 'M4 7h6'} /></svg></span>
    </button>
  )
}

export interface ChipProps {
  /** Its paper and its ink. The word is the caller's, from panel-state.ts. */
  mark?: Mark
  children: ReactNode
  /** Given, the chip is a button. */
  onClick?: () => void
  'aria-expanded'?: boolean
  'aria-controls'?: string
}
export function Chip({ mark, children, onClick, ...aria }: ChipProps): JSX.Element {
  const text = <>{mark !== undefined && <i className="z8-chip__dot" aria-hidden="true" />}{children}</>
  return onClick === undefined
    ? <span className="z8-chip" data-mark={mark}>{text}</span>
    : <button type="button" className="z8-chip" data-mark={mark} onClick={onClick} {...aria}>{text}</button>
}

export interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: readonly { id: T; label: string }[]
  onChange: (id: T) => void
  /** `sel` paints the chosen one in the selection colour, as the zoom levels are. */
  look?: 'sel' | 'plain'
}
/** One of a few. A radio group: one Tab stop, and the arrows move the choice. */
export function Choice<T extends string>({ label, value, options, onChange, look = 'plain' }: ChoiceProps<T>): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const name = useId()
  // By its words and not by the array: callers build that at every render, and every render of a room then measured the page.
  const words = options.map((o) => `${o.id} ${o.label}`).join('\n')
  // The lit one slides. Measured, because the words are of different lengths; offset boxes, so a zoomed parent does not matter.
  useLayoutEffect(() => {
    const box = host.current
    if (box === null) return
    const measure = (): void => {
      const on = box.querySelector<HTMLElement>('[aria-checked="true"]')
      if (on === null) { box.style.setProperty('--z-thumb-w', '0px'); return }
      if (on.offsetWidth === 0) return
      box.style.setProperty('--z-thumb-x', `${on.offsetLeft}px`)
      box.style.setProperty('--z-thumb-w', `${on.offsetWidth}px`)
      if (box.dataset.thumb === undefined) requestAnimationFrame(() => { box.dataset.thumb = 'live' })
    }
    // Not asked at once: that laid the whole page out in the middle of a render. The observer's first call comes after the layout and before the picture.
    const seen = new ResizeObserver(measure)
    seen.observe(box)
    for (const child of box.children) seen.observe(child)
    return () => seen.disconnect()
  }, [value, words])
  const onKey = (event: KeyboardEvent): void => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    const at = options.findIndex((o) => o.id === value)
    const next = step !== undefined ? (at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length) : event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : -1
    if (next < 0 || event.metaKey || event.ctrlKey || event.altKey) return
    event.preventDefault()
    event.stopPropagation()
    onChange(options[next]!.id)
    host.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
  }
  // With nothing chosen the first is still reachable by Tab.
  const stop = options.some((o) => o.id === value) ? value : options[0]?.id
  return (
    <div ref={host} className="z8-choice" role="radiogroup" aria-label={label} data-look={look} onKeyDown={onKey}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" id={`${name}${o.id}`} aria-checked={o.id === value} tabIndex={o.id === stop ? 0 : -1} data-choice={o.id} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}
