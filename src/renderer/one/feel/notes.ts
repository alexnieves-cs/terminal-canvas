import type { MomentKind } from './moments'

/**
 * M1281. THE SOUNDS, as numbers: one small family on five notes that agree with each other, so that two in a row
 * are never wrong together. What breaks falls, what is put right climbs back over the same notes, and what
 * needs you is one soft bell. Handing over, hiring and lending are seen and not heard: with thirty agents they would never stop.
 */
export interface Note { /** Hz. */ at: number; /** Seconds from the start. */ after: number; /** Seconds until it has died away. */ rings: number; /** 0..1. */ loud: number; /** Seconds to its loudest: a struck note is at once, a bell that must not startle is not. */ soft: number }

const D4 = 293.66, E4 = 329.63, A4 = 440, B4 = 493.88, D5 = 587.33, E5 = 659.25, A5 = 880
const note = (at: number, after: number, rings: number, loud: number, soft = 0.006): Note => ({ at, after, rings, loud, soft })

export const NOTES: Partial<Record<MomentKind, readonly Note[]>> = {
  'needs-you': [note(A4, 0, 1.1, 0.5, 0.05), note(E5, 0.09, 1.0, 0.24, 0.06)],
  accepted: [note(D5, 0, 0.5, 0.42), note(A5, 0.1, 0.8, 0.36)],
  broken: [note(B4, 0, 0.28, 0.4), note(E4, 0.11, 0.45, 0.4)],
  fixed: [note(E4, 0, 0.26, 0.34), note(B4, 0.11, 0.45, 0.34)],
  read: [note(E5, 0, 0.55, 0.3)],
  failed: [note(D4, 0, 0.8, 0.55, 0.012), note(D4 * 0.5, 0, 0.8, 0.4, 0.012)]
}
/** The whole family, against full scale. */
export const LOUDNESS = 0.16

/** Quiet news waits this long after the last sound. What needs you, what failed and what was accepted do not. */
export const APART_MS = 5_000
const ALWAYS: readonly MomentKind[] = ['needs-you', 'failed', 'accepted']

export type SoundWhen = 'off' | 'behind' | 'on'
/** Those three are told once, so one that comes on the heels of another sound is put off and not left out. */
const HEELS_MS = 900
/** Null is silence. `after`: how long to wait first. `focused`: the person is in this window. */
export function heard(kind: MomentKind, when: SoundWhen, focused: boolean, sinceLast: number): { notes: readonly Note[]; after: number } | null {
  const notes = NOTES[kind]
  if (notes === undefined || when === 'off' || (when === 'behind' && focused)) return null
  if (ALWAYS.includes(kind)) return { notes, after: Math.max(0, HEELS_MS - sinceLast) }
  return sinceLast < APART_MS ? null : { notes, after: 0 }
}
