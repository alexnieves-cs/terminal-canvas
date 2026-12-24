import { useEffect, useId, useRef, useState, type HTMLAttributes, type JSX, type ReactNode, type Ref } from 'react'
import { focusablesIn, useModalFocus } from '@renderer/primitives/useModalFocus'
import { AgentShape, type AgentShapeProps } from './AgentShape'
import { Button, IconButton } from './controls'
import { CloseGlyph } from './glyphs'
import './surfaces.css'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Something in it waits for you: the paper warms. Say so in words inside, too. */
  needsYou?: boolean
  ref?: Ref<HTMLElement>
}
/** A piece of paper on the ground: a room on the floor, a panel beside the screens. */
export function Card({ needsYou = false, className, ...rest }: CardProps): JSX.Element {
  return <section className={`z8-card${className ? ` ${className}` : ''}`} data-needs-you={needsYou || undefined} {...rest} />
}

export interface SheetProps {
  title: string
  onClose: () => void
  children: ReactNode
  /** Stays at the bottom while the rest scrolls. */
  actions?: ReactNode
  /** Owns the window: a veil behind it, Tab kept inside, a click outside closes. */
  modal?: boolean
  /** For a modal that shows work side by side, not one that asks a question. */
  wide?: boolean
  className?: string
}
/** Open now, the top one last: only it answers. */
const modals: HTMLElement[] = []
/** Where the keyboard was when a sheet opened, and the sheet that was in, if any. */
interface Way { at: Element | null; sheet: Element | null }
const ways = new WeakMap<Element, Way>()
/** Back to it, or to the sheet it was in when it is gone (a row its own question deleted), or on to what opened THAT. */
function wayBack(way: Way | undefined): HTMLElement | null {
  for (let w = way; w !== undefined; w = w.sheet === null ? undefined : ways.get(w.sheet)) {
    for (const to of [w.at, w.sheet]) if (to instanceof HTMLElement && to.isConnected && to !== document.body) return to
  }
  return null
}
/**
 * A sheet over the canvas. Mounted is open. It takes the keyboard when it arrives,
 * Escape closes it, and focus goes back to where it was. Without `modal` nothing
 * behind it is frozen, because the terminals behind it are still running.
 */
export function Sheet({ title, onClose, children, actions, modal = false, wide, className }: SheetProps): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const heading = useId()
  // Read while rendering: by the time an effect runs, a field inside with autoFocus has the keyboard.
  const [before] = useState((): Way => ({ at: document.activeElement, sheet: document.activeElement?.closest('.z8-sheet') ?? null }))
  const close = useRef(onClose)
  close.current = onClose
  useModalFocus(ref, modal)
  // The keys a modal cannot hear from inside: the focused button went away, and the keyboard fell to the page.
  useEffect(() => {
    const el = ref.current
    if (!modal || el === null) return undefined
    // Two that arrive together: React runs the inner one first, and the inner one is on top.
    const inner = modals.findIndex((m) => el.contains(m))
    modals.splice(inner < 0 ? modals.length : inner, 0, el)
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (modals[modals.length - 1] !== el || event.defaultPrevented || event.isComposing) return
      // From nowhere, or from a sheet under this one. Anything else that has the keyboard is a layer of its own.
      const from = event.target instanceof Node ? event.target : null
      const nowhere = from === null || from === document.body || from === document.documentElement
      if (!nowhere && (el.contains(from) || !modals.some((m) => m.contains(from)))) return
      if (event.key === 'Escape') { event.preventDefault(); close.current() }
      else if (event.key === 'Tab') { event.preventDefault(); (focusablesIn(el)[0] ?? el).focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); modals.splice(modals.indexOf(el), 1) }
  }, [modal])
  useEffect(() => {
    const el = ref.current, root = el?.closest<HTMLElement>('[data-eight][tabindex]') ?? null
    if (el !== null) ways.set(el, before)
    if (el !== null && !el.contains(document.activeElement)) el.focus({ preventScroll: true })
    return () => {
      // Only what this sheet took: focus somebody has since moved elsewhere is theirs.
      const now = document.activeElement
      // (useModalFocus has already put it back on `before.at` where it could.)
      if (now !== null && now !== document.body && now !== before.at && !el?.contains(now)) return
      // While a modal is still open the keyboard belongs in it, whatever opened this one.
      const under = modals.filter((m) => m !== el && m.isConnected).pop()
      const to = wayBack(before)
      const goal = under !== undefined && (to === null || !under.contains(to)) ? under : to
      // What opened it may be gone, or in a level the camera has left, where nothing takes the keyboard. Then it is
      // the window's: on the page itself no key would be heard again.
      for (const el of [goal, under ?? null, root]) { el?.focus({ preventScroll: true }); if (el !== null && document.activeElement === el) break }
    }
  }, [before])
  return (
    <>
      {modal && <div className="z8-veil" onClick={onClose} />}
      <div
        ref={ref} role="dialog" aria-modal={modal || undefined} aria-labelledby={heading} tabIndex={-1}
        className={`z8-sheet${className ? ` ${className}` : ''}`} data-modal={modal || undefined} data-wide={wide || undefined}
        onKeyDown={(event) => {
          // What is behind a modal is not to be worked from inside it. A key heard by the window's own root (⌘,) has been heard by now.
          // Tab goes on: what keeps it in here listens on the document.
          if (modal && event.key !== 'Tab') {
            event.stopPropagation()
            if ((event.metaKey || event.ctrlKey) && ['+', '=', '-', '_', '0'].includes(event.key)) event.preventDefault()
          }
          // A text field mid-composition uses Escape to drop the composition.
          if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
          event.preventDefault(); event.stopPropagation(); onClose()
        }}
      >
        <header className="z8-sheet__head"><h2 id={heading}>{title}</h2><IconButton label="Close" onClick={onClose}><CloseGlyph /></IconButton></header>
        <div className="z8-sheet__body">{children}</div>
        {actions !== undefined && <footer className="z8-sheet__acts">{actions}</footer>}
      </div>
    </>
  )
}

export interface BroughtCardProps {
  /** Who brought it. */
  agent: Pick<AgentShapeProps, 'id' | 'name' | 'look'>
  /** What it is: the task's name, or the question itself. */
  title: string
  /** It has a question, not a piece of work. */
  asks?: boolean
  /** Why it is yours, in the agent's recorded words. Absent when it gave none. */
  why?: ReactNode
  /** The answers: one main Button, then soft ones. */
  children: ReactNode
}
/** What an agent has brought you. The one card that asks for an answer. */
export function BroughtCard({ agent, title, asks = false, why, children }: BroughtCardProps): JSX.Element {
  const heading = useId()
  return (
    <article className="z8-brought" aria-labelledby={heading}>
      <AgentShape {...agent} mark="need" size={46} />
      <div>
        <h3 id={heading}><span className="z8-brought__who">{agent.name} {asks ? 'asks' : 'brought you'}</span>{title}</h3>
        {why !== undefined && <p>{why}</p>}
        <div className="z8-brought__acts">{children}</div>
      </div>
    </article>
  )
}

/** The one large line at the top of the floor. `lit` is the part that is about you. */
export function Headline({ children, lit, sub }: { children: ReactNode; lit?: ReactNode; sub?: ReactNode }): JSX.Element {
  return (
    <div className="z8-headline">
      <h1>{children}{lit !== undefined && <> <span>{lit}</span></>}</h1>
      {sub !== undefined && <p>{sub}</p>}
    </div>
  )
}

/** One line from the lead above the prompt bar: what it just did, and a way to take it back. */
export function LeadLine({ children, onUndo }: { children: ReactNode; onUndo?: () => void }): JSX.Element {
  return (
    <div className="z8-line" role="status">
      {/* Keyed by its words, so a new line arrives instead of changing under the eye. */}
      <span key={typeof children === 'string' ? children : undefined}>{children}</span>
      {onUndo !== undefined && <Button look="quiet" onClick={onUndo}>Undo</Button>}
    </div>
  )
}
