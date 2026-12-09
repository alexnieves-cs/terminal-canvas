/**
 * M705. Name pills that do not sit on each other. Pure: no three.js, no React, no DOM.
 *
 * Every robot wears a DOM pill (WorldCard) drawn at its head's projected point,
 * and a waiting robot's ask chip sits above it. From the Plan and Map tiers a
 * room of ten agents put three or four pills on top of each other, so a name
 * was half hidden behind the next robot's and the amber asks overlapped into
 * a smear (the `rd-world-room` and `rd-world-overview` goldens before M705).
 *
 * The rule: the pills that matter most stand, and a pill that would land on
 * one already standing folds to its dot. The order is the person's pick first,
 * then anyone waiting on a person, then a stopped agent, then the rest, and
 * inside a rank the robot nearer the camera wins, because it is drawn in front
 * and its pill is the one the eye reads as belonging to the closer robot. A
 * folded pill keeps its dot, so the state colour of every agent is still in the
 * room, and its name is still the tag's accessible label.
 *
 * A pill folded on the last pass must clear the boxes it hit by `HYSTERESIS_PX`
 * before it opens again, or two robots walking past each other would flicker
 * the pill open and shut at every pass.
 */

export interface TagBox {
  id: string
  /** The tag's anchor on screen, CSS pixels: the robot's crown. The pill is centred on x and sits above y. */
  x: number
  y: number
  /** The pill's width and the height of everything stacked over the crown (pill, and the ask chip when there is one). */
  w: number
  h: number
  /** Lower stands first. See `tagRank`. */
  rank: number
  /** Distance from the camera, world units. Nearer stands first inside a rank. */
  depth: number
  /**
   * More room the tag takes once it stands, relative to the anchor: the picked robot's full card,
   * which stands beside the pill. A pill under that card folds like a pill under a pill.
   */
  extra?: { dx: number; dy: number; w: number; h: number }
}

/** The gap the anchor leaves under the pill (`.world-pill { bottom: 6px }`). */
export const PILL_LIFT_PX = 6
/** Pills this close still read as two; closer, the second folds. */
export const PILL_GAP_PX = 2
/** How far a folded pill must clear before it opens again. */
export const HYSTERESIS_PX = 8
/** How often the pass runs, ms. A frame-rate pass would read layout sixty times a second for a change the eye takes in at a few hertz. */
export const DECLUTTER_MS = 120

/** The rank a tag stands in. */
export function tagRank(facts: { picked: boolean; focused: boolean; waiting: boolean; stopped: boolean }): number {
  if (facts.picked || facts.focused) return 0
  if (facts.waiting) return 1
  if (facts.stopped) return 2
  return 3
}

interface Rect { l: number; r: number; t: number; b: number }

function rectOf(box: TagBox, grow: number): Rect {
  const half = box.w / 2
  return { l: box.x - half - grow, r: box.x + half + grow, t: box.y - PILL_LIFT_PX - box.h - grow, b: box.y - PILL_LIFT_PX + grow }
}

function overlaps(a: Rect, b: Rect): boolean {
  return a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b
}

/**
 * The ids whose pills fold to a dot. `folded` is the last pass's answer, for
 * the hysteresis. A box with a non-finite coordinate (behind the camera) takes
 * no room and is not folded.
 */
export function declutter(boxes: readonly TagBox[], folded: ReadonlySet<string> = new Set()): Set<string> {
  const order = boxes
    .filter((box) => Number.isFinite(box.x) && Number.isFinite(box.y) && box.w > 0 && box.h > 0)
    .slice()
    .sort((a, b) => a.rank - b.rank || a.depth - b.depth || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const standing: Rect[] = []
  const out = new Set<string>()
  for (const box of order) {
    const grow = PILL_GAP_PX / 2 + (folded.has(box.id) ? HYSTERESIS_PX / 2 : 0)
    const rect = rectOf(box, grow)
    // Rank 0 is the person's pick: it always stands, whatever it lands on.
    if (box.rank > 0 && standing.some((other) => overlaps(rect, other))) {
      out.add(box.id)
      continue
    }
    standing.push(rectOf(box, PILL_GAP_PX / 2))
    if (box.extra !== undefined && box.extra.w > 0 && box.extra.h > 0) {
      const g = PILL_GAP_PX / 2
      standing.push({ l: box.x + box.extra.dx - g, r: box.x + box.extra.dx + box.extra.w + g, t: box.y + box.extra.dy - g, b: box.y + box.extra.dy + box.extra.h + g })
    }
  }
  return out
}
