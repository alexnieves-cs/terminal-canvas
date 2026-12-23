import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import { isStill } from '@renderer/eight'

/**
 * M1141. THE RECEIPT UNFOLDS FROM WHAT WAS PRESSED, and folds back into it.
 * What was pressed is remembered here rather than handed over, so a card in the
 * room, a line in the lead's plan and a row on the floor all work, and none of
 * them has to know about this.
 */
const PRESS_GOOD_FOR_MS = 1500
const OUT = 'cubic-bezier(0.2, 0.85, 0.2, 1)'
const BACK = 'cubic-bezier(0.4, 0, 0.6, 1)'

let pressed: { el: Element; box: DOMRect; at: number } | null = null
if (typeof window !== 'undefined') {
  // Click, not pointerdown: Enter on a button is a click too.
  window.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target.closest('.z8-brought, .z8-card, article, li, button') : null
    // Measured now: the card is gone with its level by the time the receipt is drawn.
    pressed = el === null ? null : { el, box: el.getBoundingClientRect(), at: performance.now() }
  }, true)
}

const from = (to: DOMRect, card: DOMRect): string => `translate(${card.left - to.left}px, ${card.top - to.top}px) scale(${Math.max(0.02, card.width / to.width)}, ${Math.max(0.02, card.height / to.height)})`

/** `leave` folds it away and then calls back. At once when nothing was pressed, with Reduce Motion, or when something else moves it: `still`, as it was first drawn. */
export function useUnfold(sheet: RefObject<HTMLElement | null>, still: boolean): (then: () => void) => void {
  const card = useRef<{ el: Element; box: DOMRect } | null>(null)
  useLayoutEffect(() => {
    const el = sheet.current, press = pressed
    if (still || el === null || press === null || performance.now() - press.at > PRESS_GOOD_FOR_MS || el.contains(press.el) || press.box.width === 0) return
    const { box } = press
    card.current = { el: press.el, box }
    if (isStill()) return
    el.animate([{ transform: from(el.getBoundingClientRect(), box), transformOrigin: '0 0', opacity: 0.3 }, { transform: 'none', transformOrigin: '0 0', opacity: 1 }], { duration: 440, easing: OUT })
  }, [sheet]) // eslint-disable-line react-hooks/exhaustive-deps
  const leaving = useRef(false)
  return useCallback((then) => {
    const el = sheet.current, to = card.current
    if (el === null || to === null || isStill() || leaving.current) { then(); return }
    leaving.current = true
    const live = to.el.isConnected ? to.el.getBoundingClientRect() : to.box
    const fold = el.animate([{ transform: 'none', transformOrigin: '0 0', opacity: 1 }, { transform: from(el.getBoundingClientRect(), live.width > 0 ? live : to.box), transformOrigin: '0 0', opacity: 0 }], { duration: 240, easing: BACK, fill: 'forwards' })
    // `finished` rejects when it is cut short; either way the person asked to leave.
    void fold.finished.catch(() => undefined).then(then)
  }, [sheet])
}
