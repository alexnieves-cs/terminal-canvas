import type { DecideAct } from '../shared/decide'
import type { PairedPhone } from '../shared/phone-door'
import { PHONE_MAY, PHONE_MAY_LATER, PHONE_WORDS_MAX, type PhoneAnswered, type PhoneHome, type PhoneShown } from '../shared/phone-page'
import type { Workspace } from '../shared/layout-schema/types'
import type { DecideDoor, DecideListed } from './decide'
import type { DoorAnswer } from './phone-door'
import { phoneRooms } from './phone-rooms'

/**
 * M1311. EVERYTHING A PAIRED PHONE MAY ASK, and there is no more than this:
 * the rooms and what waits, a short proof of one thing, and an answer to it.
 *
 * It decides nothing. The one door for deciding from outside the window
 * (`decide.ts`) is handed the acts in `PHONE_MAY` and holds the phone to them,
 * to the version that was shown, and to one answer for one look. That door
 * also scrubs what it hands out; the rooms are scrubbed by `phone-rooms.ts`.
 */
export interface PhoneVerbDeps {
  /** The phone's own door to deciding. Null before there is one. */
  decide: () => DecideDoor | null
  workspace: () => Workspace | undefined
  host: () => string
  page: () => string
  now: () => number
}
type Verb = (phone: PairedPhone, body: unknown) => Promise<DoorAnswer>

/** Several phones ask every few seconds; the window is asked when something changed, and now and then all the same. */
const LIST_KEPT_MS = 10_000
const NOBODY = 'Terminal Canvas is still starting on the Mac.'
const ACTS: ReadonlySet<unknown> = new Set<DecideAct>([...PHONE_MAY, ...PHONE_MAY_LATER])
const bad: DoorAnswer = { status: 400, body: { error: 'body' } }

export function createPhoneVerbs(deps: PhoneVerbDeps): ReadonlyMap<string, Verb> {
  let door: DecideDoor | null = null
  let listed: { at: number; list: Promise<DecideListed> } | null = null
  const decide = (): DecideDoor | null => {
    if (door === null) {
      door = deps.decide()
      door?.onChanged(() => { listed = null })
    }
    return door
  }
  const list = (): Promise<DecideListed> => {
    const d = decide()
    if (d === null) return Promise.resolve({ ok: false, no: 'closed', reason: NOBODY })
    if (listed !== null && deps.now() - listed.at < LIST_KEPT_MS && deps.now() >= listed.at) return listed.list
    const now = { at: deps.now(), list: d.list() }
    listed = now
    // "No window" is asked again each time: opening one is not a change the window can tell of.
    void now.list.then((r) => { if (!r.ok && listed === now) listed = null }, () => { if (listed === now) listed = null })
    return now.list
  }

  const text = (v: unknown, max: number): v is string => typeof v === 'string' && v !== '' && v.length <= max
  return new Map<string, Verb>([
    ['GET /api/home', async () => {
      const l = await list()
      const home: PhoneHome = {
        mac: deps.host().replace(/\.local$/, ''), page: deps.page(),
        rooms: phoneRooms(deps.workspace(), l.ok ? l : null),
        ...(l.ok ? { items: l.items } : { closed: l.reason })
      }
      return { status: 200, body: home }
    }],
    ['POST /api/show', async (_phone, body) => {
      const id = (body as { id?: unknown } | null)?.id, d = decide()
      if (!text(id, 600)) return bad
      const r = d === null ? { ok: false as const, no: 'closed' as const, reason: NOBODY } : await d.show(id)
      const shown: PhoneShown = r.ok ? { ok: true, short: r.short, key: r.key } : r
      return { status: 200, body: shown }
    }],
    ['POST /api/answer', async (_phone, body) => {
      const { key, act, words } = (body ?? {}) as { key?: unknown; act?: unknown; words?: unknown }, d = decide()
      if (!text(key, 100) || !ACTS.has(act) || !(words === undefined || (act === 'send-back' && text(words, PHONE_WORDS_MAX)))) return bad
      const said: PhoneAnswered = d === null ? { ok: false, no: 'closed', reason: NOBODY } : await d.answer(key, act as DecideAct, words)
      listed = null
      return { status: 200, body: said }
    }]
  ])
}
