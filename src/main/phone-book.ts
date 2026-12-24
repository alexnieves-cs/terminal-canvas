import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { readFileSync, renameSync } from 'node:fs'
import { PHONES_MAX, type PairedPhone } from '../shared/phone-door'
import { writeFileAtomic } from './atomic-file'

/**
 * M1310. Which phones may knock, and what the door needs to open again after a
 * restart: ONE file in the app's own folder, 0600. Not a setting and not in the layout,
 * because both of those can arrive from somebody else.
 *
 * A phone's key is two random halves, given once and kept here only as one SHA-256
 * of both, so the file opens nothing by itself. Why two: `phone-door.ts`. The door's own key is sealed by the
 * keychain before it gets here (`sealedKey`); this module never sees it open.
 *
 * A file that cannot be read means the door is shut and no phone is known. It
 * is kept beside the new one, and never written over.
 */
export interface SavedCert { host: string; authority: string; cert: string; sealedKey: string }
interface SavedPhone extends PairedPhone {
  key: string
  /** The hash of the cookie half alone. It opens nothing; it says which phone is pairing again. */
  half: string
}
export interface PhoneBookState {
  on: boolean
  /** The same port each time, so what the phone saved still works. 0 until one is chosen. */
  port: number
  network: { id: string; label: string } | null
  cert: SavedCert | null
  phones: SavedPhone[]
}
const EMPTY: PhoneBookState = { on: false, port: 0, network: null, cert: null, phones: [] }

const text = (v: unknown, max: number): v is string => typeof v === 'string' && v !== '' && v.length <= max
const when = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
const HASH = /^[0-9a-f]{64}$/

/** All or nothing: one odd field and none of it is believed. */
export function parsePhoneBook(raw: unknown): PhoneBookState | null {
  const r = raw as (Partial<Record<keyof PhoneBookState, unknown>> & { v?: unknown }) | null
  if (r === null || typeof r !== 'object' || r.v !== 1 || typeof r.on !== 'boolean' || !Array.isArray(r.phones) || r.phones.length > PHONES_MAX) return null
  if (!Number.isInteger(r.port) || (r.port as number) < 0 || (r.port as number) > 65535) return null
  const n = r.network as PhoneBookState['network'], c = r.cert as SavedCert | null
  if (n !== null && !(text(n?.id, 200) && text(n.label, 60))) return null
  if (c !== null && !(text(c?.host, 80) && text(c.authority, 8000) && text(c.cert, 8000) && text(c.sealedKey, 8000))) return null
  const phones: SavedPhone[] = []
  for (const p of r.phones as SavedPhone[]) {
    if (!(text(p?.id, 64) && text(p.name, 40) && when(p.pairedAt) && when(p.seenAt) && [p.key, p.half].every((h) => typeof h === 'string' && HASH.test(h)))) return null
    phones.push({ id: p.id, name: p.name, pairedAt: p.pairedAt, seenAt: p.seenAt, key: p.key, half: p.half })
  }
  return {
    on: r.on, port: r.port as number, phones,
    network: n === null ? null : { id: n.id, label: n.label },
    cert: c === null ? null : { host: c.host, authority: c.authority, cert: c.cert, sealedKey: c.sealedKey }
  }
}

/** How often a phone's last visit is written down. In between it is only remembered. */
export const SEEN_EVERY_MS = 10 * 60_000

export interface PhoneBook {
  read(): PhoneBookState & { problem?: string }
  /** Throws when it cannot be written: whoever changed something has to say so. */
  change(next: Partial<Omit<PhoneBookState, 'phones'>>): void
  phones(): PairedPhone[]
  /** Pairs one and hands back its key, once. `instead`: the phone it already was, whose old key stops. Null when there is no room. */
  add(name: string, instead?: string): { phone: PairedPhone; key: PhoneKey } | null
  remove(id: string): boolean
  removeAll(): void
  /** The phone this key belongs to. */
  whose(key: PhoneKey): PairedPhone | null
  /** The phone whose browser was given this cookie. Not proof of anything: only a code and this together replace it. */
  holds(cookie: string): PairedPhone | null
}
/** `cookie` is the browser's to hold and the page cannot read it; `word` is the page's, and only this door's own page can. */
export interface PhoneKey { cookie: string; word: string }

const hash = (key: PhoneKey): Buffer => createHash('sha256').update(`${key.cookie}.${key.word}`).digest()
const hashOfCookie = (cookie: string): string => createHash('sha256').update(cookie).digest('hex')

export function createPhoneBook(deps: { file: string; now: () => number }): PhoneBook {
  let state: PhoneBookState = EMPTY
  let problem: string | undefined
  let written = new Map<string, number>()
  try {
    const parsed = parsePhoneBook(JSON.parse(readFileSync(deps.file, 'utf8')))
    if (parsed === null) problem = 'The list of phones is not a file this version reads, so no phone is let in. Turn this on to start a new one.'
    else state = parsed
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') problem = 'The list of phones could not be read, so no phone is let in. Turn this on to start a new one.'
  }
  written = new Map(state.phones.map((p) => [p.id, p.seenAt]))

  /** Memory follows the disk, never the other way: a key that is not written down is not taken back or given out. */
  const write = (next: PhoneBookState): void => {
    if (problem !== undefined) try { renameSync(deps.file, `${deps.file}.bak`) } catch { /* nothing to keep */ }
    writeFileAtomic(deps.file, JSON.stringify({ v: 1, ...next }, null, 2), { mkdir: true, mode: 0o600 })
    problem = undefined
    state = next
    written = new Map(next.phones.map((p) => [p.id, p.seenAt]))
  }
  const shown = ({ key: _key, half: _half, ...phone }: SavedPhone): PairedPhone => phone

  return {
    read: () => ({ ...state, ...(problem === undefined ? {} : { problem }) }),
    change: (next) => write({ ...state, ...next }),
    phones: () => state.phones.map(shown),
    add(name, instead) {
      const others = state.phones.filter((p) => p.id !== instead)
      if (others.length >= PHONES_MAX) return null
      const taken = new Set(others.map((p) => p.name))
      let called = name
      for (let n = 2; taken.has(called); n++) called = `${name} ${n}`
      const half = (): string => randomBytes(32).toString('base64url'), key = { cookie: half(), word: half() }, at = deps.now()
      const phone: SavedPhone = { id: randomUUID(), name: called, pairedAt: at, seenAt: at, key: hash(key).toString('hex'), half: hashOfCookie(key.cookie) }
      write({ ...state, phones: [...others, phone] })
      return { phone: shown(phone), key }
    },
    remove(id) {
      if (!state.phones.some((p) => p.id === id)) return false
      const next = { ...state, phones: state.phones.filter((p) => p.id !== id) }
      // Shut out now, whatever the disk says: a key a person took back must not work until a write succeeds.
      state = next
      write(next)
      return true
    },
    removeAll() {
      const next = { ...state, phones: [] }
      state = next
      write(next)
    },
    holds(cookie) {
      const h = hashOfCookie(cookie), found = state.phones.find((p) => p.half === h)
      return found === undefined ? null : shown(found)
    },
    whose(key) {
      const h = hash(key)
      let found: SavedPhone | undefined
      for (const p of state.phones) if (timingSafeEqual(Buffer.from(p.key, 'hex'), h)) found = p
      if (found === undefined) return null
      const { id } = found, at = deps.now()
      state = { ...state, phones: state.phones.map((p) => (p.id === id ? { ...p, seenAt: at } : p)) }
      if (at - (written.get(id) ?? 0) >= SEEN_EVERY_MS) try { write(state) } catch { written.set(id, at) /* a visit nobody wrote down */ }
      return { ...shown(found), seenAt: at }
    }
  }
}
