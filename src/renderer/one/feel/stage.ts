import { isStill, rippleGround, type Mark } from '@renderer/eight'
import type { Place } from '../contract'
import { toneOf, type Gesture, type Moment, type MomentKind } from './moments'

/**
 * M1281. WHERE A MOMENT IS SEEN. One layer over the levels, drawn by hand and not by React: a gesture is on
 * the page for a second or two, thirty agents make many, and none of it is worth a render.
 *
 * It asks the page where an agent or a card stands, once, and then moves its own elements by transform and
 * opacity alone, which the compositor does without drawing anything again. It takes no pointer and no focus,
 * and it is hidden from a screen reader: the floor, the room and the lead say the same in words that stay.
 */
export interface Told { words: string; /** What a parcel has written on it. */ title?: string; /** How many more things happened there. */ more: number; /** The room. Said only where the words stand by nothing on the page. */ where?: string }

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)', CARRY = 'cubic-bezier(0.5, 0.05, 0.25, 1)'
/** How long the words stand. Long enough to look over and read them. */
const STAND_MS = 2_600
const ROOM_MS = 1_100, FLOOR_MS = 850
/** An accepted proof on its way home: folded, made small, and dropped in its place. Together under a second where the place is known ahead. */
const FOLD_MS = 300, SHRINK_MS = 200, DROP_MS = 380
/** The floor is further off than a room, and the slip waits this long so as not to be there before it. */
const FAR_MS = 160
/** A camera that has not come to rest by then has been taken somewhere else. */
const HOME_PATIENCE_MS = 1_500
/** What the floor keeps clear at the bottom (`CLEAR` in OneZoom). Cards that fill a floor end exactly there, and one that goes lower scrolls. */
const PROMPT_PX = 132

interface Box { x: number; y: number; w: number; h: number }
const make = (className: string, tone?: Mark): HTMLElement => { const el = document.createElement('div'); el.className = className; if (tone !== undefined) el.dataset.mark = tone; return el }

export class FeelStage {
  private readonly live = new Set<() => void>()
  /** What the marks stand by, until they are gone. */
  private readonly by = new Set<Element>()
  /** The words of the gesture being drawn. */
  private saying: HTMLElement[] = []
  /** Puts away the proof that is folding. */
  private folding: (() => void) | null = null
  /** What stands by something on the page, and goes when the camera takes that away. */
  private readonly here: HTMLElement
  /** `under` lies behind the level bar and the lead: light may shine on the page and not over its words. */
  constructor(private readonly host: HTMLElement, private readonly under: HTMLElement, private readonly root: HTMLElement) { this.here = make('one-feel__here'); host.append(this.here) }

  /** The camera is on its way, and nothing stands where it will. */
  get moving(): boolean { return this.root.querySelector('.one-stage[data-moving]') !== null }

  private boxOf(el: Element | null): Box | null {
    if (el === null) return null
    const b = el.getBoundingClientRect(), o = this.host.getBoundingClientRect()
    // Scrolled out of its list, or off the window: it is not there to be looked at.
    if (b.width < 1 || b.bottom < o.top || b.top > o.bottom || b.right < o.left || b.left > o.right) return null
    const list = el.closest('.room__brought, .room__feed')?.getBoundingClientRect()
    if (list !== undefined && (b.top > list.bottom - 8 || b.bottom < list.top + 8)) return null
    this.by.add(el)
    return { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }
  }
  private layer(place: Place): Element | null { return this.root.querySelector(`.one-layer[data-one-level="${place.level}"][data-here]`) ?? this.root.querySelector(`.one-layer[data-one-level="${place.level}"]`) }
  private agent(place: Place, roomId: string, id: string): Box | null {
    const layer = this.layer(place)
    if (layer === null || !(place.level === 'floor' || (place.level === 'room' && place.roomId === roomId))) return null
    const within = place.level === 'floor' ? layer.querySelector(`[data-room-card="${CSS.escape(roomId)}"]`) : layer
    return this.boxOf(within?.querySelector(`${place.level === 'room' ? '.room__who ' : ''}[data-agent-id="${CSS.escape(id)}"]`) ?? within?.querySelector(`[data-agent-id="${CSS.escape(id)}"]`) ?? null)
  }
  /** What it happened to, drawn on the page now: the agent, or its card, or the room's card on the floor. */
  private anchor(place: Place, m: Moment): { box: Box; round: boolean; /** What the words may not cover. Null where it is said already. */ clear: Box | null } | null {
    const layer = this.layer(place)
    // On the floor the words stand over the card: beside an agent they would lie on the one above it.
    const card = place.level === 'floor' ? this.boxOf(layer?.querySelector(`[data-room-card="${CSS.escape(m.roomId)}"]`) ?? null) : null
    // Accepted from the proof itself: it is the sheet that lights.
    const proof = place.level === 'proof' && m.kind === 'accepted' && m.itemId !== undefined ? this.boxOf(layer?.querySelector(`[data-proof="${CSS.escape(m.itemId)}"]`)?.closest('.z8-sheet') ?? null) : null
    if (proof !== null) return { box: proof, round: false, clear: null }
    const task = place.level === 'room' && m.itemId !== undefined && (m.kind === 'needs-you' || m.kind === 'accepted') ? this.boxOf(layer?.querySelector(`[data-proof-of="${CSS.escape(m.itemId)}"]`) ?? null) : null
    // What waits for you says so on its own card, with its buttons: words over those would be in the way of the answer.
    if (task !== null) return { box: task, round: false, clear: m.kind === 'needs-you' ? null : task }
    const agent = m.agent === undefined ? null : this.agent(place, m.roomId, m.agent)
    if (agent !== null) return { box: agent, round: true, clear: card ?? agent }
    return card === null ? null : { box: card, round: false, clear: card }
  }

  play(gesture: Gesture, place: Place, tell: (m: Moment, more: number) => Told): void {
    const still = isStill()
    // What stands still would stand beside the next one, and two rings at once say nothing about which is news.
    if (still) this.clear()
    if (this.here.childElementCount === 0) this.by.clear()
    this.saying = []
    let elsewhere = 0
    const spoken = new Set<string>()
    gesture.glances.forEach(({ moment, more }) => {
      const at = this.anchor(place, moment), told = tell(moment, more), tone = toneOf(moment)
      // One pill for what happened out of sight. The lead's list and the floor have the rest.
      if (at === null && (elsewhere += 1) > 1) return
      if (at !== null) this.mark(moment.kind, tone, at, still)
      else this.edge(tone, moment.kind === 'needs-you', still)
      if (at?.clear !== null) spoken.add(moment.roomId)
      if (at?.clear !== null) this.say(told, tone, at?.clear ?? null, still, at?.round === true && at.clear === at.box)
      if (moment === gesture.main) this.wave(moment, at?.box ?? null)
    })
    if (!still) gesture.trips.forEach((m, i) => this.trip(m, place, tell(m, 0), i * 110))
    // Nothing travels, so the one who has it now is what is shown, and said. A room says one thing at a time.
    else for (const m of gesture.trips) {
      const at = this.anchor(place, m)
      if (at === null) continue
      this.mark('handed', toneOf(m), at, true)
      if (!spoken.has(m.roomId)) this.say(tell(m, 0), toneOf(m), at.clear, true, at.round && at.clear === at.box)
    }
  }

  /** Light that goes out over the whole ground from where it happened: seen across the room, and beside what you are reading. */
  private wave(m: Moment, box: Box | null): void {
    const o = this.host.getBoundingClientRect(), x = box === null ? o.width / 2 : box.x + box.w / 2, y = box === null ? 0 : box.y + box.h / 2
    const how = m.kind === 'accepted' ? 'wide' : m.kind === 'needs-you' ? 'slow' : m.kind === 'hired' || m.kind === 'lent' ? null : 'small'
    if (how !== null) rippleGround(o.left + x, o.top + y, toneOf(m), how)
  }

  private put(el: HTMLElement, box?: Box): HTMLElement {
    if (box !== undefined) Object.assign(el.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` })
    this.here.append(el)
    return el
  }
  private run(el: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions, gone: HTMLElement = el): void {
    const a = el.animate(frames, { fill: 'both', easing: EASE, ...options })
    const over = (): void => { this.live.delete(over); a.cancel(); gone.remove() }
    this.live.add(over)
    a.onfinish = over
  }
  private stand(el: HTMLElement, ms: number): void {
    const over = (): void => { this.live.delete(over); clearTimeout(t); el.remove() }
    const t = setTimeout(over, ms)
    this.live.add(over)
  }

  /**
   * What it looks like where it happened. Each kind has a movement of its own, so that two are told apart without the colour:
   * a break flies apart and a fix is the same pieces coming together, a clean read goes once round, what needs you swells slowly, a stop sinks.
   */
  private mark(kind: MomentKind, tone: Mark, { box, round }: { box: Box; round: boolean }, still: boolean): void {
    const grow = round ? box.w * 0.16 : 0
    const at = { x: box.x - grow, y: box.y - grow, w: box.w + grow * 2, h: box.h + grow * 2 }
    if (still) { const el = this.put(make('one-feel__ring', tone), at); el.dataset.round = String(round); this.stand(el, STAND_MS); return }
    const ring = (): HTMLElement => { const el = make('one-feel__ring', tone); el.dataset.round = String(round); return this.put(el, at) }
    if (!round) {
      const slow = kind === 'needs-you'
      this.run(ring(), slow
        ? [{ opacity: 0, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.012)', offset: 0.4 }, { opacity: 0, transform: 'scale(1)' }]
        : [{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'scale(1)', offset: 0.25 }, { opacity: 0, transform: 'scale(1.03)' }], { duration: slow ? 3_200 : 1_100, easing: 'ease-in-out' })
      return
    }
    if (kind === 'broken' || kind === 'fixed') {
      const apart = Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2 + 0.5, far = box.w * 0.42
        return `translate(${(Math.cos(a) * far).toFixed(1)}px, ${(Math.sin(a) * far).toFixed(1)}px) rotate(${i % 2 ? 26 : -22}deg)`
      })
      const pieces = make('one-feel__pieces', tone)
      this.put(pieces, at)
      apart.forEach((far, i) => {
        const piece = make('one-feel__piece')
        piece.style.setProperty('--z-turn', `${i * 72 + 28}deg`)
        pieces.append(piece)
        const whole = { transform: 'none', opacity: 1 }, off = { transform: far, opacity: 0 }
        const frames = kind === 'broken' ? [whole, { ...whole, offset: 0.12 }, off] : [off, { ...whole, offset: 0.5 }, { ...whole, offset: 0.8 }, { transform: 'none', opacity: 0 }]
        this.run(piece, frames, { duration: kind === 'broken' ? 760 : 1_200, delay: kind === 'broken' ? 0 : i * 35 }, i === apart.length - 1 ? pieces : piece)
      })
      return
    }
    if (kind === 'read') { const el = this.put(make('one-feel__round', tone), at); this.run(el, [{ transform: 'rotate(-90deg)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { transform: 'rotate(270deg)', opacity: 0 }], { duration: 1_100, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' }); return }
    const frames: Keyframe[] = kind === 'needs-you'
      ? [{ transform: 'scale(1)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 0.95, offset: 0.35 }, { transform: 'scale(1.3)', opacity: 0 }]
      : kind === 'failed' ? [{ transform: 'none', opacity: 1 }, { transform: 'none', opacity: 1, offset: 0.3 }, { transform: `translateY(${(box.h * 0.35).toFixed(1)}px) scale(0.9)`, opacity: 0 }]
        : [{ transform: 'scale(0.4)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.4 }, { transform: 'scale(1.18)', opacity: 0 }]
    this.run(ring(), frames, { duration: kind === 'needs-you' ? 2_400 : 1_000 })
  }

  /** It happened somewhere you are not looking: a light along the top edge, on the side of the level bar that leads there. */
  private edge(tone: Mark, slow: boolean, still: boolean): void {
    const el = make('one-feel__edge', tone)
    this.under.append(el)
    if (still) { this.stand(el, STAND_MS); return }
    this.run(el, [{ opacity: 0 }, { opacity: 1, offset: slow ? 0.4 : 0.15 }, { opacity: 0 }], { duration: slow ? 3_600 : 1_500, easing: 'ease-in-out' })
  }

  private say(told: Told, tone: Mark, box: Box | null, still: boolean, beside: boolean): void {
    const el = make('one-feel__said', tone), dot = document.createElement('i'), words = document.createElement('span')
    words.textContent = `${told.where === undefined || box !== null ? '' : `${told.where}: `}${told.words}${told.more > 0 ? `, and ${told.more} more` : ''}`
    words.dir = 'auto'
    el.append(dot, words);
    (box === null ? this.host : this.here).append(el)
    const w = this.host.clientWidth, wide = el.offsetWidth, high = el.offsetHeight
    // Beside an agent it lies on that agent's own line, which it says again: above is its screen, below is somebody else.
    const x = box === null ? (w - wide) / 2 : beside ? Math.max(12, Math.min(w - wide - 12, box.x + box.w + 8)) : Math.max(12, Math.min(w - wide - 12, box.x + box.w / 2 - wide / 2))
    // Above it, so that what an agent does is still read under its name; below where there is no room above.
    const y = box === null ? 60 : beside ? box.y + (box.h - high) / 2 : box.y - high - 10 < 56 ? box.y + Math.min(box.h, 200) + 10 : box.y - high - 10
    el.style.left = `${Math.round(x)}px`; el.style.top = `${Math.round(y)}px`
    // The next thing may be told before the last has gone. Where the two would lie on each other the newer one stands.
    const lies = (o: HTMLElement): boolean => o.offsetLeft < x + wide && x < o.offsetLeft + o.offsetWidth && o.offsetTop < y + high && y < o.offsetTop + o.offsetHeight
    // In one gesture what matters most is said first, and nothing said after it takes its place.
    if (this.saying.some(lies)) { el.remove(); return }
    for (const old of this.host.querySelectorAll<HTMLElement>('.one-feel__said')) if (old !== el && lies(old)) old.remove()
    this.saying.push(el)
    if (still) { this.stand(el, STAND_MS); return }
    const from = `translateY(${box === null ? -8 : 8}px) scale(0.96)`
    this.run(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: 'none', offset: 0.09 }, { opacity: 1, transform: 'none', offset: 0.9 }, { opacity: 0, transform: 'none' }], { duration: STAND_MS })
  }

  /** The work itself, going from one agent to the other. In the room it carries its name; on the floor there is only room for its light. */
  private trip(m: Moment, place: Place, told: Told, delay: number): void {
    const lead = this.boxOf(this.root.querySelector('.lead .z8-prompt__orb'))
    const from = m.from === undefined ? lead : this.agent(place, m.roomId, m.from), to = m.agent === undefined ? null : this.agent(place, m.roomId, m.agent)
    if (from === null || to === null) return
    const near = place.level === 'room', tone = toneOf(m)
    const x0 = from.x + from.w / 2, y0 = from.y + from.h / 2, x1 = to.x + to.w / 2, y1 = to.y + to.h / 2
    const far = Math.hypot(x1 - x0, y1 - y0), up = Math.min(130, Math.max(24, far * 0.28)), side = Math.abs(x1 - x0) < 60 ? 70 : 0
    const path = (size: number): Keyframe[] => Array.from({ length: 15 }, (_, i) => {
      const t = i / 14, high = 4 * t * (1 - t)
      return { transform: `translate(${(x0 + (x1 - x0) * t - side * high).toFixed(1)}px, ${(y0 + (y1 - y0) * t - up * high).toFixed(1)}px) translate(-50%, -50%) scale(${(size * (0.72 + 0.28 * high)).toFixed(3)})`, opacity: i === 0 || i === 14 ? 0 : 1 }
    })
    const duration = near ? ROOM_MS : FLOOR_MS
    // What it leaves behind it: the same way, a little later and smaller.
    for (const [late, size] of [[170, 0.35], [115, 0.55], [60, 0.75]] as const) this.run(this.put(make('one-feel__spark', tone)), path(size), { duration, delay: delay + late, easing: CARRY })
    const it = make(near && told.title !== undefined ? 'one-feel__parcel' : 'one-feel__spark', tone)
    if (near && told.title !== undefined) { it.textContent = told.title; it.dir = 'auto' }
    this.run(this.put(it), path(1), { duration, delay, easing: CARRY })
    const caught = this.put(make('one-feel__ring', tone), to)
    caught.dataset.round = 'true'
    this.run(caught, [{ transform: 'scale(0.9)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: 0.3 }, { transform: 'scale(1.35)', opacity: 0 }], { duration: 620, delay: delay + duration * 0.9 })
  }

  /**
   * M1283. ACCEPTED WORK GOES HOME. The sheet folds over, is a slip with a tick and its name, and drops where the work now stands:
   * the line that says it was accepted, or the room's card on the floor. It starts as the camera leaves and never holds it up.
   * The sheet itself is only hidden, by an animation that gives it back: somebody who returns at once finds it whole.
   * `line` is which line of the room's talk says so, or -1. `done` hears whether it landed: what did not has been shown to nobody here.
   */
  fold(roomId: string, itemId: string, to: Place, told: Told, line: () => number, done: (landed: boolean) => void): void {
    this.unfold()
    const still = isStill(), sheet = this.root.querySelector<HTMLElement>(`[data-proof="${CSS.escape(itemId)}"]`)?.closest<HTMLElement>('.z8-sheet') ?? null
    const o = this.host.getBoundingClientRect(), b = sheet?.getBoundingClientRect(), began = performance.now()
    const mine: Animation[] = [], els: HTMLElement[] = []
    let timer = 0, ended = false
    const end = (landed: boolean): void => { if (ended) return; ended = true; if (this.folding === over) this.folding = null; this.live.delete(over); clearTimeout(timer); for (const a of mine) a.cancel(); for (const el of els) el.remove(); done(landed) }
    const over = (): void => end(false)
    this.folding = over; this.live.add(over)
    const go = (el: HTMLElement, frames: Keyframe[], duration: number, delay = 0, easing = EASE): Animation => { const a = el.animate(frames, { duration, delay, easing, fill: 'both' }); mine.push(a); return a }

    const land = (): void => {
      const at = this.home(to, roomId, line())
      end(at !== null)
      if (at === null) return
      if (this.here.childElementCount === 0) this.by.clear()
      this.by.add(at.el)
      this.mark('accepted', 'done', { box: at.box, round: false }, still)
      // The line in the room says it in words already. On the floor, and where there is no line, they stand beside it.
      if (!at.said) { this.saying = []; this.say(told, 'done', at.box, still, false) }
      if (!still) rippleGround(o.left + at.box.x + at.box.w / 2, o.top + at.box.y + at.box.h / 2, 'done', 'small')
    }
    const rested = (then: () => void): void => {
      if (!this.moving) { then(); return }
      if (performance.now() - began > HOME_PATIENCE_MS) { over(); return }
      timer = window.setTimeout(() => rested(then), 30)
    }
    if (still || sheet === null || b === undefined || b.width < 1) { rested(land); return }

    // Pinched away, it has shrunk and faded under the hand already: a whole sheet of paper over that would come from nowhere.
    const whole = b.width > sheet.offsetWidth * 0.7 && Number(getComputedStyle(sheet.closest('.one-layer') ?? sheet).opacity) > 0.7
    const box = { x: b.left - o.left, y: b.top - o.top, w: b.width, h: b.height }
    const paper = make('one-feel__paper', 'done'), slip = make('one-feel__slip', 'done'), name = document.createElement('span')
    els.push(slip)
    if (whole) els.push(paper)
    paper.append(make('one-feel__half'), make('one-feel__half one-feel__half--low'))
    Object.assign(paper.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` })
    name.textContent = told.title ?? told.words; name.dir = 'auto'
    slip.append(make('one-feel__tick'), name)
    this.host.append(...els)
    // Folded, what is left is the upper half.
    const x0 = box.x + box.w / 2, y0 = box.y + box.h / (whole ? 4 : 2), small = { x: slip.offsetWidth / box.w, y: slip.offsetHeight / (box.h / 2) }
    if (whole) {
      go(sheet, [{ opacity: 0 }, { opacity: 0 }], HOME_PATIENCE_MS + 1_000)
      go(paper.lastElementChild as HTMLElement, [{ transform: 'none' }, { transform: 'rotateX(180deg)' }], FOLD_MS, 0, 'cubic-bezier(0.5, 0, 0.3, 1)')
      go(paper, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: `scale(${small.x.toFixed(4)}, ${small.y.toFixed(4)})`, opacity: 0 }], SHRINK_MS, FOLD_MS - 40)
    // A short pinch leaves it readable, and the work would be on the page twice.
    } else go(sheet, [{ opacity: 1 }, { opacity: 0 }], SHRINK_MS)
    const at = (x: number, y: number, size: number): string => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${size.toFixed(3)})`
    go(slip, [{ transform: at(x0, y0, 1.5), opacity: 0 }, { transform: at(x0, y0, 1), opacity: 1 }], SHRINK_MS, whole ? FOLD_MS - 40 : 0).onfinish = () => {
      const drop = (delay = 0): void => {
        const home = this.home(to, roomId, line())
        if (home === null) { over(); return }
        const x1 = home.box.x + Math.min(home.box.w / 2, 150), y1 = home.box.y + Math.min(home.box.h / 2, 90), up = Math.min(70, Math.hypot(x1 - x0, y1 - y0) * 0.16)
        // Measured where it will stand, so a room is landed in as the camera arrives and not after it.
        go(slip, Array.from({ length: 13 }, (_, i) => { const t = i / 12, high = 4 * t * (1 - t); return { transform: at(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - up * high, 1 - 0.45 * t * t), opacity: i === 12 ? 0 : 1 } }), DROP_MS, delay, CARRY).onfinish = () => rested(land)
      }
      const ahead = this.home(to, roomId, line())?.ahead
      if (ahead === true) drop(to.level === 'floor' && whole ? FAR_MS : 0); else rested(drop)
    }
  }
  /** Somewhere else was chosen, or a hand has taken the camera and may be on its way back. */
  unfold(): void { this.folding?.() }

  /** Where accepted work stands once the camera is there. That is known while it is still on its way into the window, unless it is a floor that scrolls: nobody here knows how far it will be. */
  private home(to: Place, roomId: string, line: number): { el: Element; box: Box; said: boolean; ahead: boolean } | null {
    const layer = this.layer(to)
    if (layer === null) return null
    const size = this.host.getBoundingClientRect(), a = layer.getBoundingClientRect(), k = size.width > 0 ? a.width / size.width : 0
    const rest = (el: Element | null | undefined): Box | null => {
      const r = el?.getBoundingClientRect()
      return r === undefined || r.width < 1 || k <= 0 ? null : { x: (r.left - a.left) / k, y: (r.top - a.top) / k, w: r.width / k, h: r.height / k }
    }
    if (to.level === 'floor') {
      const el = layer.querySelector(`[data-room-card="${CSS.escape(roomId)}"]`), box = rest(el)
      if (el === null || box === null) return null
      // At rest it is where it is. Before that, only a floor that cannot scroll is known: one whose cards all end above the prompt bar.
      if (!this.moving) { box.y += a.top - size.top; return box.y + box.h < 0 || box.y > size.height ? null : { el, box, said: false, ahead: false } }
      return { el, box, said: false, ahead: [...layer.querySelectorAll('[data-room-card]')].every((c) => { const r = rest(c); return r === null || r.y + r.h <= size.height - PROMPT_PX + 1 }) }
    }
    const feed = layer.querySelector('.room__feed'), list = rest(feed), panel = rest(feed?.closest('.room__talk'))
    if (feed === null || list === null) return null
    // What can be seen of it: in a narrow window the panel scrolls as well.
    const top = Math.max(list.y, panel?.y ?? 0, 0), low = Math.min(list.y + list.h, panel === null ? Infinity : panel.y + panel.h, size.height)
    const el = line < 0 ? undefined : feed.querySelectorAll('li')[line], box = rest(el)
    if (el !== undefined && box !== null && box.y >= top - 4 && box.y + box.h <= low + 4) return { el, box: { x: box.x - 10, y: box.y - 7, w: box.w + 14, h: box.h + 14 }, said: true, ahead: true }
    // No line says so, or somebody is reading further up: then it is the talk it went into, and the words are said beside it.
    return low - top < 24 ? null : { el: feed, box: { ...list, y: top, h: low - top }, said: false, ahead: true }
  }

  /** The camera has set off: what was drawn by an agent would be left hanging where it stood. With a list that scrolled, only
   *  if something in it is what was marked: the talk between the agents goes to its newest line by itself, all day. */
  leave(scrolled?: Node): void { if (scrolled === undefined || [...this.by].some((el) => scrolled.contains(el))) this.here.replaceChildren() }
  /** Everything off the page, now. */
  clear(): void { for (const over of [...this.live]) over() }
}

