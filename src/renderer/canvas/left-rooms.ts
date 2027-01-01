/**
 * M1408. Somebody has just gone from their rooms to the canvas. What is said of
 * it depends on what is mounted next, and what waited there they have seen.
 */
let left: { said: boolean; seen: boolean } | null = null

export function leftRooms(): void { left = { said: false, seen: false } }
export function inRooms(): void { left = null }
/** True once for each time they left: say what becomes of the rooms. */
export function sayLeft(): boolean {
  if (left === null || left.said) return false
  left.said = true
  return true
}
/** Another workspace is open: what waits there they have not seen. */
export function otherRooms(): void { if (left !== null) left.seen = true }
/** True once for each time they left: what waits now is no news. */
export function takeSeen(): boolean {
  if (left === null || left.seen) return false
  left.seen = true
  return true
}
