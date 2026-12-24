/**
 * M1310. What the window and main say to each other about phones
 * (`main/phone-view.ts`). The door is off until a person turns it on here, and
 * no `tc` verb, workflow node, setting or imported file can: letting another
 * device in is a person's own act, at the Mac.
 *
 * Types and limits only; pure.
 */

/** One phone at a time gets a code, and this many may be paired in all. */
export const PHONES_MAX = 5
/** A code is for a phone in your hand now. */
export const PAIR_TTL_MS = 2 * 60_000

export interface PairedPhone {
  id: string
  /** What the phone said it was, as one of a few fixed words: `iPhone`, `iPhone 2`. */
  name: string
  pairedAt: number
  /** The last time it asked for anything. */
  seenAt: number
}

export interface PhoneView {
  /** What the person asked for. */
  on: boolean
  /** Whether a phone can reach the door this moment. */
  open: boolean
  /** Why it is on and not open, or what is wrong with what was saved. A sentence for a person. */
  problem?: string
  /** The network it was turned on for, as a person knows it: `192.168.1.x`. */
  network?: string
  /** What a phone opens once it is paired: `https://alexs-mac.local:51234/`. */
  address?: string
  /** What the person puts on the phone first, and its fingerprint to compare. */
  certificate?: { host: string; fingerprint: string; expiresAt: number }
  phones: PairedPhone[]
  /** The code on show now. The secret is in the part of the link after `#`, which no browser sends to a server. */
  pairing?: { link: string; expiresAt: number }
}

export const PHONE_OFF: PhoneView = { on: false, open: false, phones: [] }

export type PhoneResult = { ok: true; view: PhoneView } | { ok: false; reason: string; view: PhoneView }

/**
 * - `turn-on`: for the network the Mac is on now. `turn-off` closes the door at once and forgets the code; paired phones stay.
 * - `pair`: a new code, in place of any other. `stop-pairing` takes it back.
 * - `remove`: that phone's key opens nothing from here on.
 * - `start-over`: a new certificate at a new port. Every phone is removed, because each must trust the new one.
 */
export type PhoneAct =
  | { act: 'turn-on' } | { act: 'turn-off' } | { act: 'pair' } | { act: 'stop-pairing' }
  | { act: 'remove'; id: string } | { act: 'start-over' }
  /** Hand the certificate to the Mac's own share menu (AirDrop is in it), or show the file. */
  | { act: 'certificate'; how: 'share' | 'show' }

/** Read from what crossed the bridge: anything else is null. */
export function readPhoneAct(raw: unknown): PhoneAct | null {
  const r = raw as { act?: unknown; id?: unknown; how?: unknown } | null
  switch (r?.act) {
    case 'turn-on': case 'turn-off': case 'pair': case 'stop-pairing': case 'start-over': return { act: r.act }
    case 'remove': return typeof r.id === 'string' ? { act: 'remove', id: r.id } : null
    case 'certificate': return r.how === 'share' || r.how === 'show' ? { act: 'certificate', how: r.how } : null
    default: return null
  }
}
