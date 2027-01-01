import type { Point, ScreenRect, Size, Viewport } from '@renderer/canvas/viewport'

/**
 * M1102. WHERE EACH LEVEL IS, so that one camera can move between them.
 *
 * Every level is drawn in a box of the window's own size. The floor's box is the
 * world. A room's box sits on the floor where its card is, shrunk to the card's
 * width; a screen's box sits in the room where its tile is, shrunk to that; a
 * proof's where its card is. So the box a level is drawn in NEVER changes size,
 * no terminal is refitted by a flight, and at rest the camera and the level's own
 * place cancel out: what you look at is drawn at exactly its true size.
 *
 * Pure: `verify-one-floor.cjs` runs it in plain node.
 */

/** A box of the window's size, placed in the world: `s` is how much it is shrunk. */
export interface Box { x: number; y: number; s: number }

export const WORLD: Box = { x: 0, y: 0, s: 1 }

/** The box a level gets inside its parent, over the thing it belongs to. */
export function boxOver(thing: ScreenRect, stage: Size, parent: Box = WORLD): Box {
  // By width: the top edges meet, and what is longer than the thing grows out of its lower edge.
  const s = Math.max(thing.w, 1) / stage.width
  return { x: parent.x + thing.x * parent.s, y: parent.y + thing.y * parent.s, s: parent.s * s }
}

/** Where the camera rests to look at a box: exactly over it. */
export function homeOf(box: Box): Viewport {
  return { x: -box.x / box.s, y: -box.y / box.s, scale: 1 / box.s }
}

/** Where a box is drawn on screen for a camera, or null when it is exactly true size: then nothing is transformed and text is not resampled. */
export function drawnAt(box: Box, view: Viewport): Viewport | null {
  const at = { x: box.x * view.scale + view.x, y: box.y * view.scale + view.y, scale: box.s * view.scale }
  return Math.abs(at.x) < 0.01 && Math.abs(at.y) < 0.01 && Math.abs(at.scale - 1) < 1e-5 ? null : at
}

/** How far in the camera is, along a chain of boxes from the floor inwards: 0 on the floor, 1 at the next, 2 at the one after. */
export function depthOf(scale: number, chain: readonly Box[]): number {
  const homes = chain.map((b) => 1 / b.s)
  if (homes.length < 2 || scale <= (homes[0] as number)) return 0
  for (let i = 1; i < homes.length; i += 1) {
    const from = homes[i - 1] as number, to = homes[i] as number
    if (scale < to) return i - 1 + Math.log(scale / from) / Math.log(to / from)
  }
  return homes.length - 1
}

const ramp = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/**
 * How much of level `i` shows. The next level is solid before the one it grows
 * out of starts to go, so at no depth is there a blank.
 */
export function shownAt(i: number, depth: number): number {
  const inward = i === 0 ? 1 : ramp(i - 0.75, i - 0.35, depth)
  const outward = 1 - ramp(i + 0.65, i + 0.95, depth)
  return Math.min(inward, outward)
}

/** The paper under a level on its way in: whole while it is small, gone when it fills the window. */
export const paperAt = (i: number, depth: number): number => (i === 0 ? 0 : 1 - ramp(i - 0.4, i - 0.02, depth))

/** How far a card's own words have gone as its room opens. Ahead of the room's coming, or the two are read through each other. */
export const wordsAt = (depth: number): number => ramp(0.08, 0.4, depth)

/**
 * Both of those fade a part of a layer, not a layer, and the browser draws the part again for every new value: the
 * paper is as large as the window. So they go in steps. (Each on a layer of its own was worse: see build log m1279.)
 */
export const inSteps = (v: number): string => String(Math.round(v * 8) / 8)

/** A gesture that changed the scale by this much meant to change level. */
export const MEANT = 1.1

/**
 * Which level a hand that has let go should come to rest at. The way it was going wins over
 * what is nearest: a clear push goes one level in even when it stopped short, and a small one goes back.
 */
export function restingLevel(from: number, began: number, view: Viewport, chain: readonly Box[]): number {
  const last = chain.length - 1
  const ratio = view.scale / began
  const near = Math.round(depthOf(view.scale, chain))
  if (ratio > MEANT) return Math.min(last, Math.max(near, from + 1))
  if (ratio < 1 / MEANT) return Math.max(0, Math.min(near, from - 1))
  return Math.min(last, from)
}

/** The thing at a point, or the nearest to it: zooming beside a card still goes to that card. */
export function nearestTo<T extends { rect: ScreenRect }>(things: readonly T[], p: Point): T | undefined {
  let best: T | undefined, d = Infinity
  for (const t of things) {
    const dx = Math.max(t.rect.x - p.x, 0, p.x - t.rect.x - t.rect.w), dy = Math.max(t.rect.y - p.y, 0, p.y - t.rect.y - t.rect.h)
    const far = Math.hypot(dx, dy)
    if (far < d) { d = far; best = t }
  }
  return best
}

/* ── The floor's own layout ──────────────────────────────────────────────── */

export interface FloorPlan { cards: ScreenRect[]; columns: number; /** Taller than the window when there are many rooms. */ height: number }

/** Kept clear on the floor: the headline above, the prompt bar below. */
export interface Clear { top: number; bottom: number }

const GAP = 24
const SIDE = 44
/** A card narrower or shorter than this cannot say what it has to. */
const MIN_W = 300
const MIN_H = 212
const MAX_COLUMNS = 4

export function planFloor(count: number, stage: Size, clear: Clear): FloorPlan {
  if (count === 0) return { cards: [], columns: 1, height: stage.height }
  const room = Math.max(stage.width - SIDE * 2, MIN_W)
  const fits = Math.max(1, Math.min(MAX_COLUMNS, Math.floor((room + GAP) / (MIN_W + GAP))))
  // As square as the window allows: three rooms are a row, four are two and two, six are three and three.
  const columns = Math.min(fits, count, count <= 3 ? count : Math.ceil(Math.sqrt(count * 1.4)))
  const rows = Math.ceil(count / columns)
  // One room alone does not fill the wall.
  const w = Math.min((room - GAP * (columns - 1)) / columns, 560)
  const free = stage.height - clear.top - clear.bottom
  const h = Math.min(Math.max((free - GAP * (rows - 1)) / rows, MIN_H), w * 0.9)
  // A floor with room to spare sits a little lower, not hung from the headline.
  const top = clear.top + Math.min(72, Math.max(0, (free - rows * (h + GAP) + GAP) / 2))
  const left = (stage.width - (w * columns + GAP * (columns - 1))) / 2
  const cards = Array.from({ length: count }, (_, i): ScreenRect => ({
    x: left + (i % columns) * (w + GAP), y: top + Math.floor(i / columns) * (h + GAP), w, h
  }))
  return { cards, columns, height: Math.max(stage.height, clear.top + rows * (h + GAP) - GAP + clear.bottom) }
}

/** The floor at rest, scrolled as far as it is but never past an end. */
export function floorHome(view: Viewport, plan: FloorPlan, stage: Size): Viewport {
  const y = view.scale === 1 ? view.y : 0
  return { x: 0, y: Math.min(0, Math.max(stage.height - plan.height, y)), scale: 1 }
}

/** Scroll the floor just enough that a card is in the clear. */
export function floorTo(card: ScreenRect, view: Viewport, plan: FloorPlan, stage: Size, clear: Clear): Viewport {
  const y = Math.max(clear.top - card.y, Math.min(stage.height - clear.bottom - card.y - card.h, view.y))
  return floorHome({ x: 0, y: card.h > stage.height - clear.top - clear.bottom ? clear.top - card.y : y, scale: 1 }, plan, stage)
}

/** Which card an arrow key goes to, or the same one at an edge. */
export function stepFrom(i: number, key: string, count: number, columns: number): number {
  const to = key === 'ArrowLeft' ? i - 1 : key === 'ArrowRight' ? i + 1 : key === 'ArrowUp' ? i - columns : key === 'ArrowDown' ? i + columns
    : key === 'Home' ? 0 : key === 'End' ? count - 1 : i
  // Down from the row above a short last one lands on its last card.
  if (key === 'ArrowDown' && to >= count) return Math.floor(i / columns) < Math.floor((count - 1) / columns) ? count - 1 : i
  return to < 0 || to >= count ? i : to
}

/**
 * The one screen point that shows the same place before and after. Turned about it a flight is a pure
 * zoom: the thing grows straight out of where it is instead of swinging past the edge on the way.
 * Undefined when the scale hardly changes, which is a slide and has no such point.
 */
export function pivotOf(from: Viewport, to: Viewport): Point | undefined {
  if (Math.abs(Math.log(to.scale / from.scale)) < 0.02) return undefined
  const d = to.scale - from.scale
  return { x: (from.x * to.scale - to.x * from.scale) / d, y: (from.y * to.scale - to.y * from.scale) / d }
}

export function flightMs(from: Viewport, to: Viewport): number {
  return Math.round(Math.min(1050, 420 + Math.abs(Math.log(to.scale / from.scale)) * 280))
}
