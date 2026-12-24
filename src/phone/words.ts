import type { Mark } from '@renderer/eight'
import type { DecideItem } from '@shared/decide'
import type { PhoneRoom, PhoneTask } from '@shared/phone-page'

/** M1311. What the page says, apart from how it looks. Pure. */
export const STAGE: Record<PhoneTask['stage'], { word: string; mark: Mark; next?: string }> = {
  waiting: { word: 'Not started', mark: 'idle' },
  building: { word: 'Being built', mark: 'build', next: 'Waits for an agent to build it' }, breaking: { word: 'Another agent is trying to break it', mark: 'check', next: 'Built. Waits for another agent to try to break it' },
  fixing: { word: 'Being fixed', mark: 'build', next: 'Broken. Waits for an agent to fix it' }, reading: { word: 'Being read by a third agent', mark: 'check', next: 'Nobody broke it. Waits for a third agent to read it' },
  deciding: { word: 'Finished', mark: 'need' }, accepted: { word: 'Accepted', mark: 'done' }, dropped: { word: 'Dropped', mark: 'idle' }
}
export const taskLine = (t: PhoneTask): string => t.waits ?? (t.held ? undefined : STAGE[t.stage].next) ?? STAGE[t.stage].word
export const taskMark = (t: PhoneTask): Mark => (t.waits !== undefined ? 'need' : STAGE[t.stage].mark)

export const things = (n: number): string => (n === 1 ? '1 thing waits for you' : `${n} things wait for you`)

export function roomLine(r: PhoneRoom): string {
  if (r.unread) return 'Came from somebody else. Look it over on the Mac first.'
  const done = r.tasks.length === 0 ? 'Nothing planned yet' : `${r.accepted} of ${r.tasks.length} accepted`
  return r.stopped ? `Stopped. ${done}` : done
}

/** `at`, said from `now`. Never in the future: two clocks are not one. */
export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000))
  if (s < 60) return 'less than a minute ago'
  const m = Math.floor(s / 60)
  if (m < 60) return m === 1 ? '1 minute ago' : `${m} minutes ago`
  const h = Math.floor(m / 60)
  return h === 1 ? '1 hour ago' : h < 24 ? `${h} hours ago` : 'more than a day ago'
}

export const PAIR_WRONG: Record<string, string> = {
  code: 'That code has run out or was used already. Show a new one on the Mac and scan it.',
  full: 'This Mac has as many phones as it takes. Remove one there first.',
  slow: 'Too many tries. Wait a minute, then scan a new code.',
  'not-saved': 'The Mac could not save this phone. Free some space on it, then try again.',
  storage: 'This browser is not letting the page remember anything. Turn private browsing off, then scan a new code.'
}

/** What kind of thing waits, in a word or two. */
export const KIND: Record<DecideItem['kind'], string> = { work: 'Finished work', stopped: 'Stopped', request: 'Asks permission', question: 'Asks you', plan: 'Plan to approve', 'sign-in': 'Asks for a sign-in' }
/** These can be opened here; the rest are answered on the Mac and say so. */
export const opens = (i: DecideItem): boolean => i.kind === 'work' || i.kind === 'stopped' || i.kind === 'request'
export const RISK = { low: 'Low risk', medium: 'Some risk', high: 'High risk' } as const
export const counted = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`
