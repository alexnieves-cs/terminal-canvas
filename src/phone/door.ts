import type { DecideAct } from '@shared/decide'
import type { PhoneAnswered, PhoneHome, PhoneShown } from '@shared/phone-page'

/**
 * M1311. How the page talks to the Mac. Every answer it can get is one of the
 * few below, so a screen never has to guess what a failure meant.
 *
 * The word is this page's half of the phone's key (`main/phone-door.ts`): it is kept by origin, so a
 * site at another port of the same Mac cannot read it. The other half is a cookie this page cannot read.
 */
const KEPT = 'tc-phone'
/** A Mac on the same network answers in milliseconds. Longer than this and it is asleep or gone. */
const WAIT_MS = 6000
/** Reading a folder, or passing on an answer, takes the Mac longer. */
const WORK_MS = 28_000

export type Answer<T> =
  | { kind: 'ok'; value: T }
  /** Removed on the Mac, or this browser forgot. */
  | { kind: 'unpaired' }
  /** Nobody answered: asleep, another network, or turned off. */
  | { kind: 'unreachable' }
  | { kind: 'refused'; error: string }

const word = (): string | null => { try { return localStorage.getItem(KEPT) } catch { return null } }
export const known = (): boolean => word() !== null
const keep = (w: string | null): boolean => { try { if (w === null) localStorage.removeItem(KEPT); else localStorage.setItem(KEPT, w); return true } catch { return false } }

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, wait = WAIT_MS): Promise<Answer<T>> {
  const w = path === '/api/pair' ? null : word()
  let res: Response, said: unknown
  try {
    res = await fetch(path, {
      method, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(wait),
      headers: { ...(w === null ? {} : { 'x-tc-phone': w }), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    })
    said = await res.json()
  } catch { return { kind: 'unreachable' } }
  if (res.ok) return { kind: 'ok', value: said as T }
  // Only the word that was refused: another tab may have been let in since.
  if (res.status === 401) { if (word() === w) keep(null); return { kind: 'unpaired' } }
  return { kind: 'refused', error: String((said as { error?: unknown } | null)?.error ?? res.status) }
}

export async function pair(code: string): Promise<Answer<null>> {
  // Asked first: a code is spent by using it, and a phone that cannot keep its half would have wasted it.
  // Under a name of its own: a phone that is already in stays in when the code turns out to be an old one.
  try { localStorage.setItem(`${KEPT}-try`, '1'); localStorage.removeItem(`${KEPT}-try`) } catch { return { kind: 'refused', error: 'storage' } }
  const r = await call<{ word: string }>('POST', '/api/pair', { code })
  if (r.kind !== 'ok') return r
  return keep(r.value.word) ? { kind: 'ok', value: null } : { kind: 'refused', error: 'storage' }
}
export const home = (): Promise<Answer<PhoneHome>> => call('GET', '/api/home')
export const show = (id: string): Promise<Answer<PhoneShown>> => call('POST', '/api/show', { id }, WORK_MS)
/** Safe to send again: the Mac does a key's answer once, and gives the same result to whoever asks after it. */
export const answer = (key: string, act: DecideAct, words?: string): Promise<Answer<PhoneAnswered>> => call('POST', '/api/answer', { key, act, ...(words === undefined ? {} : { words }) }, WORK_MS)
/** A Mac that is only slow is asked again by itself, this often, before a person is. */
const TRIES = 4
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))
/** One press. It is the same key each time, so however often it is sent it counts once. `null`: nobody has said what became of it. */
export async function press(key: string, act: DecideAct, words: string | undefined, here: () => boolean, wait = pause): Promise<Exclude<Answer<PhoneAnswered>, { kind: 'unreachable' }> | null> {
  for (let n = 0; n < TRIES && here(); n++) {
    if (n > 0) await wait(1500 * n)
    const r = await answer(key, act, words)
    if (r.kind !== 'unreachable') return r
  }
  return null
}
/** This page is from before the Mac's app was updated. Once: a page that still differs after loading again would load for ever. */
export function outdated(theirs: string, mine: string): boolean {
  try {
    if (theirs === mine || sessionStorage.getItem('tc-again') === theirs) return false
    sessionStorage.setItem('tc-again', theirs)
    return true
  } catch { return false }
}
export async function leave(): Promise<Answer<unknown>> {
  const r = await call('POST', '/api/leave', {})
  if (r.kind === 'ok') keep(null)
  return r
}
