/**
 * M712. The set pieces' pure halves: the sky's night by the person's clock,
 * the tournament arena, the cloud dock. `WorldSets.tsx` draws them; the facts
 * come from the context the canvas publishes (`stage`), never a bridge call
 * from the scene (`world.door.3`).
 */

const DUSK = 18
const DAWN = 6
const RAMP_H = 2

/** 0 by day, 1 by night, smoothly over two hours either side, by the local clock of `epochMs`. */
export function skyNight(epochMs: number): number {
  const d = new Date(epochMs)
  const h = d.getHours() + d.getMinutes() / 60
  const smooth = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t) }
  if (h >= DUSK + RAMP_H || h < DAWN) return 1
  if (h >= DUSK) return smooth((h - DUSK) / RAMP_H)
  if (h < DAWN + RAMP_H) return 1 - smooth((h - DAWN) / RAMP_H)
  return 0
}

export type Standing = 'running' | 'passed' | 'failed'

/** A tournament entrant's state in the arena's three words: still racing, through the check, or out. */
export function standingOf(state: string): Standing {
  if (state === 'checked' || state === 'claimed') return 'passed'
  if (state === 'stuck' || state === 'over-budget' || state === 'over-time' || state === 'stopped') return 'failed'
  return 'running'
}

export const ARENA_RADIUS = 5

/** One podium per entrant round a ring: the passing raised, the failed sunk. */
export function arenaLayout(entrants: readonly { id: string; status: Standing }[]): { id: string; x: number; y: number; z: number }[] {
  const n = Math.max(1, entrants.length)
  return entrants.map((e, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2
    return { id: e.id, x: Math.cos(a) * ARENA_RADIUS, y: e.status === 'passed' ? 1.2 : e.status === 'failed' ? -0.4 : 0.4, z: Math.sin(a) * ARENA_RADIUS }
  })
}

/** Cloud lanes dock above the room, a ring of ships at height, one per lane. */
export function dockLayout(count: number, radius: number): { x: number; y: number; z: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / Math.max(1, count)) * Math.PI * 2
    return { x: Math.cos(a) * radius, y: 7 + (i % 2) * 0.8, z: Math.sin(a) * radius }
  })
}
