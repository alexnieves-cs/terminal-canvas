/**
 * M1100. WHO HEARS THE KEYBOARD WHILE THE ONE ZOOM WINDOW COVERS THE CANVAS.
 *
 * The 7.x app keeps running under the new window, and forty-odd of its
 * listeners sit on `window`. `inert` stops focus, not those: with the new
 * window open, Delete removed a panel nobody could see.
 *
 * So the page's `window` has ONE gate. A key listener put on `window` is not
 * called while the canvas is covered, wherever it was added and whenever, so a
 * new shortcut in the current app is covered without being remembered.
 * Listeners on an element are untouched: that is where React, xterm and the new
 * window's own keys are. The new window therefore listens on its own root,
 * never on `window`.
 *
 * `document` has the gate too, for what was put there BEFORE the cover. Radix
 * hears Escape there, both windows use Radix, and two menus of the current app
 * stay mounted while they are closed: they took every Escape, so nobody could
 * leave a room by the keyboard. What is FIRST added while covered is taken for
 * the new window's own and is heard, so a Radix layer the current app mounts for
 * the first time while covered still gets through.
 *
 * keyup goes through: a key held as the window opened (Space, to pan) must
 * still be let go. Two of ours do more on keyup, an open canvas context menu
 * and the workspace grid held open with ⌘G, and only when the switch is flipped
 * with one of them open.
 *
 * A `once` key listener that fires while covered is used up. We have none.
 */
const GATED = new Set(['keydown', 'keypress'])

let covers = 0

export function isCovered(): boolean { return covers > 0 }

/** The canvas is covered until the returned function is called. Calling it twice is once. */
export function cover(): () => void {
  let done = false
  covers += 1
  return () => {
    if (done) return
    done = true
    covers -= 1
  }
}

const forBoth = new WeakSet<EventListenerOrEventListenerObject>()

/**
 * A listener that is the PAGE's and not the canvas's, so it hears keys whichever window is open. The hosted
 * tab's stand-in for the Mac menu is one (host-web/host-chrome.ts): gated, its ⌘C would copy nothing.
 */
export function heardByBoth<E extends Event>(listener: (event: E) => void): EventListener {
  forBoth.add(listener as EventListener)
  return listener as EventListener
}

type Target = Pick<Window, 'addEventListener' | 'removeEventListener'>

/**
 * Called once for each target, before React and before any other listener is added, and after
 * `installLinuxKeys`, which only translates a key and must do it for both windows.
 */
export function installCoverGate(target: Target = window, covered: 'all' | 'earlier' = 'all'): void {
  const add = target.addEventListener.bind(target)
  const remove = target.removeEventListener.bind(target)
  // One wrapper per listener, or removing it (and adding it twice) would stop matching.
  const wrapped = new WeakMap<EventListenerOrEventListenerObject, EventListener>()
  /** First added while the canvas was covered, so taken for the new window's. */
  const later = new WeakSet<EventListenerOrEventListenerObject>()
  const gated = (listener: EventListenerOrEventListenerObject): EventListener => {
    let w = wrapped.get(listener)
    if (w === undefined) {
      w = function (this: unknown, event: Event): void {
        if (isCovered() && !forBoth.has(listener) && !(covered === 'earlier' && later.has(listener))) return
        if (typeof listener === 'function') listener.call(this as EventTarget, event)
        else listener.handleEvent(event)
      }
      wrapped.set(listener, w)
    }
    return w
  }
  target.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void => {
    if (listener !== null && GATED.has(type)) {
      if (!isCovered()) later.delete(listener)
      // One seen before keeps its side: Radix takes a closed menu's listener off while another is open, and puts it back.
      else if (!wrapped.has(listener)) later.add(listener)
    }
    add(type, listener !== null && GATED.has(type) ? gated(listener) : listener as EventListener, options)
  }) as Window['addEventListener']
  target.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void => {
    remove(type, listener !== null && GATED.has(type) ? gated(listener) : listener as EventListener, options)
  }) as Window['removeEventListener']
}
