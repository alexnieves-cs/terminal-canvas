
/**
 * M1102. WHAT A HAND MEANS on the One zoom window, apart from the page so it can be checked.
 *
 * A pinch (a wheel event with ctrlKey) always zooms. A plain wheel zooms too,
 * unless what it is over scrolls: a conversation, a receipt, a terminal. Then
 * it scrolls, to its end and no further, because a scroll that turned into a
 * zoom at the last line would throw the person out of what they were reading.
 */
const LINE_PX = 16
const PINCH = 0.012
const WHEEL = 0.0032

export interface Wheel { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; metaKey: boolean }

export type WheelMeans = { do: 'zoom'; factor: number } | { do: 'pan'; dx: number; dy: number } | { do: 'leave' }

/** `scrolls`: something under the pointer scrolls by itself. `tall`: the floor is longer than the window. */
export function wheelMeans(e: Wheel, over: { scrolls: boolean; tall: boolean }): WheelMeans {
  const px = e.deltaMode === 1 ? LINE_PX : e.deltaMode === 2 ? LINE_PX * 20 : 1
  const dx = e.deltaX * px, dy = e.deltaY * px
  if (e.ctrlKey || e.metaKey) return { do: 'zoom', factor: Math.exp(-Math.max(-120, Math.min(120, dy)) * (e.ctrlKey ? PINCH : WHEEL)) }
  if (over.scrolls) return { do: 'leave' }
  if (over.tall || Math.abs(dx) > Math.abs(dy) * 1.4) return { do: 'pan', dx: over.tall ? 0 : -dx, dy: over.tall ? -dy : 0 }
  return { do: 'zoom', factor: Math.exp(-Math.max(-120, Math.min(120, dy)) * WHEEL) }
}

/**
 * M1490. A scroll does not go on as a zoom in the place you went to meanwhile. A trackpad goes on sending for a second
 * after the fingers are gone, and by then a room may have been pressed: the rest of the floor's scroll reached the camera
 * in the flight into that room, and turned it round. So what began as a scroll in one place neither zooms nor slides in
 * another, until a pause as long as `gap`. In the place where it began nothing is held back: a swipe straight after a
 * scroll is meant. Says whether this event is to be dropped.
 */
export function wheelRun(gap: number): (at: number, scrolls: boolean, place: string) => boolean {
  let last = -Infinity, began = false, where = ''
  return (at, scrolls, place) => {
    if (at - last > gap || place === where) { began = scrolls; where = place }
    last = at
    return began && !scrolls
  }
}

/**
 * M1410. Fingers that scroll a list do not go straight down. One event of them that leaned sideways was taken for a slide
 * to the next room or for a zoom, either keeps the wheel once it has begun, and the rest of the scroll went out to the
 * floor. So in the middle of a scroll a slide is meant when three events in a row say so, and until then they belong to
 * the scroll; and a zoom is not meant at all while the pointer is still over the list. Answers null for an event that is
 * the scroll's, and else how far the events held back before it had slid, so that a swipe is as long as it was made.
 */
const MEANT = 3
export function wheelLeans(gap: number): (at: number, means: WheelMeans, onList: boolean) => number | null {
  let last = -Infinity, scrolling = false, leaning = 0, slid = 0
  return (at, means, onList) => {
    if (at - last > gap) scrolling = false
    last = at
    if (means.do === 'leave') { scrolling = true; leaning = 0; slid = 0; return 0 }
    if (!scrolling) return 0
    if (means.do === 'zoom') { if (onList) return null; scrolling = false; return 0 }
    leaning += 1
    if (leaning < MEANT) { slid += means.dx; return null }
    scrolling = false
    return slid
  }
}

/** A press that may become a drag of the ground: not on a control, on text to select, or in a terminal. */
const NOT_GROUND = 'button, a, input, textarea, select, summary, label, [contenteditable=""], [contenteditable="true"], [role="slider"], [role="separator"], .xterm, webview, p, li, h1, h2, h3, h4, pre, code, [data-no-pan]'

/** On the floor a card is something to take hold of as well as to press. */
export function maySlide(target: Element, onFloor: boolean): boolean {
  const hit = target.closest(onFloor ? 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [data-no-pan]' : NOT_GROUND)
  return hit === null
}

/** Does anything from here up to the layer scroll the way this wheel goes? At its end it still counts: see above. */
export function scrollsUnder(target: Element, layer: Element | null, vertical: boolean): boolean {
  if (target.closest('.xterm, webview') !== null) return true
  for (let el: Element | null = target; el !== null && el !== layer; el = el.parentElement) {
    const style = getComputedStyle(el)
    const flow = vertical ? style.overflowY : style.overflowX
    if ((flow === 'auto' || flow === 'scroll') && (vertical ? el.scrollHeight > el.clientHeight : el.scrollWidth > el.clientWidth)) return true
  }
  return false
}

/** A key that moves between levels, or null. One with a letter or a digit would fight the lead's bar, so there is none. */
export function keyMeans(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }, typing: boolean): 'in' | 'out' | 'floor' | null {
  if (e.altKey) return null
  const chord = e.metaKey || e.ctrlKey
  if (e.key === 'Escape') return chord ? null : 'out'
  // In a field + and - are text, and with ⌘ they are still the camera.
  if (typing && !chord) return null
  if (e.key === '+' || e.key === '=') return 'in'
  if (e.key === '-' || e.key === '_') return 'out'
  return chord && e.key === '0' ? 'floor' : null
}
