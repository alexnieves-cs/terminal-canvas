import { isStill } from '@renderer/eight'

/**
 * M1220. HOW A CARD MOVES FROM ONE FORM TO ANOTHER, apart from React.
 *
 * Two forms lie on top of each other while it moves. `t` runs from one to the
 * other: the card's height goes with it, and the line that was under the
 * pointer is drawn where the pointer is, in both of them, on every frame. What
 * would push it away is taken back from the list the card is in.
 */
export interface Pair { a: HTMLElement; b: HTMLElement }
/** The same spot in both forms, from the card's top. */
export interface Spot { a: number; b: number }

const between = (a: number, b: number, t: number): number => a + (b - a) * t
const clamp = (x: number): number => Math.max(0, Math.min(1, x))
/** Each half there in the middle: a finger may rest there, and the line it holds, which is in both, must not fade. */
const goes = (t: number): number => 1 - clamp((t - 0.3) / 0.5)
const comes = (t: number): number => clamp((t - 0.2) / 0.5)

/** The nearest thing round it that scrolls up and down, inside its level. */
export function scrollerOf(el: Element): HTMLElement | null {
  for (let at = el.parentElement; at !== null; at = at.parentElement) {
    if (at.classList.contains('one-layer')) return null
    const flow = getComputedStyle(at).overflowY
    if (flow === 'auto' || flow === 'scroll') return at
  }
  return null
}

/** The part of a form at a height on the screen: the one there, or the nearest. */
export function partAt(form: Element, y: number): { key: string; into: number } | null {
  let best: { key: string; into: number } | null = null, far = Infinity
  for (const el of form.querySelectorAll<HTMLElement>('[data-at]')) {
    const r = el.getBoundingClientRect()
    if (r.height === 0) continue
    const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0
    // Of two that hold it, the inner one, which comes later in the page.
    if (d <= far) { far = d; best = { key: el.dataset.at ?? '', into: Math.max(0, Math.min(1, (y - r.top) / r.height)) } }
  }
  return best
}

export function paint(card: HTMLElement, stage: HTMLElement, forms: Pair, spot: Spot, y: number, t: number, list: HTMLElement | null): void {
  const at = between(spot.a, spot.b, t)
  stage.style.height = `${between(forms.a.offsetHeight, forms.b.offsetHeight, t)}px`
  forms.a.style.opacity = String(goes(t))
  forms.b.style.opacity = String(comes(t))
  forms.a.style.transform = `translateY(${at - spot.a}px)`
  forms.b.style.transform = `translateY(${at - spot.b}px)`
  if (list !== null) keepAt(list, card, y - at)
}

/**
 * The browser's own way of holding a list still would pull against this one. Counted: two cards of one list can move
 * at the same time, and the second gave back the `none` it had found, for good.
 */
const holds = new Map<HTMLElement, { n: number; was: string }>()
export function hold(list: HTMLElement | null): () => void {
  if (list === null) return () => {}
  const h = holds.get(list) ?? { n: 0, was: list.style.overflowAnchor }
  h.n += 1
  holds.set(list, h)
  list.style.overflowAnchor = 'none'
  let held = true
  return () => {
    if (!held) return
    held = false
    h.n -= 1
    if (h.n === 0) { holds.delete(list); list.style.overflowAnchor = h.was }
  }
}

/** Scrolls the list until the card's top is at that height, or as near as there is room for. */
export function keepAt(list: HTMLElement, card: Element, top: number): void {
  const off = card.getBoundingClientRect().top - top
  if (Math.abs(off) >= 0.5) list.scrollTop += off
  // A list that follows its newest line reads where it stands when it scrolls. A card that grew under a list that
  // did not move left it believing it was still at the end, and the next line took the card off the screen.
  list.dispatchEvent(new Event('scroll'))
}

const MS = 260
const ease = (x: number): number => 1 - (1 - x) ** 3
/** From one number to another. Answers how to stop it. With Reduce Motion it is there at once. */
export function run(from: number, to: number, each: (v: number) => void, done: () => void): () => void {
  if (isStill() || from === to) { each(to); done(); return () => {} }
  let frame = 0
  // From the first frame's own clock: the one that starts it may be long, and would be skipped.
  let began: number | null = null
  const ms = MS * Math.min(1, 0.45 + 0.55 * Math.abs(to - from))
  const step = (now: number): void => {
    began ??= now
    const x = Math.min(1, (now - began) / ms)
    each(between(from, to, ease(x)))
    if (x < 1) frame = requestAnimationFrame(step)
    else done()
  }
  frame = requestAnimationFrame(step)
  return () => cancelAnimationFrame(frame)
}
