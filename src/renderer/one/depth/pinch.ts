/**
 * M1220. WHO A PINCH BELONGS TO: the card under it, or the camera.
 *
 * Agreed with the camera's lane. This listens on the window in the capture
 * phase, so it hears a wheel before ZoomStage does, and takes one only when a
 * card has another form that way. All else goes on to the camera as it came.
 *
 * THE HAND OVER. A push belongs to whoever took its start, to its end. A card
 * that runs out of forms keeps the rest of the push and leans against its end;
 * the NEXT push is the camera's. Passed on in the middle, a person who opened a
 * diff with one good pinch was thrown out of the room they were reading in.
 *
 * It reads no sizes: it runs on every wheel event there is.
 */
export interface Pinched {
  /** Is there another form that way? */
  can: (inward: boolean) => boolean
  /** `by`: natural log of the zoom. `y`: where the pointer is. */
  push: (by: number, y: number) => void
  /** One whole form, for a wheel with notches. */
  notch: (inward: boolean, y: number) => void
  release: () => void
}

export const REST_MS = 170
/** As the camera reads a pinch and a ⌘ scroll (gestures.ts), so that the two feel like one thing. */
const PINCH = 0.012
const WHEEL = 0.0032
/** A finger's first pixel is often the wrong way. Until this much is meant, it moves nothing, not even the camera. */
const MEANT_PX = 2
/** A mouse wheel turns in clicks this big; a pinch comes in small parts. */
const NOTCH_PX = 50

const GONE: Pinched = { can: () => false, push: () => {}, notch: () => {}, release: () => {} }
const cards = new Map<Element, Pinched>()
let push: { card: Pinched | null; /** It began as the camera's, and is to its end. */ camera?: true; /** Of a push nobody has yet. */ sum: number; timer: ReturnType<typeof setTimeout> } | null = null

function over(): void {
  const was = push
  push = null
  was?.card?.release()
  if (cards.size === 0) window.removeEventListener('wheel', onWheel, { capture: true })
}
const again = (): ReturnType<typeof setTimeout> => { if (push !== null) clearTimeout(push.timer); return setTimeout(over, REST_MS) }

function onWheel(e: WheelEvent): void {
  if (!e.ctrlKey && !e.metaKey) return
  const target = e.target instanceof Element ? e.target : null
  const mine = (): void => { e.preventDefault(); e.stopPropagation() }
  const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 320 : 1)
  const send = (card: Pinched): void => {
    if (e.ctrlKey && Math.abs(dy) >= NOTCH_PX) card.notch(dy < 0, e.clientY)
    else card.push(-Math.max(-120, Math.min(120, dy)) * (e.ctrlKey ? PINCH : WHEEL), e.clientY)
  }
  if (push?.card != null) { mine(); push.timer = again(); send(push.card); return }
  // Remembered, or a slow pinch would be weighed again at each event, and the camera would get every second one.
  const camera = (): void => { const timer = again(); push = { card: null, camera: true, sum: 0, timer } }
  if (push?.camera === true) { push.timer = again(); return }
  let at = target?.closest('[data-depth]') ?? null
  // Over the ground, or the camera has a hand on it, or is on its way somewhere: it goes on.
  if (at === null || at.closest('.one-stage[data-moving]') !== null) { camera(); return }
  const sum = (push?.sum ?? 0) + dy
  if (Math.abs(sum) < MEANT_PX) { mine(); const timer = again(); push = { card: null, sum, timer }; return }
  // The innermost that has more that way, then what it is in, then the camera.
  for (; at !== null; at = at.parentElement?.closest('[data-depth]') ?? null) {
    const card = cards.get(at)
    if (card?.can(sum < 0) === true) { mine(); const timer = again(); push = { card, sum: 0, timer }; send(card); return }
  }
  camera()
}

/** What it was moving is not there any more, or was put somewhere else: the rest of this push is nobody's. */
export function endPush(el: Element): void { if (push?.card != null && push.card === cards.get(el)) push.card = GONE }

export function takesPinch(el: Element, card: Pinched): () => void {
  // Added twice it is there once.
  if (cards.size === 0) window.addEventListener('wheel', onWheel, { capture: true, passive: false })
  cards.set(el, card)
  return () => {
    cards.delete(el)
    // It went away under the fingers. The rest of this push is nobody's: the camera would leave the room with it.
    if (push?.card === card) push.card = GONE
    if (cards.size === 0 && push === null) window.removeEventListener('wheel', onWheel, { capture: true })
  }
}
