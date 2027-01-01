import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type JSX, type KeyboardEvent, type MouseEvent, type ReactNode, type Ref } from 'react'
import { flushSync } from 'react-dom'
import { Button, isStill } from '@renderer/eight'
import { DEPTH_WORDS, DEPTHS, setAllDepths, setDepth, stayIn, useDepthOf, useDepthRoom, type DepthName } from './store'
import { hold, keepAt, paint, partAt, run, scrollerOf, type Pair, type Spot } from './motion'
import { endPush, takesPinch, type Pinched } from './pinch'
import './depth.css'

/** Where the thing under the pointer should be in the form that is coming: its `data-at`, and how far down the form. A form that draws only what is in view scrolls itself there. */
export interface ComingAt { key: string; y: number }
export type Form = ReactNode | ((at: ComingAt | null) => ReactNode)

export interface DepthProps {
  /** The same for the same thing wherever it is drawn: how far it is open is remembered under it. */
  id: string
  /** What it is, for somebody who hears it: "src/login.ts", "What Ada said". */
  name: string
  /** What happened, in one line. Enough to decide whether to open it. */
  line: ReactNode
  /** Leave it out when there is nothing between one line and all of it. */
  short?: Form
  /** Leave it out when the short form is all there is. */
  full?: Form
  /** What the short form leaves out: "38 more lines". A press on it opens the rest. Required in spirit: what was cut must say so. */
  more?: string
  /** What it is at until somebody says otherwise. */
  start?: DepthName
  /** The line is a title that stays over the other forms. Not for words: their first sentence is in the other forms too. */
  title?: boolean
  className?: string
  /** For a check or a stylesheet: what became of it. */
  state?: string
  ref?: Ref<DepthHandle>
}
export interface DepthHandle { to: (depth: DepthName) => void }

/** How far a pinch goes for one form: about what makes a thing one and a half times as big. */
const ONE_FORM = 0.42
/** Let go this far on the way, it goes there; before that, back. */
const ENOUGH = 0.3
/** What is on the page now, by room. */
const mountedIn = new Map<string, Set<HTMLElement>>()
/** What stops each of them where it is. */
const halts = new Map<HTMLElement, () => void>()
const watching = new Set<() => void>()
export const onDepthsHere = (l: () => void): (() => void) => { watching.add(l); return () => { watching.delete(l) } }
export const depthsHere = (room: string): number => mountedIn.get(room)?.size ?? 0
const changed = (): void => { for (const l of [...watching]) l() }

/**
 * M1220. One thing at three depths: a line, a short form, all of it. Pinch over
 * it, press + or -, or use its three marks. Give parts that are in more than
 * one form the same `data-at`: that is how what is under the pointer stays there.
 */
export function Depth({ id, name, line, short, full, more, start = 'line', title = true, className, state, ref }: DepthProps): JSX.Element {
  const room = useDepthRoom()
  const wanted = useDepthOf(room, id, start)
  const has = DEPTHS.filter((d) => d === 'line' || (d === 'short' ? present(short) : present(full)))
  const nearest = (d: DepthName): number => { for (let i = DEPTHS.indexOf(d); i >= 0; i -= 1) { const n = has.indexOf(DEPTHS[i] as DepthName); if (n >= 0) return n } return 0 }
  const level = nearest(wanted)
  /** The two it is between, while it moves. */
  const [pair, setPair] = useState<{ low: number; at: ComingAt | null; from: number } | null>(null)
  /** Kept from the last time it moved, so that the form it stopped at does not start again. */
  const [came, setCame] = useState<ComingAt | null>(null)

  const card = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const slider = useRef<HTMLDivElement>(null)
  const forms = useRef<(HTMLDivElement | null)[]>([])
  const now = useRef({ has, level, room, id, pair })
  now.current = { has, level, room, id, pair }
  /** One movement, from the first touch until it is at rest in a form. */
  const go = useRef<{ p: number; from: number; low: number; spot: Spot; y: number; list: HTMLElement | null; letGo: () => void; lean: number; /** No hand is on it: it is on its way to this form. */ aim: DepthName | null; /** Where a hand caught it on its way. */ caught: number | null; /** The keyboard was in it. A form that goes lets go of it long before the end. */ keys: boolean; stop: () => void } | null>(null)

  const lay = (): void => {
    const g = go.current, a = g === null ? null : forms.current[g.low] ?? null, b = g === null ? null : forms.current[g.low + 1] ?? null
    if (g === null || card.current === null || stage.current === null || a === null || b === null) return
    paint(card.current, stage.current, { a, b } satisfies Pair, g.spot, g.y, g.p - g.low, g.list)
  }

  /** Both forms are put on the page, and the spot under `y` is found in each. */
  const between = (low: number, from: number, y: number, held: boolean): void => {
    const g = go.current, box = card.current
    if (g === null || box === null) return
    const top = box.getBoundingClientRect().top, was = forms.current[from] ?? null
    const body = stage.current?.getBoundingClientRect().top ?? top
    // Over its line, or moved by a key: its top stays. Over the body: what is there does.
    const inBody = held && (!title || y > body) && was !== null
    const part = inBody ? partAt(was, y) : null
    const y0 = y - body
    flushSync(() => setPair({ low, from, at: part === null ? null : { key: part.key, y: y0 } }))
    g.low = low
    const other = forms.current[from === low ? low + 1 : low] ?? null
    let there = inBody ? Math.min(y0, other?.offsetHeight ?? 0) : y0
    if (part !== null && other !== null) {
      const twin = other.querySelector(`[data-at="${CSS.escape(part.key)}"]`)
      if (twin !== null) { const r = twin.getBoundingClientRect(); there = r.top - other.getBoundingClientRect().top + r.height * part.into }
    }
    const here = inBody ? y0 : there
    g.spot = from === low ? { a: here, b: there } : { a: there, b: here }
    // `paint` is told where the stage's top belongs, and moves the card: the two differ by the title.
    g.y = y - (body - top)
  }

  const begin = (y: number, held: boolean): void => {
    const box = card.current
    if (box === null) return
    if (go.current !== null) { go.current.stop(); return }
    const list = scrollerOf(box)
    const p = now.current.level
    go.current = { p, from: p, low: -1, spot: { a: 0, b: 0 }, y, list, letGo: hold(list), lean: 0, aim: null, caught: null, keys: box.contains(document.activeElement), stop: () => {} }
    pointer.current = held ? y : box.getBoundingClientRect().top
  }
  const pointer = useRef(0)

  /** To a place between forms. Crossing one, the next pair is laid out. */
  const move = (p: number, held: boolean): void => {
    const g = go.current, last = now.current.has.length - 1
    if (g === null || last < 1) return
    const to = Math.max(0, Math.min(last, p))
    const low = Math.min(last - 1, Math.max(0, to >= g.p ? Math.ceil(to) - 1 : Math.floor(to)))
    if (g.low === -1) between(low, g.p <= low ? low : low + 1, pointer.current, held)
    while (g.low !== low) {
      const up = low > g.low, over = up ? g.low + 1 : g.low
      g.p = over
      lay()
      between(up ? g.low + 1 : g.low - 1, over, pointer.current, held)
    }
    g.p = to
    lay()
  }

  /** At rest a card has no height, shade or shift of its own. */
  const clear = (): void => {
    stage.current?.style.removeProperty('height')
    for (const f of forms.current) { f?.style.removeProperty('opacity'); f?.style.removeProperty('transform') }
    const box = card.current
    if (box !== null) { box.style.removeProperty('--z-lean'); delete box.dataset.leaning }
  }
  const rest = (): void => {
    const g = go.current
    if (g === null) return
    const at = Math.round(g.p), top = g.list === null ? 0 : card.current?.getBoundingClientRect().top ?? 0
    go.current = null
    const { has: all, room: r, id: i, level: was, pair: q } = now.current
    // Sprung back, it is where it was, and nobody chose anything.
    flushSync(() => { if (q !== null && at !== q.from) setCame(q.at); setPair(null); if (at !== was) setDepth(r, i, all[at] ?? 'line') })
    clear()
    const box = card.current
    if (g.list !== null) { if (box !== null) keepAt(g.list, box, top) }
    g.letGo()
    // What had the keyboard went with its form: it goes to the marks, not to nowhere, where Escape is not heard.
    if (g.keys && box !== null && (document.activeElement === null || document.activeElement === document.body)) slider.current?.focus({ preventScroll: true })
  }
  /** On to a whole form, and stop there. */
  const settle = (to: number, held = false): void => {
    const g = go.current
    if (g === null) return
    g.stop()
    g.lean = 0
    g.aim = now.current.has[to] ?? null
    delete card.current?.dataset.leaning
    g.stop = run(g.p, to, (p) => move(p, held), rest)
  }
  const heading = useRef<number | null>(null)
  const step = (to: number, y = 0, held = false): void => {
    if (to === level && go.current === null) return
    begin(y, held)
    heading.current = to
    settle(to, held)
  }

  // Made once: what it reads is always this render's.
  const acts = useRef({ step, move, settle, begin })
  acts.current = { step, move, settle, begin }
  /** Of a pinch with Reduce Motion, which goes from form to form and shows nothing between them. */
  const still = useRef(0), stepped = useRef(false)
  const count = has.length
  useEffect(() => {
    const el = card.current
    if (el === null || count < 2) return undefined
    const held: Pinched = {
      can: (inward) => { const at = go.current === null ? now.current.level : Math.round(go.current.p); return inward ? at < now.current.has.length - 1 : at > 0 },
      push: (by, y) => {
        if (isStill()) {
          still.current += by / ONE_FORM
          if (Math.abs(still.current) >= (stepped.current ? 1 : ENOUGH)) { held.notch(still.current > 0, y); still.current = 0; stepped.current = true }
          return
        }
        acts.current.begin(y, true)
        const g = go.current
        if (g === null) return
        if (g.aim !== null) { g.aim = null; g.caught = g.p; heading.current = null }
        const want = g.p + g.lean + by / ONE_FORM, last = now.current.has.length - 1
        const at = Math.max(0, Math.min(last, want))
        acts.current.move(at, true)
        // Past its end it gives a little and holds: this push has done all it can.
        g.lean = Math.max(-1, Math.min(1, want - at))
        el.style.setProperty('--z-lean', g.lean.toFixed(3))
        if (g.lean !== 0) el.dataset.leaning = ''
        else delete el.dataset.leaning
      },
      notch: (inward, y) => {
        const at = heading.current ?? (go.current === null ? now.current.level : Math.round(go.current.p))
        const to = Math.max(0, Math.min(now.current.has.length - 1, at + (inward ? 1 : -1)))
        acts.current.step(to, y, true)
      },
      release: () => {
        const g = go.current
        still.current = 0; stepped.current = false
        if (g === null || g.aim !== null) return
        // Caught on its way, it goes on the way it was pushed last. A further form asks for as much as always.
        if (g.caught !== null && Math.floor(g.p) === Math.floor(g.caught)) { acts.current.settle(g.p < g.caught ? Math.floor(g.p) : Math.ceil(g.p), true); return }
        if (g.caught !== null) g.from = g.p > g.caught ? Math.ceil(g.caught) : Math.floor(g.caught)
        const whole = Math.trunc(g.p - g.from), over = g.p - g.from - whole
        acts.current.settle(g.from + whole + (over > ENOUGH ? 1 : over < -ENOUGH ? -1 : 0), true)
      }
    }
    const leave = takesPinch(el, held), out = stayIn(room)
    halts.set(el, () => halt.current())
    const mates = mountedIn.get(room) ?? new Set()
    mountedIn.set(room, mates.add(el))
    changed()
    return () => { halt.current(); leave(); out(); halts.delete(el); mates.delete(el); if (mates.size === 0 && mountedIn.get(room) === mates) mountedIn.delete(room); changed() }
  }, [count >= 2, room])
  // Gone in the middle of a movement: the list is given back as it was.
  useEffect(() => () => { const g = go.current; go.current = null; if (g !== null) { g.stop(); g.letGo() } }, [])
  // Said from outside, with everything in the room: it is simply there.
  const halt = useRef(() => {}), kept = useRef(false)
  halt.current = () => {
    const g = go.current
    if (g === null) return
    if (card.current !== null) endPush(card.current)
    g.stop(); go.current = null; heading.current = null
    clear()
    g.letGo()
    kept.current = g.keys
    setPair(null)
  }
  // Another thing in its place is not what was moving. More of the same thing, with another form: it stops, but at what was asked for.
  const drew = useRef({ id, has: has.join() })
  useLayoutEffect(() => {
    const was = drew.current, aim = was.id === id && was.has !== has.join() ? go.current?.aim ?? null : null
    drew.current = { id, has: has.join() }
    halt.current()
    if (aim !== null) setDepth(room, id, aim)
  }, [level, id, has.join()])
  useLayoutEffect(() => {
    if (pair !== null) return
    heading.current = null
    // Stopped on its way, what had the keyboard may have gone with its form, as at the end of one.
    if (kept.current && (document.activeElement === null || document.activeElement === document.body)) slider.current?.focus({ preventScroll: true })
    kept.current = false
  }, [pair])
  useImperativeHandle(ref, () => ({ to: (d) => acts.current.step(nearest(d)) }))

  const onKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || count < 2) return
    const by = e.key === '+' || e.key === '=' ? 1 : e.key === '-' || e.key === '_' ? -1 : 0
    if (by === 0 || (e.target as Element).closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]') !== null) return
    const at = heading.current ?? level, to = at + by
    if (to >= 0 && to < count) { e.preventDefault(); step(to) }
    // Held down, it stops at the last form, as a pinch does. Pressed again, it is the camera's.
    else if (e.repeat) e.preventDefault()
  }
  const onLine = (e: MouseEvent): void => {
    if (count < 2 || (e.target as Element).closest('button, a, input, textarea, select, summary, [role="slider"]') !== null) return
    if ((window.getSelection()?.toString() ?? '') !== '') return
    step(level === 0 ? 1 : 0)
  }

  const shown = pair === null ? [level] : [pair.low, pair.low + 1]
  const draw = (i: number): ReactNode => {
    const d = has[i]
    if (d === 'line') return title ? null : <div className="zd__words" onClick={onLine}>{line}</div>
    const form = d === 'short' ? short : full
    const body = typeof form === 'function' ? form(pair !== null ? (i === pair.from ? came : pair.at) : came) : form
    return <>{body}{d === 'short' && more !== undefined && more !== '' && (has.includes('full') ? <Button look="quiet" className="zd__more" aria-label={`${more}: ${name}`} onClick={() => step(has.length - 1)}>{more}</Button> : <p className="zd__more">{more}</p>)}</>
  }
  const marks = count > 1 && <Marks ref={slider} name={name} has={has} at={pair === null ? level : Math.min(count - 1, heading.current ?? pair.from)} onTo={(i) => step(i)} />
  return (
    <section ref={card} className={`zd${className === undefined ? '' : ` ${className}`}`} data-depth={has[level]} data-depth-of={id} data-title={title || undefined} data-moving={pair !== null || undefined} data-state={state} role="group" aria-label={name} onKeyDown={onKey}>
      {title ? <header className="zd__line" data-opens={count > 1 || undefined} onClick={onLine}><div>{line}</div>{marks}</header> : marks}
      <div ref={stage} className="zd__stage">
        {shown.map((i) => <div key={has[i]} ref={(el) => { forms.current[i] = el }} className="zd__form" data-form={has[i]} inert={pair !== null && i !== pair.from}>{draw(i)}</div>)}
      </div>
    </section>
  )
}
const present = (f: Form | undefined): boolean => f !== undefined && f !== null && f !== false

/** Three marks of growing length, the lit one is where it is. One Tab stop: the arrows move it, Enter goes one further and round. */
function Marks({ name, has, at, onTo, ref }: { name: string; has: readonly DepthName[]; at: number; onTo: (i: number) => void; ref: Ref<HTMLDivElement> }): JSX.Element {
  const last = has.length - 1
  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    const to = { ArrowRight: at + 1, ArrowUp: at + 1, ArrowLeft: at - 1, ArrowDown: at - 1, Home: 0, End: last, Enter: at === last ? 0 : at + 1, ' ': at === last ? 0 : at + 1 }[e.key]
    if (to === undefined) return
    e.preventDefault(); e.stopPropagation()
    if (to >= 0 && to <= last && !(e.repeat && (e.key === 'Enter' || e.key === ' '))) onTo(to)
  }
  return (
    <div ref={ref} className="zd__marks" role="slider" tabIndex={0} aria-label={`How much of ${name}`} aria-valuemin={0} aria-valuemax={last} aria-valuenow={at} aria-valuetext={DEPTH_WORDS[has[at] as DepthName]} onKeyDown={onKey}>
      {has.map((d, i) => <i key={d} data-mark={d} data-on={i === at || undefined} title={DEPTH_WORDS[d]} onClick={(e) => { e.stopPropagation(); onTo(i) }} />)}
    </div>
  )
}

/** Everything in a room at once. In each list, the first thing you can see stays where it is. */
export function setEverything(room: string, depth: DepthName): void {
  const held = new Map<HTMLElement, { card: HTMLElement; top: number }>()
  flushSync(() => { for (const card of mountedIn.get(room) ?? []) halts.get(card)?.() })
  for (const card of mountedIn.get(room) ?? []) {
    const list = scrollerOf(card)
    if (list === null) continue
    const box = list.getBoundingClientRect(), r = card.getBoundingClientRect(), best = held.get(list)
    if (r.bottom <= box.top + 1 || r.top >= box.bottom || (best !== undefined && best.top <= r.top)) continue
    held.set(list, { card, top: r.top })
  }
  const letGo = [...held.keys()].map(hold)
  flushSync(() => setAllDepths(room, depth))
  for (const [list, h] of held) {
    // One that began above the edge would leave you in the middle of something new: its top is brought down to it.
    keepAt(list, h.card, Math.max(h.top, list.getBoundingClientRect().top))
  }
  for (const l of letGo) l()
}
