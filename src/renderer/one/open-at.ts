import type { Place } from './contract'

/** M1408. Where the window opens when it was asked for from outside while the canvas was in front. Good for that one opening. */
let at: Place | null = null
export const openAt = (place: Place): void => { at = place }
export function takeOpenAt(): Place | null { const was = at; at = null; return was }
