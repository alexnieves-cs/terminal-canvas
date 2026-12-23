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
 * Listeners on an element or on `document` are untouched: that is where React,
 * Radix, xterm and the new window's own keys are. The new window
 * therefore listens on its own root, never on `window`.
 *
 * keyup goes through. Every one of ours lets go of something a keydown took
 * hold of, so with the keydown stopped there is nothing for it to do, and one
 * held as the window opened must still be let go.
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

type Target = Pick<Window, 'addEventListener' | 'removeEventListener'>

/**
 * Called once, before React and before any other listener is added, and after
 * `installLinuxKeys`, which only translates a key and must do it for both windows.
 */
export function installCoverGate(target: Target = window): void {
  const add = target.addEventListener.bind(target)
  const remove = target.removeEventListener.bind(target)
  // One wrapper per listener, or removing it (and adding it twice) would stop matching.
  const wrapped = new WeakMap<EventListenerOrEventListenerObject, EventListener>()
  const gated = (listener: EventListenerOrEventListenerObject): EventListener => {
    let w = wrapped.get(listener)
    if (w === undefined) {
      w = function (this: unknown, event: Event): void {
        if (isCovered()) return
        if (typeof listener === 'function') listener.call(this as EventTarget, event)
        else listener.handleEvent(event)
      }
      wrapped.set(listener, w)
    }
    return w
  }
  target.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void => {
    add(type, listener !== null && GATED.has(type) ? gated(listener) : listener as EventListener, options)
  }) as Window['addEventListener']
  target.removeEventListener = ((type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void => {
    remove(type, listener !== null && GATED.has(type) ? gated(listener) : listener as EventListener, options)
  }) as Window['removeEventListener']
}
