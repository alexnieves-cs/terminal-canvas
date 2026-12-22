import { RELEASES_URL } from './demo-chrome'

/**
 * M827 (ST2). The demo's one-minute tour: a visitor who clicks nothing still
 * sees an agent ask, a finished task's receipt with a diff, the canvas behind it,
 * a jump to an agent and the back of the window, and the tour ends at Install.
 *
 * DEMO-ONLY, by rule. The tour drives the app the way a person would, from
 * outside the renderer: it dispatches the app's own shortcuts (⌘J, ⌘⇧O) and
 * clicks the app's own buttons, found by the `data-` names its checks use. It adds no
 * hook, prop or class to src/renderer, because that code is the Mac app's
 * too, and the launch freeze covers it. A step whose button is not there
 * (the app moved it) keeps its caption and skips the click; the tour never
 * throws into the page.
 *
 * The visitor is in charge: Skip, Escape, or any real click or key outside
 * the tour's card ends it at once (`isTrusted`, so the tour's own synthetic
 * keys and clicks do not count). It plays once per browser, and the strip
 * gets "Replay tour". `?tc-tour=off` (the smoke test's control run) and
 * reduced motion (no animation, same steps) are honoured.
 *
 * Plain DOM, outside React and styles.css, like demo-chrome.ts.
 */

export const TOUR_DONE_KEY = 'tc-demo-tour'

interface Step {
  /** How long the step shows before the next one, in ms. */
  hold: number
  /**
   * Wait for this before showing the step (up to READY_MS), when what it
   * points at comes and goes: an agent asks only now and then.
   */
  ready?: (doc: Document) => boolean
  text: string
  /** What the step does to the app, if anything. Never throws. */
  act?: (doc: Document) => void | Promise<void>
  /** The element the ring goes round, looked up while the step shows. */
  ring?: (doc: Document) => Element | null
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** The app's shortcut, sent the way a key press reaches its window listeners. */
function chord(doc: Document, code: string, key: string, shiftKey = false): void {
  const init = { code, key, metaKey: true, shiftKey, bubbles: true, cancelable: true }
  ;(doc.defaultView ?? window).dispatchEvent(new KeyboardEvent('keydown', init))
  ;(doc.defaultView ?? window).dispatchEvent(new KeyboardEvent('keyup', init))
}

/** On screen, not only laid out: the closed inspector keeps its tabs in the DOM, off the right edge. */
function visible(el: Element): boolean {
  const r = el.getBoundingClientRect()
  const win = el.ownerDocument.defaultView ?? window
  return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < win.innerWidth && r.top < win.innerHeight
}

const visibleOne = (doc: Document, selector: string): Element | null =>
  [...doc.querySelectorAll(selector)].find((el) => !el.closest('.tc-tour') && visible(el)) ?? null

/** The finished task the tour reads: one with every check passed (demo-decisions.ts). */
const TASK = 'mobile'
const FILE = 'screens/onboarding/notifications.tsx'
const receipt = (rest: string): string => `[data-decision="${TASK}"] ${rest}`
const press = (doc: Document, selector: string): void => { doc.querySelector<HTMLElement>(selector)?.click() }
const asks = (doc: Document): Element | null => visibleOne(doc, '[data-decisions-section="asks"]')

/*
 * The captions name no counts and no agent's current state: the scripted
 * agents keep moving (demo-script.ts), so "three need you" would be false a
 * few seconds later. The receipt's facts are fixed (demo-decisions.ts).
 */
export const STEPS: readonly Step[] = [
  {
    hold: 8000,
    text: 'This is Terminal Canvas with scripted agents: Claude Code, Codex and shells working on five tasks. It opens on what needs you. Watch for a minute, or click anything to take over.',
    act: (doc) => press(doc, '[data-seg="decisions"]'),
    ring: (doc) => visibleOne(doc, '.decisions__side'),
  },
  {
    hold: 8000,
    ready: (doc) => asks(doc) !== null,
    text: 'An agent that stops to ask you something goes to the top of the list, with its question.',
    ring: asks,
  },
  {
    hold: 11000,
    text: 'Finished work comes with a receipt: what you asked for, what changed, which checks passed on this exact version, and what is still unproven.',
    act: (doc) => press(doc, `[data-decision-row="task:${TASK}"]`),
    ring: (doc) => visibleOne(doc, receipt('.receipt')),
  },
  {
    hold: 10000,
    text: 'Every file opens to its diff, on the same page.',
    act: (doc) => press(doc, receipt(`[data-receipt-file="${FILE}"] button`)),
    ring: (doc) => visibleOne(doc, receipt(`[data-receipt-file="${FILE}"]`)),
  },
  {
    hold: 9000,
    text: 'Accept merges the version you read, and nothing is merged until you press it. Send back returns the task to its agent with your words.',
    ring: (doc) => visibleOne(doc, receipt('[data-decision-accept]')),
  },
  {
    hold: 10000,
    text: 'Behind it is the canvas, where every agent and terminal runs. ⌘J jumps to whichever agent has waited longest for you.',
    act: async (doc) => {
      press(doc, '[data-seg="canvas"]')
      await wait(900)
      chord(doc, 'KeyJ', 'j')
    },
    ring: (doc) => visibleOne(doc, '.panel--selected'),
  },
  {
    // The last thing seen, and the end card stands over it: Turn back is on the page.
    hold: 14000,
    text: 'And the window has a back. ⌘⇧O turns it over: every agent is a working part of one watch, moving while it works and stopped when it is not. You can answer and accept from here too.',
    act: (doc) => { if (doc.querySelector('[data-movement-on]') === null) chord(doc, 'KeyO', 'O', true) },
  },
  {
    hold: 0,
    text: '',
  },
]

/** The longest a step waits for its `ready`. With every hold, the tour runs about a minute. */
export const READY_MS = 8000

export interface Tour { start(): void; stop(): void; running(): boolean }

export function createTour(doc: Document = document, opts: { reducedMotion?: boolean } = {}): Tour {
  const card = doc.createElement('div')
  card.className = 'tc-tour'
  card.setAttribute('role', 'dialog')
  card.setAttribute('aria-label', 'A one-minute tour of the demo')
  const ring = doc.createElement('div')
  ring.className = 'tc-tour-ring'
  ring.setAttribute('aria-hidden', 'true')
  if (opts.reducedMotion === true) { card.classList.add('is-still'); ring.classList.add('is-still') }

  let timers: ReturnType<typeof setTimeout>[] = []
  let frame = 0
  let ringOf: (() => Element | null) | null = null
  let live = false

  const caption = doc.createElement('p')
  caption.className = 'tc-tour__text'
  caption.setAttribute('aria-live', 'polite')
  const dots = doc.createElement('span')
  dots.className = 'tc-tour__dots'
  const skip = doc.createElement('button')
  skip.type = 'button'
  skip.className = 'tc-tour__skip'
  skip.textContent = 'Skip tour'
  skip.addEventListener('click', () => stop())
  const row = doc.createElement('div')
  row.className = 'tc-tour__row'
  row.append(dots, skip)

  function trackRing(): void {
    const el = ringOf?.() ?? null
    if (el === null) { ring.classList.remove('is-shown') } else {
      const r = el.getBoundingClientRect()
      Object.assign(ring.style, { left: `${r.left - 6}px`, top: `${r.top - 6}px`, width: `${r.width + 12}px`, height: `${r.height + 12}px` })
      ring.classList.add('is-shown')
    }
    frame = (doc.defaultView ?? window).requestAnimationFrame(trackRing)
  }

  /** Show step i once it is ready (or READY_MS passed), then the next after its hold. */
  function run(i: number, waited = 0): void {
    if (!live || i >= STEPS.length) return
    const step = STEPS[i]
    if (step.ready !== undefined && waited < READY_MS && !step.ready(doc)) {
      timers.push(setTimeout(() => run(i, waited + 250), 250))
      return
    }
    show(i)
    if (i < STEPS.length - 1) timers.push(setTimeout(() => run(i + 1), step.hold))
  }

  function show(i: number): void {
    const step = STEPS[i]
    dots.textContent = `${Math.min(i + 1, STEPS.length - 1)} of ${STEPS.length - 1}`
    if (i === STEPS.length - 1) { end(); return }
    caption.textContent = step.text
    ringOf = step.ring === undefined ? null : () => step.ring!(doc)
    if (step.act !== undefined) {
      try { void Promise.resolve(step.act(doc)).catch(() => { /* the app moved a button: the caption still stands */ }) } catch { /* same */ }
    }
  }

  /** The last card: what was shown, and the way to the app. */
  function end(): void {
    ringOf = null
    card.classList.add('is-end')
    card.replaceChildren()
    const title = doc.createElement('p')
    title.className = 'tc-tour__title'
    title.textContent = 'That is the loop: an agent does the work, you read the receipt, you accept it or send it back.'
    const sub = doc.createElement('p')
    sub.className = 'tc-tour__text'
    sub.textContent = 'The Mac app runs real Claude Code, Codex and shell sessions in your own repositories. Free and open source.'
    const get = doc.createElement('a')
    get.className = 'tc-tour__get'
    get.href = RELEASES_URL
    get.target = '_blank'
    get.rel = 'noopener'
    get.textContent = 'Get the Mac app'
    const install = doc.createElement('a')
    install.className = 'tc-tour__link'
    install.href = '../#install'
    install.textContent = 'How to install'
    const close = doc.createElement('button')
    close.type = 'button'
    close.className = 'tc-tour__skip'
    close.textContent = 'Keep exploring'
    close.addEventListener('click', () => stop())
    const actions = doc.createElement('div')
    actions.className = 'tc-tour__row'
    actions.append(get, install, close)
    card.append(title, sub, actions)
    finish()
    get.focus({ preventScroll: true })
  }

  /** Remember the tour was seen, and cancel the steps still to come. */
  function finish(): void {
    try { doc.defaultView?.localStorage.setItem(TOUR_DONE_KEY, 'done') } catch { /* storage refused: it plays again next time */ }
    for (const t of timers) clearTimeout(t)
    timers = []
  }

  function unlisten(): void {
    doc.removeEventListener('pointerdown', takeOver, true)
    doc.removeEventListener('keydown', takeOver, true)
    doc.removeEventListener('wheel', takeOver, true)
  }

  /** A real click, key or scroll outside the card: the visitor is driving now. */
  function takeOver(event: Event): void {
    if (!event.isTrusted) return
    if (event.target instanceof Node && card.contains(event.target)) {
      if (event instanceof KeyboardEvent && event.key === 'Escape') stop()
      return
    }
    stop()
  }

  function stop(): void {
    if (!live) return
    live = false
    finish()
    unlisten()
    ;(doc.defaultView ?? window).cancelAnimationFrame(frame)
    card.remove()
    ring.remove()
    doc.documentElement.classList.remove('tc-touring')
  }

  return {
    running: () => live,
    stop,
    start() {
      if (live) stop()
      live = true
      card.classList.remove('is-end')
      card.replaceChildren(caption, row)
      doc.body.append(ring, card)
      doc.documentElement.classList.add('tc-touring')
      doc.addEventListener('pointerdown', takeOver, true)
      doc.addEventListener('keydown', takeOver, true)
      doc.addEventListener('wheel', takeOver, true)
      run(0)
      trackRing()
    },
  }
}

/** Whether this visit opens with the tour: not after it was seen or skipped, and not with `?tc-tour=off`. */
export function tourWanted(win: Window = window): boolean {
  if (new URLSearchParams(win.location.search).get('tc-tour') === 'off') return false
  try { return win.localStorage.getItem(TOUR_DONE_KEY) === null } catch { return true }
}

/** Start the tour once the canvas has terminals on it and the opening splash is gone. Gives up after 20s. */
export function whenReady(doc: Document, run: () => void): void {
  const began = Date.now()
  const poll = (): void => {
    const ready = doc.querySelector('.xterm') !== null && doc.querySelector('.rd-splash, .startup-splash') === null
    if (ready) { setTimeout(run, 1200); return }
    if (Date.now() - began < 20000) setTimeout(poll, 250)
  }
  poll()
}
