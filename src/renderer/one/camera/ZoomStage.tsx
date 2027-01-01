import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type JSX, type ReactNode, type Ref } from 'react'
import { createCamera } from '@renderer/canvas/camera'
import { panBy, zoomAt, type Point, type ScreenRect, type Size, type Viewport } from '@renderer/canvas/viewport'
import { Ground, isStill, useStill, type GroundHandle, type GroundLight } from '@renderer/eight'
import type { Place } from '../contract'
import { maySlide, scrollsUnder, wheelLeans, wheelMeans, wheelRun } from './gestures'
import {
  boxOver, depthOf, drawnAt, flightMs, floorHome, floorTo, homeOf, MEANT, nearestTo, pivotOf, planFloor, paperAt, restingLevel, shownAt, wordsAt, WORLD,
  type Box, type Clear, type FloorPlan
} from './levels'
import { setCoverMoving } from '@renderer/covered'
import './camera.css'

/**
 * M1102. ONE CAMERA OVER THE FOUR LEVELS.
 *
 * Each level is a layer of the window's size (levels.ts says why). The camera is
 * ZC's store, so a frame of a flight writes transforms and renders nothing in
 * React. React hears three things: which layers must exist, which one is being
 * looked at, and whether the camera is at rest.
 *
 * WHAT THE LEVELS OWE IT. A screen tile in the room carries `data-screen-of`
 * with its panel's id, and the card of a piece of work `data-proof-of` with its
 * task's: that is where the next level grows from. With neither it grows from
 * the middle.
 *
 * WHAT IT PROMISES THEM. `shown` is true only at rest at true size. In flight, at
 * another level, and while a hand is on the wheel, it is false.
 */
export interface ZoomHandle {
  /** One level in, to what has the keyboard or is nearest the middle; one level out. False when there is nothing there. */
  step: (inward: boolean) => boolean
}

export interface ZoomStageProps {
  place: Place
  go: (place: Place) => void
  /** The rooms, in the floor's order. */
  roomIds: readonly string[]
  clear: Clear
  lightsOf: (plan: FloorPlan) => readonly GroundLight[]
  floor: (plan: FloorPlan, shown: boolean, hint: (roomId: string | null) => void) => ReactNode
  /** One level's own part, for a place that is not the floor. */
  part: (place: Place, shown: boolean) => ReactNode
  nameOf: (place: Place) => string
  ref?: Ref<ZoomHandle>
}

/** A hand that has stopped for this long has let go. */
const REST_MS = 170
/** Past the last level and back: `restingLevel` brings it home. */
const LIMITS = { min: 0.6, max: 600 }
const HINT_MS = 90
/** How long a room is kept ready for somebody who pointed at it. */
const HINT_KEPT_MS = 4000
const FADE_MS = 200

interface Hand { began: number; /** How far it has slid. Not how far the camera has moved: zooming about the pointer moves it too. */ slid: Point; timer: ReturnType<typeof setTimeout> | null; held: boolean; /** It has chosen what it goes to. */ aimed: boolean }

const levelOf = (p: Place): number => (p.level === 'floor' ? 0 : p.level === 'room' ? 1 : 2)
export const keyOf = (p: Place): string => (p.level === 'floor' ? 'floor' : p.level === 'room' ? `room:${p.roomId}` : p.level === 'screen' ? `screen:${p.roomId}:${p.panelId}` : `proof:${p.roomId}:${p.itemId}`)
const roomOf = (p: Place): string | undefined => (p.level === 'floor' ? undefined : p.roomId)
const samePlace = (a: Place, b: Place): boolean => keyOf(a) === keyOf(b)
const THINGS = '[data-screen-of], [data-proof-of]'
const placeAt = (el: Element, roomId: string): Place => {
  const panelId = el.getAttribute('data-screen-of')
  return panelId !== null ? { level: 'screen', roomId, panelId } : { level: 'proof', roomId, itemId: el.getAttribute('data-proof-of') ?? '' }
}

/** Too little to be seen (the colours round it away), and not nothing: a layer at nothing is not drawn at all. */
const UNSEEN = 0.001

export function ZoomStage({ place, go, roomIds, clear, lightsOf, floor, part, nameOf, ref }: ZoomStageProps): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const ground = useRef<GroundHandle>(null)
  const layers = useRef(new Map<string, HTMLElement>())
  const [camera] = useState(() => createCamera({ x: 0, y: 0, scale: 1 }, { limits: LIMITS }))
  const [size, setSize] = useState<Size>({ width: 1200, height: 800 })
  const plan = useMemo(() => planFloor(roomIds.length, size, clear), [roomIds.length, size, clear])

  // What a flight or a hand is on its way to, and what it is leaving. Both stay drawn until it is over.
  const [aim, setAim] = useState<Place | null>(null)
  const [last, setLast] = useState(place)
  const [leaving, setLeaving] = useState<readonly Place[]>([])
  const [moving, setMoving] = useState(false)
  // What the covered canvas has to catch up with waits for the camera.
  useLayoutEffect(() => { setCoverMoving(moving); return () => { setCoverMoving(false) } }, [moving])
  // While rendering, so the level being left is never unmounted for a frame, nor told it is at rest.
  if (!samePlace(last, place)) { setLast(place); setLeaving([...leaving.filter((p) => !samePlace(p, place)), last]); setMoving(true) }

  const mounted = useMemo(() => {
    const rooms = new Map<string, Place>(), inner = new Map<string, Place>()
    for (const p of [place, ...leaving, ...(aim === null ? [] : [aim])]) {
      const roomId = roomOf(p)
      if (roomId === undefined) continue
      rooms.set(roomId, { level: 'room', roomId })
      if (levelOf(p) === 2) inner.set(keyOf(p), p)
    }
    return { rooms: [...rooms.values()], inner: [...inner.values()] }
  }, [place, leaving, aim])

  // Everything the page's own listeners read, always this render's.
  const now = useRef({ place, aim, plan, size, roomIds, go, mounted, clear })
  now.current = { place, aim, plan, size, roomIds, go, mounted, clear }

  /* ── Where things are ──────────────────────────────────────────────────── */

  const inner = useRef(new Map<string, Box>())
  const cardOf = useCallback((roomId: string): ScreenRect | undefined => now.current.plan.cards[now.current.roomIds.indexOf(roomId)], [])
  const roomBox = useCallback((roomId: string): Box => {
    const { size: s } = now.current
    // A room that is gone grows out of the middle, so that a place that points at it still ends somewhere.
    return boxOver(cardOf(roomId) ?? { x: s.width / 3, y: s.height / 3, w: s.width / 3, h: s.height / 3 }, s)
  }, [cardOf])
  /** Read where the thing is in its room, in the room's own sizes. The room may be scaled as it is read. */
  const measure = useCallback((p: Place): void => {
    const roomId = roomOf(p), { size: s } = now.current
    if (roomId === undefined || p.level === 'floor' || p.level === 'room') return
    const layer = layers.current.get(`room:${roomId}`)
    const thing = layer?.querySelector(p.level === 'screen' ? `[data-screen-of="${CSS.escape(p.panelId)}"]` : `[data-proof-of="${CSS.escape(p.itemId)}"]`)
    let rect: ScreenRect = { x: s.width / 3, y: s.height / 3, w: s.width / 3, h: s.height / 3 }
    if (layer !== undefined && thing != null) {
      const a = layer.getBoundingClientRect(), b = thing.getBoundingClientRect(), k = a.width / s.width
      if (k > 0 && b.width > 0) rect = { x: (b.left - a.left) / k, y: (b.top - a.top) / k, w: b.width / k, h: b.height / k }
    }
    inner.current.set(keyOf(p), boxOver(rect, s, roomBox(roomId)))
  }, [roomBox])
  const boxOf = useCallback((p: Place): Box => {
    const roomId = roomOf(p)
    if (roomId === undefined) return WORLD
    if (levelOf(p) === 1) return roomBox(roomId)
    if (!inner.current.has(keyOf(p))) measure(p)
    return inner.current.get(keyOf(p)) ?? roomBox(roomId)
  }, [measure, roomBox])
  const chainOf = useCallback((p: Place): Box[] => {
    const roomId = roomOf(p)
    return roomId === undefined ? [WORLD] : levelOf(p) === 1 ? [WORLD, roomBox(roomId)] : [WORLD, roomBox(roomId), boxOf(p)]
  }, [boxOf, roomBox])
  /** How far the floor was scrolled when it was last at rest: that is where it comes back to. */
  const floorY = useRef(0)
  const homeFor = useCallback((p: Place, from: Place | null = null): Viewport => {
    if (p.level !== 'floor') return homeOf(boxOf(p))
    const { plan: f, size: s, clear: c } = now.current
    const back = floorHome({ x: 0, y: floorY.current, scale: 1 }, f, s)
    // Unless the room it comes back from is not in that view at all: it was reached some other way than its card.
    const id = from === null ? undefined : roomOf(from), card = id === undefined ? undefined : cardOf(id)
    return card !== undefined && (card.y + card.h + back.y <= c.top || card.y + back.y >= s.height - c.bottom) ? floorTo(card, back, f, s, c) : back
  }, [boxOf, cardOf])

  /* ── Drawing: one write per layer per frame ────────────────────────────── */

  /** The flight under way, and whether it goes inwards. Whatever takes the camera from it must see to it that something still lands. */
  const flying = useRef<{ inward: boolean } | null>(null)
  const hand = useRef<Hand | null>(null)
  const paint = useCallback((view: Viewport): void => {
    const { mounted: m, place: at, aim: to, size: s } = now.current
    const deepest = to !== null && levelOf(to) > levelOf(at) ? to : m.inner[0] ?? m.rooms[0] ?? at
    const draw = (p: Place, depth: number): void => {
      const el = layers.current.get(keyOf(p))
      if (el === undefined) return
      const drawn = drawnAt(boxOf(p), view)
      const off = drawn !== null && (drawn.x > s.width || drawn.y > s.height || drawn.x + s.width * drawn.scale < 0 || drawn.y + s.height * drawn.scale < 0)
      const shown = off && p.level !== 'floor' ? 0 : shownAt(levelOf(p), depth)
      el.style.transform = drawn === null ? 'none' : `translate(${drawn.x}px, ${drawn.y}px) scale(${drawn.scale})`
      // Kept in the page and out of the picture: it is drawn and measured before it is reached. M1279. Drawn for good: what is
      // hidden has no pixels, and the graphics card then made a window full of them in the middle of the movement that needed them.
      el.style.opacity = shown > 0.995 ? '1' : String(shown < 0.01 ? UNSEEN : shown)
      el.toggleAttribute('data-unseen', shown < 0.01)
      // What is not to be seen must not keep the keyboard: a key pressed now would go to it.
      if (shown < 0.01 && el.contains(document.activeElement)) host.current?.focus({ preventScroll: true })
      if (p.level === 'floor') return
      el.style.setProperty('--z-one-paper', paperAt(levelOf(p), depth).toFixed(3))
      // Its corners are the corners of what it grows out of, not those shrunk with it.
      const chain = chainOf(p)
      el.style.setProperty('--z-one-shrunk', (boxOf(p).s / (chain[chain.length - 2] ?? WORLD).s).toFixed(4))
      const card = p.level === 'room' ? layers.current.get('floor')?.querySelector<HTMLElement>(`[data-room-card="${CSS.escape(p.roomId)}"]`) : null
      card?.style.setProperty('--z-one-open', (off ? 0 : wordsAt(depth)).toFixed(3))
    }
    const depth = depthOf(view.scale, chainOf(deepest))
    draw({ level: 'floor' }, depth)
    for (const r of m.rooms) {
      const mine = m.inner.find((p) => roomOf(p) === roomOf(r))
      draw(r, depthOf(view.scale, chainOf(mine ?? r)))
    }
    for (const p of m.inner) draw(p, depthOf(view.scale, chainOf(p)))
    if (at.level === 'floor' && flying.current === null && hand.current === null && view.scale === 1) floorY.current = view.y
    ground.current?.setCamera(view)
  }, [boxOf, chainOf])
  useLayoutEffect(() => camera.subscribe(paint), [camera, paint])
  // A room that is gone from the page has given its card back: nothing else writes on it again.
  useLayoutEffect(() => {
    const open = new Set(mounted.rooms.map(roomOf))
    for (const card of layers.current.get('floor')?.querySelectorAll<HTMLElement>('[data-room-card]') ?? []) if (!open.has(card.dataset.roomCard)) card.style.removeProperty('--z-one-open')
  }, [mounted])
  // A layer that has just been mounted has been drawn nowhere yet.
  useLayoutEffect(() => { paint(camera.view()) }, [camera, paint, mounted, plan])

  /* ── Going there ───────────────────────────────────────────────────────── */

  const trip = useRef(0)
  /** The card or tile that had the keyboard last. */
  const lastSpot = useRef<Element | null>(null)
  /** What had the keyboard when a hand took hold, to give it back if nobody went anywhere. */
  const kept = useRef<{ el: HTMLElement; key: string } | null>(null)
  /** Where the last trip set out from: going back out, the keyboard returns to the thing that was opened. */
  const origin = useRef<Place | null>(null)
  /** The keyboard put back by the camera, not moved by a person: where the floor stands was settled before it. */
  const giving = useRef(false)
  /** What had the keyboard when the whole window lost it. The browser gives it back by itself, and the person may have scrolled since. */
  const away = useRef<EventTarget | null>(null)
  const give = useCallback((el: HTMLElement | undefined): void => {
    giving.current = true; el?.focus({ preventScroll: true }); giving.current = false
    // With another app in front the page hears no focus now. It hears it when the window is back.
    if (!document.hasFocus()) away.current = el ?? null
  }, [])
  const land = useCallback((): void => {
    const at = now.current.place
    flying.current = null
    setLeaving([]); setAim(null); setMoving(false)
    for (const k of [...inner.current.keys()]) if (k !== keyOf(at)) inner.current.delete(k)
    // The keyboard goes where the eye went, unless the person has put it somewhere since.
    const active = document.activeElement
    if (active !== null && active !== document.body && active !== host.current) return
    const layer = layers.current.get(keyOf(at)), came = origin.current
    const thing = came === null || levelOf(came) <= levelOf(at) ? undefined
      : at.level === 'floor' ? layer?.querySelector(`[data-room-card="${CSS.escape(roomOf(came) ?? '')}"]`)
        : came.level === 'screen' ? layer?.querySelector(`[data-screen-of="${CSS.escape(came.panelId)}"]`)
          : came.level === 'proof' ? layer?.querySelector(`[data-proof-of="${CSS.escape(came.itemId)}"]`) : undefined
    const spot = thing?.matches('button, a[href], [tabindex]') === true ? thing : thing?.querySelector('button, a[href], [tabindex]')
    give(spot instanceof HTMLElement ? spot : layer)
  }, [give])
  const fly = useCallback((to: Place, from: Place | null): void => {
    const mine = ++trip.current
    if (from !== null) origin.current = from
    // Settling back after a nudge is not a way in: a push then is a new one, and chooses for itself.
    flying.current = { inward: levelOf(to) > 0 && homeFor(to, from).scale > camera.view().scale * MEANT }
    const hop = (target: Viewport): Promise<boolean> => {
      const start = camera.view(), about = pivotOf(start, target)
      return camera.flyTo(target, { ms: flightMs(start, target), ...(about === undefined ? {} : { about }) })
    }
    void (async () => {
      if (isStill()) {
        // Reduce Motion: no journey. The place changes at once and fades in.
        await hop(homeFor(to, from))
        layers.current.get(keyOf(to))?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: 'ease-out' })
      } else {
        // From deep in one room to deep in another there is nothing to see on the straight line: go out and in again.
        const far = from !== null && roomOf(from) !== undefined && roomOf(to) !== undefined && roomOf(from) !== roomOf(to) && (levelOf(from) === 2 || levelOf(to) === 2)
        if (far && !(await hop(homeFor({ level: 'floor' })))) return
        if (mine !== trip.current || !(await hop(homeFor(to, from)))) return
      }
      if (mine === trip.current) land()
    })()
  }, [camera, homeFor, land])

  // After the levels have heard that they are at rest: a terminal is put back only then.
  useEffect(() => {
    if (moving) return
    const had = kept.current, has = document.activeElement
    kept.current = null
    if (had !== null && had.key === keyOf(now.current.place) && had.el.isConnected && (has === null || has === document.body || has === host.current || has === layers.current.get(had.key))) give(had.el)
  }, [moving, give])

  const was = useRef<{ place: Place; size: Size; plan: FloorPlan; roomIds: readonly string[] } | null>(null)
  useLayoutEffect(() => {
    const before = was.current
    was.current = { place, size, plan, roomIds }
    // Another workspace's floor starts at its top.
    if (before !== null && before.roomIds !== roomIds && !before.roomIds.some((id) => roomIds.includes(id))) floorY.current = 0
    // Somebody has said where to go, by a key, a press or the lead: a hand that was pushing has no more say. Left to
    // settle, it took the person back the other way a moment later.
    const pushed = hand.current, to = now.current.aim
    if (pushed?.timer != null) clearTimeout(pushed.timer)
    hand.current = null
    // What it was pushing towards may be on screen: it stays until the flight is over.
    if (to !== null && !samePlace(to, place)) { now.current.aim = null; setAim(null); setLeaving((l) => [...l.filter((p) => !samePlace(p, to)), to]) }
    if (before !== null && !samePlace(before.place, place)) {
      // Measured before it moves, and only on the way in: on the way out the camera stands on the old answer.
      if (levelOf(place) === 2 && levelOf(before.place) < 2) measure(place)
      // Focus was in a level that is being left, and a key pressed on the way must still reach the window.
      if (host.current?.contains(document.activeElement) === true || document.activeElement === document.body) host.current?.focus({ preventScroll: true })
      fly(place, before.place)
      return
    }
    inner.current.clear()
    // A room came or went during a flight: it goes on from where it is, to where its card is now.
    if (before !== null && before.size === size && (flying.current !== null || pushed !== null)) { setMoving(true); fly(place, null); return }
    // The window changed size, or the cards moved at rest: the camera is put back over the same place.
    trip.current += 1
    camera.place(homeFor(place))
    paint(camera.view())
    land()
  }, [place, size, plan, roomIds, camera, fly, homeFor, land, measure, paint])

  useLayoutEffect(() => {
    const el = host.current
    if (el === null) return undefined
    const read = (): void => { setSize((s) => (s.width === el.clientWidth && s.height === el.clientHeight ? s : { width: el.clientWidth, height: el.clientHeight })) }
    read()
    camera.attach({ size: () => now.current.size, still: isStill })
    const seen = new ResizeObserver(read)
    seen.observe(el)
    return () => { seen.disconnect() }
  }, [camera])

  /* ── Hands ─────────────────────────────────────────────────────────────── */

  const settle = useCallback((): void => {
    const h = hand.current
    if (h === null || h.held) return
    hand.current = null
    const { place: at, aim: to, plan: f, size: s, roomIds: ids } = now.current
    const view = camera.view()
    const target = to ?? at
    let dest: Place = at
    const level = restingLevel(levelOf(at), h.began, view, chainOf(levelOf(target) > levelOf(at) ? target : at))
    if (level === 0) dest = { level: 'floor' }
    else if (level === 1) dest = { level: 'room', roomId: roomOf(target) ?? roomOf(at) ?? '' }
    else dest = target
    if (level === 1 && levelOf(at) === 1 && samePlace(dest, at)) {
      // Slid sideways out of a room: into the one that is now in the middle.
      const mid = { x: (s.width / 2 - view.x) / view.scale, y: (s.height / 2 - view.y) / view.scale }
      const near = nearestTo(ids.map((id, i) => ({ id, rect: f.cards[i] as ScreenRect })), mid)
      if (near !== undefined && Math.hypot(h.slid.x, h.slid.y) > s.width * 0.3) dest = { level: 'room', roomId: near.id }
    }
    if (samePlace(dest, at)) fly(at, null)
    else now.current.go(dest)
  }, [camera, chainOf, fly])
  const touch = useCallback((held = false): void => {
    if (hand.current === null) {
      trip.current += 1
      // Pushed on during a flight inwards, it goes where that flight was going and not past it.
      hand.current = { began: camera.view().scale, slid: { x: 0, y: 0 }, timer: null, held, aimed: flying.current?.inward === true }
      flying.current = null
      const at = now.current.place, has = document.activeElement
      if (has instanceof HTMLElement && has !== layers.current.get(keyOf(at)) && layers.current.get(keyOf(at))?.contains(has) === true) kept.current = { el: has, key: keyOf(at) }
      // What was drawn ahead for a pointer or the keyboard is not what this hand chose.
      now.current.aim = null; setAim(null)
      setMoving(true)
    }
    const h = hand.current
    h.held = held
    if (h.timer !== null) clearTimeout(h.timer)
    h.timer = held ? null : setTimeout(settle, REST_MS)
  }, [camera, settle])

  const slide = useCallback((dx: number, dy: number, held = false): void => {
    // From a screen or a proof there is nothing beside it to slide to.
    if (levelOf(now.current.place) === 2 && hand.current === null && flying.current === null) return
    touch(held)
    const h = hand.current
    if (h !== null) h.slid = { x: h.slid.x + dx, y: h.slid.y + dy }
    camera.move((v) => panBy(v, dx, dy))
    const { place: at, plan: f, size: s, roomIds: ids, mounted: m } = now.current
    // A floor dragged up or down stays there.
    if (at.level === 'floor' && camera.view().scale === 1) floorY.current = floorHome(camera.view(), f, s).y
    const far = h === null ? 0 : Math.hypot(h.slid.x, h.slid.y)
    if (h === null || at.level !== 'room' || far < 8) return
    // The room that is coming in at the far edge is drawn before it is there. The hand's own way says which.
    const view = camera.view(), ahead = { x: s.width * (0.5 - (h.slid.x / far) * 0.75), y: s.height * (0.5 - (h.slid.y / far) * 0.75) }
    const next = nearestTo(ids.map((id, i) => ({ id, rect: f.cards[i] as ScreenRect })), { x: (ahead.x - view.x) / view.scale, y: (ahead.y - view.y) / view.scale })
    if (next !== undefined && next.id !== at.roomId && !m.rooms.some((r) => roomOf(r) === next.id)) setLeaving((l) => (l.some((p) => roomOf(p) === next.id) ? l : [...l, { level: 'room', roomId: next.id }]))
  }, [camera, touch])

  /** What zooming in here would go to. */
  const aimAt = useCallback((p: Point): Place | null => {
    const { place: at, plan: f, roomIds: ids } = now.current
    const view = camera.view()
    if (levelOf(at) === 0) {
      const near = nearestTo(ids.map((id, i) => ({ id, rect: f.cards[i] as ScreenRect })), { x: (p.x - view.x) / view.scale, y: (p.y - view.y) / view.scale })
      return near === undefined ? null : { level: 'room', roomId: near.id }
    }
    const roomId = roomOf(at)
    if (levelOf(at) !== 1 || roomId === undefined) return null
    const box = host.current?.getBoundingClientRect(), layer = layers.current.get(keyOf(at))
    if (box === undefined || layer === undefined) return null
    const things = [...layer.querySelectorAll(THINGS)].map((el) => { const r = el.getBoundingClientRect(); return { el, rect: { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height } } })
    const near = nearestTo(things, p)
    return near === undefined ? null : placeAt(near.el, roomId)
  }, [camera])
  /** A push at the last level that has not yet meant anything. */
  const faint = useRef({ factor: 1, at: 0 })
  const zoomBy = useCallback((p: Point, factor: number): void => {
    // At the last level a small pinch moves nothing. To move is to be in flight, and in flight a terminal the
    // person has taken over is put away, and what they type next went nowhere.
    if (levelOf(now.current.place) === 2 && hand.current === null && flying.current === null) {
      const f = faint.current, time = performance.now()
      f.factor = Math.min(1, (time - f.at > REST_MS ? 1 : f.factor) * factor); f.at = time
      if (f.factor * MEANT > 1) return
      factor = f.factor; f.factor = 1
    }
    touch()
    const at = now.current.place
    // Chosen at the start of a push and kept: what it grows towards must not change under the hand. Always chosen
    // again by the hand: what is drawn ahead may be the room that has the keyboard, and the pointer is over another.
    if (factor > 1 && hand.current?.aimed === false) {
      hand.current.aimed = true
      const to = aimAt(p)
      if (to !== null && levelOf(to) === 2) measure(to)
      now.current.aim = to; setAim(to)
    }
    const chain = chainOf(now.current.aim ?? at), deepest = chain[chain.length - 1] as Box
    camera.move((v) => zoomAt(v, p, factor, { min: 0.75, max: 1.25 / deepest.s }))
  }, [aimAt, camera, chainOf, measure, touch])

  useEffect(() => {
    const el = host.current
    if (el === null) return undefined
    // M1279. Where the stage lies is not read again under way: a read makes the browser work out the frame that was just written, and then it does it again.
    const underWay = (): boolean => hand.current !== null || flying.current !== null
    let corner: Point | null = null
    const at = (e: MouseEvent): Point => {
      if (corner === null || !underWay()) { const b = el.getBoundingClientRect(); corner = { x: b.left, y: b.top } }
      return { x: e.clientX - corner.x, y: e.clientY - corner.y }
    }
    const layerNow = (): Element | null => layers.current.get(keyOf(now.current.place)) ?? null
    const dropped = wheelRun(REST_MS), leans = wheelLeans(REST_MS)
    const onWheel = (e: WheelEvent): void => {
      const target = e.target instanceof Element ? e.target : el
      const { place: here, plan: f, size: s } = now.current
      const chord = e.ctrlKey || e.metaKey, tall = here.level === 'floor' && hand.current === null && f.height > s.height + 1
      // What a push set out to do it goes on doing, whatever comes under the pointer.
      const scrolls = !chord && hand.current === null && scrollsUnder(target, layerNow(), Math.abs(e.deltaY) >= Math.abs(e.deltaX))
      const means = wheelMeans(e, { scrolls, tall: tall && flying.current === null })
      const drop = !chord && dropped(e.timeStamp, scrolls || tall, keyOf(here))
      if (!chord && !tall) {
        const down = Math.abs(e.deltaY) >= Math.abs(e.deltaX)
        const onList = means.do === 'zoom' && hand.current === null && scrollsUnder(target, layerNow(), !down)
        const more = leans(e.timeStamp, means, onList)
        // Over a list a wheel that goes more sideways than down, and not enough to be a swipe, is a poor scroll and no zoom.
        if (more === null || (onList && !down)) return
        if (means.do === 'pan') means.dx += more
      }
      if (means.do === 'leave') return
      // Before the page scrolls or Chromium zooms it, and before a terminal hears a pinch as a scroll.
      e.preventDefault(); e.stopPropagation()
      // Scrolling on as a tall floor comes back is meant to scroll it. Read as a zoom it opened a room.
      if (drop || (!chord && tall && flying.current !== null)) return
      if (means.do === 'zoom') { zoomBy(at(e), means.factor); return }
      if (here.level === 'floor' && hand.current === null && flying.current === null) { camera.move((v) => floorHome(panBy(v, 0, means.dy), f, s)); return }
      slide(means.dx, means.dy)
    }
    let press: { x: number; y: number; slid: boolean; id: number } | null = null
    const onDown = (e: PointerEvent): void => {
      const target = e.target instanceof Element ? e.target : el
      if (e.button !== 0 && e.button !== 1) return
      if (levelOf(now.current.place) === 2 && flying.current === null) return
      if (e.button === 0 && !maySlide(target, now.current.place.level === 'floor')) return
      press = { x: e.clientX, y: e.clientY, slid: false, id: e.pointerId }
    }
    const onMove = (e: PointerEvent): void => {
      if (press === null || e.pointerId !== press.id) return
      const dx = e.clientX - press.x, dy = e.clientY - press.y
      if (!press.slid) {
        if (Math.hypot(dx, dy) < 6) return
        press.slid = true
        el.setPointerCapture(e.pointerId)
        el.dataset.sliding = ''
      }
      press.x = e.clientX; press.y = e.clientY
      slide(dx, dy, true)
    }
    const onUp = (e: PointerEvent): void => {
      if (press === null || e.pointerId !== press.id) return
      const slid = press.slid
      press = null
      delete el.dataset.sliding
      if (!slid) return
      // The press that ends a slide is not a press on the card it ended over.
      el.addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation() }, { capture: true, once: true })
      setTimeout(() => { el.dispatchEvent(new MouseEvent('click')) }, 0)
      if (hand.current !== null) { hand.current.held = false; settle() }
    }
    el.addEventListener('wheel', onWheel, { passive: false, capture: true })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('wheel', onWheel, { capture: true })
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      if (hand.current?.timer != null) clearTimeout(hand.current.timer)
      camera.interrupt()
    }
  }, [camera, settle, slide, zoomBy])

  // A room somebody points at or tabs to is drawn before they ask for it, and let go of if they do not: it is not to be seen,
  // and everybody in it is drawn again at every word they write. The keyboard is left on a card each time you step
  // back to the floor, so without an end that was every room you had been in last, for as long as you stayed here.
  const hinting = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hint = useCallback((roomId: string | null): void => {
    if (hinting.current !== null) clearTimeout(hinting.current)
    const idle = (): boolean => hand.current === null && flying.current === null && now.current.place.level === 'floor'
    const letGo = (): void => { hinting.current = setTimeout(() => { hinting.current = null; if (idle()) setAim(null) }, HINT_KEPT_MS) }
    hinting.current = null
    if (now.current.place.level !== 'floor') return
    if (roomId === null) { if (now.current.aim !== null) letGo(); return }
    hinting.current = setTimeout(() => { hinting.current = null; if (idle()) { setAim({ level: 'room', roomId }); letGo() } }, HINT_MS)
  }, [])
  useEffect(() => () => { if (hinting.current !== null) clearTimeout(hinting.current) }, [])

  // Reduce Motion asked for in the middle of a flight stops that one too.
  const still = useStill()
  useEffect(() => { if (still && flying.current !== null) fly(now.current.place, null) }, [still, fly])

  useImperativeHandle(ref, () => ({
    step: (inward) => {
      const { place: at, size: s } = now.current
      if (!inward) { if (at.level === 'floor') return false; now.current.go(at.level === 'room' ? { level: 'floor' } : { level: 'room', roomId: at.roomId }); return true }
      // Pressing a button takes the keyboard to the button: then it is what had it last.
      const has = document.activeElement
      const active = has !== null && host.current?.contains(has) === true ? has : lastSpot.current?.isConnected === true ? lastSpot.current : null
      const card = active?.closest('[data-room-card]')?.getAttribute('data-room-card')
      if (at.level === 'floor' && card != null) { now.current.go({ level: 'room', roomId: card }); return true }
      const thing = active?.closest(THINGS)
      if (at.level === 'room' && thing != null) { now.current.go(placeAt(thing, at.roomId)); return true }
      const to = aimAt({ x: s.width / 2, y: s.height / 2 })
      if (to !== null) now.current.go(to)
      return to !== null
    }
  }), [aimAt])

  const lights = useMemo(() => lightsOf(plan), [lightsOf, plan])
  const layer = (p: Place, children: ReactNode): JSX.Element => {
    const here = samePlace(p, place)
    return (
      <div
        key={keyOf(p)} className="one-layer" data-one-level={p.level} data-here={here || undefined} tabIndex={-1} role="region" aria-label={nameOf(p)}
        // A level you are not at takes no focus and is not read out, drawn or not.
        inert={!here} ref={(el) => { if (el === null) layers.current.delete(keyOf(p)); else layers.current.set(keyOf(p), el) }}
      >
        {children}
      </div>
    )
  }
  return (
    <div ref={host} className="one-stage" tabIndex={-1} data-moving={moving || undefined}
      onBlur={(e) => { away.current = document.activeElement === e.target ? e.target : null }}
      onFocus={(e) => {
        const back = away.current === e.target
        away.current = null
        lastSpot.current = e.target.closest(`[data-room-card], ${THINGS}`)
        // Along the floor with the keyboard: the card that has it is brought into the clear.
        const id = e.target.closest('[data-room-card]')?.getAttribute('data-room-card')
        const card = id == null ? undefined : cardOf(id)
        if (giving.current || back || card === undefined || place.level !== 'floor' || hand.current !== null || flying.current !== null || !e.target.matches(':focus-visible')) return
        const to = floorTo(card, camera.view(), plan, size, clear)
        // Already in view: but the scroll to the card before it may still be under way, and would carry this one off.
        if (Math.abs(to.y - camera.view().y) <= 1) camera.interrupt()
        else void camera.flyTo(to, { ms: 260 })
      }}>
      <Ground ref={ground} lights={lights} />
      {layer({ level: 'floor' }, floor(plan, place.level === 'floor' && !moving, hint))}
      {mounted.rooms.map((p) => layer(p, part(p, samePlace(p, place) && !moving)))}
      {mounted.inner.map((p) => layer(p, part(p, samePlace(p, place) && !moving)))}
    </div>
  )
}
