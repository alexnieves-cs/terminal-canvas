import {
  clampScale, clearFraming, fitTo, INITIAL_VIEWPORT, SCALE_LIMITS, type Point, type ScaleLimits, type ScreenRect, type Size, type Viewport, type WorldRect, zoomAt
} from './viewport'
import { easeInOut, flightDuration, interpolateViewport } from './flight'

/**
 * M1021. THE CAMERA, outside React.
 *
 * A pan used to be React state, so every wheel event rendered the canvas and
 * every panel kind that is not memoised. The camera is a plain object now: a
 * gesture writes it, one write per frame reaches the page (`camera-paint.ts`),
 * and React hears only the answers it asked for (`useCamera`).
 *
 * FOR WHOEVER BUILDS ON IT:
 *
 *   camera.view()                       where it is now, mid-flight included
 *   camera.flyToRect(rect, opts)        frame a world rectangle; the promise says
 *                                       whether it arrived (false: something else
 *                                       took the camera first)
 *   camera.flyTo(viewport, opts)        the same, to an exact viewport
 *   camera.framing(rect, opts)          the viewport flyToRect would fly to
 *   camera.interrupt()                  stop here. `move` and `place` do this by
 *                                       themselves; call it on a press, before
 *                                       anything has moved
 *   camera.subscribe(fn)                after each frame in which it moved
 *   camera.onFlight(fn)                 a flight began, or settled
 *
 * ONE CAMERA PER WORLD. `createCamera(start, { limits })` makes one, and nothing
 * here is shared between two. The 7.x canvas makes its own (useLateRefs.ts) and
 * hands it down as a prop; another world makes another. What a world gives its
 * camera: `attach({ size, still })` once it is mounted (until then the size is a
 * guess of 800 by 600), an element or two to write to (`paintCamera`, once they are mounted: it
 * writes when it is called and then only when the camera moves), and, if its
 * position should be kept, somewhere to save it (`keepCamera`). `TierScale` in
 * useCamera.ts is the one thing here that belongs to the 7.x canvas alone.
 *
 * READING IT IN A COMPONENT. `useCamera(camera, (v) => levelOf(v.scale))` renders
 * when the ANSWER changes. Two traps. A selector that returns the viewport
 * renders every frame of a pan: give that to a leaf that draws the camera (the
 * minimap), never to Canvas. And a bare threshold (`v.scale < 0.25`) flips on
 * every frame of a pinch that rests on it: let a level be left later than it was
 * entered, as `tierFor` does (zoom-tier.ts). `flying()` is not part of the view
 * and has no selector; keep it in state from `onFlight`.
 *
 * FLIGHTS. A flight across several levels passes through each of them; hold a
 * level's expensive drawing until the promise resolves. `onFlight` is not paired:
 * a flight that replaces another says `flying: true` again and only the last one
 * settles, and one that lands at once (Reduce Motion, or already there) only
 * settles. The promise always resolves, false for a flight that was replaced or
 * interrupted. (A reader that throws while a flight lands at once throws to
 * whoever asked for it.) A rectangle too large for the lowest zoom still resolves true,
 * framed as well as that zoom can.
 *
 * None of these leave an entry on the camera trail (⌘[ and ⌘]). On the 7.x canvas
 * a jump a person should be able to undo goes through `useViewport`'s
 * `goToViewport`, handed `framing`'s answer. That trail, those keys and that hook
 * belong to the 7.x canvas and move its camera: another world keeps its own list
 * of `view()`s and flies to `framing()`.
 *
 * THE WORLD ELEMENT needs `transform-origin: 0 0`. All the maths assumes it, and
 * the browser's default is the centre: a framing lands wrong with no error.
 *
 * `move` coalesces: a frame may bring several wheel events and paints once, so
 * `view()` can be a frame ahead of the page. `place` and a flight's own frame
 * reach the page at once. A flight and a framing stay within the camera's limits.
 * `move` and `place` take the viewport as given: hand `camera.limits` to `zoomAt`.
 *
 * `createCamera` is pure but for the clock it is handed, and `verify:camera` runs it in plain
 * node. `keepCamera` below uses timers.
 */
export interface CameraClock {
  request: (fn: (now: number) => void) => number
  cancel: (id: number) => void
  now: () => number
}

export interface FlightOptions {
  /** Default: by distance (`flightDuration`). 0 lands at once. */
  ms?: number
  ease?: (t: number) => number
  /** The screen point the flight turns about. Default: the canvas's centre. */
  about?: Point
}

export interface FlyToRectOptions extends FlightOptions {
  /** Screen boxes the rectangle must end up clear of. A world lists its own chrome: `chromeObstacles(host, { minimap })`
      finds the 7.x canvas's and no other's. There the minimap is
      reserved `'always'` unless everything will be in view (useViewport's `safely` has the rule). */
  clearOf?: readonly ScreenRect[]
  /** Never closer than this. It only lowers the fit: a rectangle is never zoomed past what fits. */
  maxScale?: number
}

export interface FlightEvent {
  flying: boolean
  /** Only when a flight settles: it reached its target, rather than being taken over by a gesture. */
  landed?: boolean
}

export interface CameraOptions {
  /** Default: the 7.x canvas's, 0.1 to 3. */
  limits?: ScaleLimits
  clock?: CameraClock
}

export interface CameraDeps {
  /** The canvas's size on screen, asked for only when a flight or a framing starts. */
  size: () => Size
  /** Reduce Motion: every flight lands at once. */
  still: () => boolean
}

export interface Camera {
  view: () => Viewport
  /** `view()` in the shape the canvas's hooks read a mirror through. Always the live camera. */
  ref: { readonly current: Viewport }
  flying: () => boolean
  /** How far out and in it may go. */
  limits: ScaleLimits
  /** A gesture's move: it takes the camera from any flight, and paints on the next frame. */
  move: (next: Viewport | ((from: Viewport) => Viewport)) => void
  /** Put it exactly here, now. */
  place: (next: Viewport) => void
  flyTo: (target: Viewport, opts?: FlightOptions) => Promise<boolean>
  flyToRect: (rect: WorldRect, opts?: FlyToRectOptions) => Promise<boolean>
  /** Where `flyToRect` would go, without going. */
  framing: (rect: WorldRect, opts?: FlyToRectOptions) => Viewport
  /** True when there was a flight to stop. */
  interrupt: () => boolean
  /** Runs after each painted move. Returns the unsubscribe. */
  subscribe: (fn: (view: Viewport) => void) => () => void
  /** camera-paint.ts's own door, before every subscriber. Anything else wants `subscribe`. */
  onPaint: (fn: (view: Viewport) => void) => () => void
  onFlight: (fn: (event: FlightEvent) => void) => () => void
  /** Hand it what only the mounted canvas knows. */
  attach: (deps: Partial<CameraDeps>) => void
}

/**
 * The next frame, or FRAME_LATE_MS from now if none comes. A covered or hidden
 * window is given few frames or none, and an agent moves the camera there too:
 * what it asks next is measured on the page, so the page may not wait to be seen.
 */
const FRAME_LATE_MS = 50
const pending = new Map<number, { frame: number; late: ReturnType<typeof setTimeout> }>()
let asked = 0
const browserClock: CameraClock = {
  request(fn) {
    const id = ++asked
    const run = (): void => { browserClock.cancel(id); fn(performance.now()) }
    pending.set(id, { frame: requestAnimationFrame(run), late: setTimeout(run, FRAME_LATE_MS) })
    return id
  },
  cancel(id) {
    const due = pending.get(id)
    if (due === undefined) return
    pending.delete(id)
    cancelAnimationFrame(due.frame)
    clearTimeout(due.late)
  },
  now: () => performance.now()
}

const same = (a: Viewport, b: Viewport): boolean => a.x === b.x && a.y === b.y && a.scale === b.scale

export function createCamera(initial: Viewport = INITIAL_VIEWPORT, options: CameraOptions = {}): Camera {
  const { limits = SCALE_LIMITS, clock = browserClock } = options
  let view = initial
  let painted = initial
  // Moved since the last publish, even back to where it was: React may have
  // rendered in between and read the place it has left.
  let moved = false
  let frame: number | null = null
  let flight: { id: number; done: (landed: boolean) => void } | null = null
  const deps: CameraDeps = { size: () => ({ width: 800, height: 600 }), still: () => false }
  const painters = new Set<(view: Viewport) => void>()
  const readers = new Set<(view: Viewport) => void>()
  const flights = new Set<(event: FlightEvent) => void>()

  const publish = (): void => {
    if (frame !== null) { clock.cancel(frame); frame = null }
    if (same(view, painted) && !moved) return
    painted = view
    moved = false
    for (const fn of [...painters]) fn(view)
    for (const fn of [...readers]) fn(view)
  }
  const say = (event: FlightEvent): void => { for (const fn of [...flights]) fn(event) }

  /** `superseded`: another flight takes over, so this one does not settle; the new one will. */
  const stop = (superseded: boolean): boolean => {
    if (flight === null) return false
    const ended = flight
    flight = null
    clock.cancel(ended.id)
    if (!superseded) say({ flying: false, landed: false })
    ended.done(false)
    return true
  }

  /** A flight's end. It settles even if a reader throws, or everything waiting on it (tiering, a caller) waits for good. */
  const land = (target: Viewport, done: () => void): void => {
    view = target
    try { publish() } finally {
      try { say({ flying: false, landed: true }) } finally { done() }
    }
  }

  const camera: Camera = {
    view: () => view,
    ref: { get current() { return view } },
    flying: () => flight !== null,
    limits,
    move(next) {
      stop(false)
      view = typeof next === 'function' ? next(view) : next
      if (!same(view, painted)) moved = true
      if (frame === null && moved) frame = clock.request(() => { frame = null; publish() })
    },
    place(next) {
      stop(false)
      view = next
      publish()
    },
    flyTo(asked, opts = {}) {
      stop(true)
      const from = view
      const size = deps.size()
      const about = opts.about ?? { x: size.width / 2, y: size.height / 2 }
      // Out of limits: as near as they allow, about the same point of the world.
      const target = zoomAt(asked, about, clampScale(asked.scale, limits) / asked.scale, limits)
      const ms = deps.still() ? 0 : opts.ms ?? flightDuration(from, target, size, false)
      if (ms <= 0 || same(from, target)) {
        land(target, () => {})
        return Promise.resolve(true)
      }
      const ease = opts.ease ?? easeInOut
      const started = clock.now()
      return new Promise<boolean>((done) => {
        const step = (now: number): void => {
          const t = Math.min(1, Math.max(0, (now - started) / ms))
          if (t >= 1) {
            flight = null
            land(target, () => done(true))
            return
          }
          view = interpolateViewport(from, target, ease(t), about, limits)
          // Asked for before the page hears of this frame: a reader that takes
          // the camera (a gesture's `move`) must have a flight to stop.
          flight = { id: clock.request(step), done }
          publish()
        }
        flight = { id: clock.request(step), done }
        say({ flying: true })
      })
    },
    flyToRect: (rect, opts = {}) => camera.flyTo(camera.framing(rect, opts), opts),
    framing(rect, opts = {}) {
      const size = deps.size()
      const fit = fitTo([rect], size, undefined, limits)
      const scale = clampScale(Math.min(fit.scale, opts.maxScale ?? fit.scale), limits)
      const centred = scale === fit.scale ? fit : {
        scale, x: size.width / 2 - (rect.x + rect.w / 2) * scale, y: size.height / 2 - (rect.y + rect.h / 2) * scale
      }
      return opts.clearOf === undefined ? centred : clearFraming(centred, [rect], size, opts.clearOf, { limits })
    },
    interrupt: () => stop(false),
    subscribe(fn) { readers.add(fn); return () => { readers.delete(fn) } },
    onPaint(fn) { painters.add(fn); return () => { painters.delete(fn) } },
    onFlight(fn) { flights.add(fn); return () => { flights.delete(fn) } },
    attach(next) { Object.assign(deps, next) }
  }
  return camera
}

/**
 * Save a moving camera: as it starts, at most every `ms` after that, its last
 * position always, and a flight's end the moment it lands. A hidden page may run
 * its timers a second late, and a jump must not wait for one: whatever reads or
 * replaces the saved layout after it would meet a save still on its way. `hold`
 * puts a save off while it says so. Returns the stop, which saves what is owed.
 *
 * A page that goes away saves nothing, so up to the last `ms` of a pan is lost.
 * Do not add a `pagehide` save for it: a page is reloaded to read a layout main
 * has just written, and the old page's save would land on top of that.
 */
export function keepCamera(camera: Camera, save: () => void, ms: number, hold: () => boolean = () => false): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  let owed = false
  const settle = (): void => {
    if (!owed || hold()) return
    save() // first: a save that throws is still owed
    owed = false
  }
  const wait = (): void => {
    timer = setTimeout(() => {
      timer = null
      if (!owed) return
      settle()
      wait()
    }, ms)
  }
  const offs = [
    camera.subscribe(() => {
      owed = true
      if (timer !== null) return
      settle()
      wait()
    }),
    camera.onFlight((event) => { if (!event.flying) settle() })
  ]
  return () => {
    for (const off of offs) off()
    if (timer !== null) clearTimeout(timer)
    timer = null
    settle()
  }
}
