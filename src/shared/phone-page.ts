/**
 * M1311. What the phone's page is told (`main/phone-verbs.ts`). Every string in
 * here has been scrubbed on the Mac. Types and lists only; pure.
 */
import type { DecideAct, DecideItem, DecideNo, DecideShort } from './decide'
import type { HandoverStage } from './rooms/types'

export interface PhoneTask {
  title: string
  /** `waiting`: nobody has had it yet. */
  stage: HandoverStage | 'waiting'
  /** An agent has it. Without one, what the stage is called is what comes next. */
  held: boolean
  /** Why it waits for the person, when it does. */
  waits?: string
}
export interface PhoneRoom {
  id: string
  name: string
  goal: string
  accepted: number
  /** What waits for the person first, then the rest in the plan's order. */
  tasks: PhoneTask[]
  /** It came from somebody else and nobody has looked it over on the Mac. */
  unread?: true
  stopped?: true
  /** Who is at work and what happened last, from the window. Absent when no window answered. */
  state?: string
}
export interface PhoneHome {
  /** The Mac's name, without `.local`. */
  mac: string
  /** Which page this Mac hands out now. Another one than yours: yours is old, so load again. */
  page: string
  rooms: PhoneRoom[]
  /** What waits for the person. Absent when no window could say, and then `closed` says why: the rooms are what was last saved. */
  items?: DecideItem[]
  closed?: string
}

export type PhoneShown = { ok: true; short: DecideShort; key: string } | { ok: false; no: DecideNo; reason: string }
export type PhoneAnswered = { ok: true; said: string } | { ok: false; no: DecideNo; reason: string }

/**
 * What a phone may answer. Only what gives nothing away if somebody else said it:
 * a no, and "not yet" with no words in it.
 *
 * The other three are built, on the page and here, and stay out until the
 * independent review of the third wave has passed the door: accepting merges
 * work, allowing runs a command, and words go to an agent. Moving a word from one list to the other is that
 * review's to do. "Accept anyway" is on neither, and never will be.
 */
export const PHONE_MAY: readonly DecideAct[] = ['send-back-plain', 'deny']
export const PHONE_MAY_LATER: readonly DecideAct[] = ['accept', 'send-back', 'allow']
/** The words the phone's own button wears. */
export const PLAIN_BUTTON = 'Send back, I’ll explain at the Mac'
export const PHONE_WORDS_MAX = 800
