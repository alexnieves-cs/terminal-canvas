import { LAYOUTS } from './layouts'

/**
 * M920. The watch movement's plan: how many seats the plate has, who sits
 * where, and how each wheel turns the next. Pure numbers — no DOM, no three —
 * so `verify:movement` proves the gears mesh in plain node.
 *
 * One seat is one agent: a balance (B) kept by an escape wheel (E), three
 * wheels in mesh (P), a mainspring barrel (BR), and a pinion on the last
 * wheel's arbor that drops onto a great wheel when the work is accepted.
 */
export type Pt = readonly [number, number]

export interface MovementSeat {
  /** Which of the two lower storeys the first wheel sits on; neighbours alternate so their wheels may overlap in plan. */
  f: 0 | 1
  /** Which great wheel it drives. */
  h: number
  B: Pt
  E: Pt
  P: readonly [Pt, Pt, Pt]
  BR: Pt
  /** The direction from the balance with the most open plate: where its cock is screwed down. */
  foot: number
}

export interface MovementLayout {
  n: number
  /** Everything about a seat scales by this. The great wheels and their pinions do not. */
  s: number
  /** Teeth on the pinion that meets a great wheel. */
  pin: 10 | 16
  /** From eight seats up the great wheels are two RINGS of this pitch radius, toothed inside and out. */
  ring?: number
  hubs: readonly Pt[]
  seats: readonly MovementSeat[]
}

/** The plate's size at the window's reference shape (18:11.33, a 1440×900 window's). A wider window gets a wider case around the same plate. */
export const PLATE_W = 21.6
export const PLATE_H = 13.6
/** Half the area a pivot may stand in. */
export const REACH: Pt = [10.15, 6.15]
export const GREAT_R = 1.9
export const GREAT_TEETH = 76
export const RING_BAND = 0.36
/** The great wheels' module: they do not scale with the seats. */
export const GREAT_M = 0.05
/** Tooth counts down one train. */
export const TRAIN = { escape: 10, w1: 40, p1: 12, w2: 44, p2: 14, w3: 48, barrel: 44 } as const
export const MAX_SEATS = LAYOUTS[LAYOUTS.length - 1]?.n ?? 0

/** The smallest plate that seats this many. More agents than the largest plate holds are listed, not drawn. */
export function layoutFor(agents: number): MovementLayout {
  return LAYOUTS.find((l) => l.n >= agents) ?? (LAYOUTS[LAYOUTS.length - 1] as MovementLayout)
}

function hash(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

/**
 * Who sits where: each agent, oldest first, takes the free seat its own hash
 * likes best. The same agents in the same workspace always make the same
 * movement, and one leaving frees one seat instead of shuffling the plate.
 * Ids past the plate's seats are left out of the map.
 */
export function seatAgents(workspaceId: string, ids: readonly string[], layout: MovementLayout = layoutFor(ids.length)): Map<string, number> {
  const free = new Set(layout.seats.map((_, i) => i))
  const out = new Map<string, number>()
  for (const id of ids) {
    let best = -1
    let score = -1
    for (const seat of free) {
      const v = hash(`${workspaceId}\u0000${id}\u0000${seat}`)
      if (v > score) { score = v; best = seat }
    }
    if (best === -1) break
    free.delete(best)
    out.set(id, best)
  }
  return out
}

export const bearing = (a: Pt, b: Pt): number => Math.atan2(b[1] - a[1], b[0] - a[0])

/** The driven wheel's angle when a wheel of `z1` teeth at angle `a` drives one of `z2` teeth in direction `dir`: tooth into gap. */
export function driven(a: number, z1: number, z2: number, dir: number): number {
  return dir + Math.PI + Math.PI / z2 - (z1 / z2) * (a - dir)
}

/** The same for a pinion INSIDE a toothed ring, which turns with it rather than against it. */
export function drivenInside(a: number, z1: number, z2: number, dir: number): number {
  return dir + Math.PI / z2 + (z1 / z2) * (a - dir)
}

export const ringTeeth = (layout: MovementLayout): { outer: number; inner: number } => {
  const r = layout.ring ?? GREAT_R
  return { outer: Math.round((2 * r) / GREAT_M), inner: Math.round((2 * (r - RING_BAND)) / GREAT_M) }
}

/** Escape wheel angle in, every wheel of the train out. */
export function trainAngles(seat: MovementSeat, escape: number): { w1: number; w2: number; w3: number; barrel: number } {
  const [p1, p2, p3] = seat.P
  const w1 = driven(escape, TRAIN.escape, TRAIN.w1, bearing(seat.E, p1))
  const w2 = driven(w1, TRAIN.p1, TRAIN.w2, bearing(p1, p2))
  const w3 = driven(w2, TRAIN.p2, TRAIN.w3, bearing(p2, p3))
  return { w1, w2, w3, barrel: driven(w1, TRAIN.p1, TRAIN.barrel, bearing(p1, seat.BR)) }
}

/** How far the escape wheel turns for one turn of the last wheel (signed): what a train engaged with a great wheel is driven by. */
export const ESCAPE_PER_LAST = -(TRAIN.w1 / TRAIN.escape) * (TRAIN.w2 / TRAIN.p1) * (TRAIN.w3 / TRAIN.p2)

const dist = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1])

/** True when the seat's last pinion meets its ring from the inside. */
export function insideRing(layout: MovementLayout, seat: MovementSeat): boolean {
  return layout.ring !== undefined && dist(seat.P[2], layout.hubs[seat.h] as Pt) < layout.ring - RING_BAND / 2
}

/** Great wheel `h`'s angle: two rings mesh with each other, so the second runs backwards. */
export function greatAngle(layout: MovementLayout, h: number, angle: number): number {
  if (h === 0) return angle
  const { outer } = ringTeeth(layout)
  return driven(angle, outer, outer, bearing(layout.hubs[0] as Pt, layout.hubs[h] as Pt))
}

/** The seat's pinion angle while it is down on its great wheel. */
export function pinionAngle(layout: MovementLayout, seat: MovementSeat, great: number): number {
  const hub = layout.hubs[seat.h] as Pt
  const a = greatAngle(layout, seat.h, great)
  const { outer, inner } = ringTeeth(layout)
  return insideRing(layout, seat)
    ? drivenInside(a, inner, layout.pin, bearing(hub, seat.P[2]))
    : driven(a, outer, layout.pin, bearing(hub, seat.P[2]))
}

/** Pitch radii at scale 1, as the drawing cuts them (`renderer/movement/parts.ts`): the wheel's module × teeth / 2. */
export const WHEEL = {
  escape: { r: 0.56 }, w1: { m: 0.055 }, w2: { m: 0.06 }, w3: { m: 0.06 }, barrel: { m: 0.06 }, escapePinion: { m: 0.055 }, pinion: { m: 0.06 }
} as const

/**
 * Everything wrong with a plate, in words. Empty is a plate that could be
 * built: every driven pair at its pitch distance, no two wheels on one storey
 * touching, no arbor through another wheel, no balance over a name.
 */
export function clashes(layout: MovementLayout): string[] {
  const out: string[] = []
  const { s, seats, hubs } = layout
  const near = (what: string, got: number, want: number): void => { if (Math.abs(got - want) > 0.006) out.push(`${what}: ${got.toFixed(3)} apart, meshes at ${want.toFixed(3)}`) }
  if (seats.length !== layout.n) out.push(`${seats.length} seats on a plate for ${layout.n}`)
  const r = { w1: 1.1 * s, w2: 1.32 * s, w3: 1.44 * s, barrel: 1.32 * s, escape: 0.56 * s, balance: 1.02 * s }
  const addendum = 0.92 * 0.06 * s
  const discs = seats.map((m) => [
    { level: m.f, at: m.P[0], r: r.w1 + addendum, i: 1 }, { level: 1 - m.f, at: m.P[1], r: r.w2 + addendum, i: 2 },
    { level: m.f, at: m.P[2], r: r.w3 + addendum, i: 3 }, { level: 2, at: m.BR, r: r.barrel + addendum, i: 4 }, { level: 2, at: m.E, r: r.escape, i: 5 }
  ])
  seats.forEach((m, a) => {
    const [p1, p2, p3] = m.P
    near(`seat ${a} escape→1`, dist(m.E, p1), ((TRAIN.escape + TRAIN.w1) * WHEEL.escapePinion.m * s) / 2)
    near(`seat ${a} 1→2`, dist(p1, p2), ((TRAIN.p1 + TRAIN.w2) * WHEEL.pinion.m * s) / 2)
    near(`seat ${a} 2→3`, dist(p2, p3), ((TRAIN.p2 + TRAIN.w3) * WHEEL.pinion.m * s) / 2)
    near(`seat ${a} 1→barrel`, dist(p1, m.BR), ((TRAIN.p1 + TRAIN.barrel) * WHEEL.pinion.m * s) / 2)
    const pinR = (layout.pin * GREAT_M) / 2
    const great = layout.ring ?? GREAT_R
    near(`seat ${a} 3→great`, dist(p3, hubs[m.h] as Pt), insideRing(layout, m) ? great - RING_BAND - pinR : great + pinR)
    for (const p of [m.B, m.E, ...m.P, m.BR]) if (Math.abs(p[0]) > REACH[0] || Math.abs(p[1]) > REACH[1]) out.push(`seat ${a} stands off the plate`)
    seats.forEach((o, b) => {
      if (b > a && dist(m.B, o.B) < 2 * r.balance) out.push(`balances ${a} and ${b} touch`)
      for (const d of discs[a] ?? []) {
        for (const e of discs[b] ?? []) {
          if (d.level !== e.level || (a === b && d.i >= e.i) || b < a) continue
          if (dist(d.at, e.at) < d.r + e.r) out.push(`seats ${a}/${b}: wheels ${d.i} and ${e.i} touch`)
        }
        // An arbor of 0.055s runs the full height, so it may stand in no other wheel.
        ;[m === o ? null : o.E, ...o.P, o.BR, o.B].forEach((p) => {
          if (p === null || dist(p, d.at) < 1e-6) return
          if (dist(p, d.at) < d.r + 0.055 * s) out.push(`seat ${b}'s arbor stands in seat ${a}'s wheel ${d.i}`)
        })
      }
    })
  })
  return out
}
