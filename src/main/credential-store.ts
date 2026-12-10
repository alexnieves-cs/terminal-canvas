import { existsSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fsyncPath } from './atomic-file'
import { describeCredentialKey, type CredentialMeta } from '../shared/credential-schema'
import type { SealCrypto } from './data-key'

/**
 * Injected so verify:credentials can drive the whole store — including the
 * refusal path that must never write plaintext — with no Electron and no OS
 * keychain. Production passes the keyring (data-key.ts, M805): the data key
 * the keychain wraps, sealing synchronously. `aad` is the credential's id.
 */
export type CredentialCrypto = SealCrypto

/**
 * M805. A cipher sealed under the data key starts `enc2:`. One without the
 * prefix is the M14 form, the keychain's own `encryptString` output, which
 * only safeStorage's ASYNC decrypt can still open; `migrateLegacy` moves it
 * once after ready, and until then `read` refuses it by name.
 */
export const CIPHER_PREFIX = 'enc2:'

/** The associated data a credential's cipher is bound to: its own slot. */
export const credentialAad = (service: string): string => `credential:${service}`

export interface CredentialMigration {
  /** Ids moved to the data key, verified on disk. */
  migrated: string[]
  /** Ids the keychain could not open, or whose new cipher did not prove: kept exactly as they were. */
  kept: string[]
}

export interface CredentialStoreDeps {
  filePath: string
  crypto: CredentialCrypto
  onWarning?: (message: string) => void
}

export type SetResult = { ok: true; meta: CredentialMeta } | { ok: false; reason: string }

export interface CredentialStore {
  list(): CredentialMeta[]
  set(service: string, token: string): SetResult
  delete(service: string): boolean
  /**
   * The ONE function that returns plaintext, and it is main-internal by
   * construction: no IPC handler may call it, and verify:meta 21 pins that as
   * source text because no runtime behaviour can observe it.
   */
  read(service: string): string | undefined
  setLabel(service: string, label: string): void
  /** M89. The durable rejection mark: set on a 401/403, cleared by `setLabel` (a success). */
  markRejected(service: string): void
  /**
   * M805. Moves every M14 cipher to the data key, once, after ready. `open`
   * is safeStorage's async decrypt. Nothing is lost on any path: a cipher is
   * replaced only by one that was opened back to the same token, the file is
   * swapped atomically, and the swap is read back from disk and undone if it
   * does not open. One the keychain cannot open stays as it is, reported.
   */
  migrateLegacy(open: (blob: Buffer) => Promise<string>): Promise<CredentialMigration>
  /** M805. Whether any stored cipher is under a data key (`enc2:`): a lost key file must not be replaced over it. */
  hasSealed(): boolean
}

interface Entry {
  label: string
  cipher: string
  addedAt: string
  verifiedAt?: string
  rejectedAt?: string
}

const FILE_VERSION = 1

export function createCredentialStore(deps: CredentialStoreDeps): CredentialStore {
  const { filePath, crypto, onWarning } = deps
  const warn = (m: string): void => onWarning?.(m)

  // A malformed file costs the credentials, never the launch. parseLayout
  // draws this same absent-vs-malformed line: no file at all is the ordinary
  // first-run case and warns nothing, while a present but unreadable one warns.
  const load = (): Record<string, Entry> => {
    if (!existsSync(filePath)) return {}
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8')) as unknown
      if (typeof raw !== 'object' || raw === null) {
        warn('credentials file is not an object; ignoring it')
        return {}
      }
      const creds = (raw as { credentials?: unknown }).credentials
      if (typeof creds !== 'object' || creds === null) {
        warn('credentials file has no credentials map; ignoring it')
        return {}
      }
      const out: Record<string, Entry> = {}
      for (const [id, value] of Object.entries(creds as Record<string, unknown>)) {
        const e = value as Partial<Entry>
        // An id the schema does not declare is DROPPED with a warning rather
        // than carried forward as a permanent typo — verify:layout 67's rule.
        // An account key (`supabase:github:<id>`) is declared by its shape.
        if (!describeCredentialKey(id)) {
          warn(`dropped credential for unknown service ${JSON.stringify(id)}`)
          continue
        }
        if (typeof e?.cipher !== 'string' || typeof e?.label !== 'string' ||
            typeof e?.addedAt !== 'string') {
          warn(`dropped malformed credential for ${id}`)
          continue
        }
        out[id] = {
          label: e.label,
          cipher: e.cipher,
          addedAt: e.addedAt,
          ...(typeof e.verifiedAt === 'string' ? { verifiedAt: e.verifiedAt } : {}),
          ...(typeof e.rejectedAt === 'string' ? { rejectedAt: e.rejectedAt } : {})
        }
      }
      return out
    } catch {
      // Deliberately no error detail: a JSON parse error can quote file
      // content, and this file's content is a ciphertext beside a label.
      warn('credentials file could not be read; ignoring it')
      return {}
    }
  }

  let entries = load()

  // Written whole, immediately, and atomically. Not debounced like the layout
  // store: a credential write is rare and user-caused, and coalescing it would
  // mean a token's arrival on disk depended on a timer.
  const flush = (durable = false): void => {
    const tmp = `${filePath}.tmp`
    if (Object.keys(entries).length === 0) {
      if (existsSync(filePath)) unlinkSync(filePath)
      // A crash between the write below and the rename can leave ciphertext
      // sitting in the `.tmp` sibling; a `delete` that only unlinks
      // `filePath` never removes it. Guarded so a missing tmp file (the
      // ordinary case) never throws.
      if (existsSync(tmp)) unlinkSync(tmp)
      return
    }
    // 0o600: this file's whole content is a service label beside ciphertext,
    // and restrictive permissions cost nothing beyond the default umask.
    writeFileSync(tmp, JSON.stringify({ version: FILE_VERSION, credentials: entries }, null, 2), {
      encoding: 'utf8',
      mode: 0o600
    })
    // M805. The migration's swap is DURABLE: its bytes reach the disk before
    // the rename and the rename after, so a power cut leaves the old file or
    // the whole new one, never an empty one under the final name.
    if (durable) fsyncPath(tmp)
    renameSync(tmp, filePath)
    if (durable) fsyncPath(dirname(filePath))
  }

  const metaOf = (service: string, e: Entry): CredentialMeta => ({
    service,
    label: e.label,
    addedAt: e.addedAt,
    ...(e.verifiedAt ? { verifiedAt: e.verifiedAt } : {}),
    ...(e.rejectedAt ? { rejectedAt: e.rejectedAt } : {})
  })

  return {
    // Field by field, never a spread of the entry. A spread carries `cipher`
    // across the IPC boundary, and the failure is invisible: everything keeps
    // working, and the renderer simply holds a secret it should never have.
    list: () => Object.entries(entries).map(([service, e]) => metaOf(service, e)),

    set(service, token) {
      const def = describeCredentialKey(service)
      if (!def) return { ok: false, reason: `unknown service ${service}` }
      if (token.trim().length === 0) return { ok: false, reason: 'the token was empty' }
      // Refuses, never falls back. See the spec's §3.
      if (!crypto.available()) {
        return {
          ok: false,
          reason: 'the system keychain is unavailable, so nothing was stored'
        }
      }
      let cipher: string
      try {
        cipher = CIPHER_PREFIX + crypto.encrypt(token, credentialAad(service)).toString('base64')
      } catch {
        // Deliberately NOT the thrown message, and deliberately no binding on
        // the catch: an adapter that failed while holding the plaintext may
        // have embedded it in the error (a TOCTOU race where available()
        // answered true microseconds before the keychain went away, or a
        // buggy adapter that echoes its input), and this is the one module
        // that must never let that reach a log or a UI string. An unbound
        // catch means there is nothing here for a later edit to interpolate
        // by accident.
        return { ok: false, reason: 'the system keychain refused to encrypt; nothing was stored' }
      }
      const entry: Entry = {
        label: def.label,
        cipher,
        addedAt: new Date().toISOString()
      }
      entries = { ...entries, [service]: entry }
      flush()
      return { ok: true, meta: metaOf(service, entry) }
    },

    delete(service) {
      if (!entries[service]) return false
      const next = { ...entries }
      delete next[service]
      entries = next
      flush()
      return true
    },

    read(service) {
      const e = entries[service]
      if (!e || !crypto.available()) return undefined
      if (!e.cipher.startsWith(CIPHER_PREFIX)) {
        warn(`the stored ${service} credential is still under the old key and could not be moved`)
        return undefined
      }
      try {
        return crypto.decrypt(Buffer.from(e.cipher.slice(CIPHER_PREFIX.length), 'base64'), credentialAad(service))
      } catch {
        warn(`could not decrypt the stored ${service} credential`)
        return undefined
      }
    },

    setLabel(service, label) {
      const e = entries[service]
      if (!e) return
      // A success CLEARS the mark by omission — never `rejectedAt: undefined`,
      // which reads as present at every `'rejectedAt' in meta` site.
      const { rejectedAt: _cleared, ...rest } = e
      entries = { ...entries, [service]: { ...rest, label, verifiedAt: new Date().toISOString() } }
      flush()
    },

    markRejected(service) {
      const e = entries[service]
      if (!e) return
      entries = { ...entries, [service]: { ...e, rejectedAt: new Date().toISOString() } }
      flush()
    },

    // Also read from the file itself: a file the parser could not read loads
    // as empty, and "empty" must not let a new key be minted over it.
    hasSealed: () => {
      if (Object.values(entries).some((e) => e.cipher.startsWith(CIPHER_PREFIX))) return true
      if (!existsSync(filePath)) return false
      try { return readFileSync(filePath, 'utf8').includes(CIPHER_PREFIX) } catch { return true }
    },

    async migrateLegacy(open) {
      const out: CredentialMigration = { migrated: [], kept: [] }
      if (!crypto.available()) return out
      const legacy = Object.entries(entries).filter(([, e]) => !e.cipher.startsWith(CIPHER_PREFIX))
      if (legacy.length === 0) return out
      const moved = new Map<string, { from: string; to: string }>()
      for (const [service, e] of legacy) {
        try {
          const token = await open(Buffer.from(e.cipher, 'base64'))
          const to = CIPHER_PREFIX + crypto.encrypt(token, credentialAad(service)).toString('base64')
          // Proven before it may replace anything: the new cipher opens, in
          // its own slot, to the very token the old one held.
          if (crypto.decrypt(Buffer.from(to.slice(CIPHER_PREFIX.length), 'base64'), credentialAad(service)) !== token) throw new Error('mismatch')
          moved.set(service, { from: e.cipher, to })
        } catch {
          // Unbound for set()'s reason: an error here may hold the token.
          out.kept.push(service)
          warn(`could not move the stored ${service} credential to the new key; it is kept as it was`)
        }
      }
      // Applied to the entries as they are NOW, not as they were before the
      // awaits: a set() or delete() that landed meanwhile wins, and an entry
      // whose cipher changed under us is left alone (it is already new).
      const before = entries
      const next = { ...entries }
      const applied: string[] = []
      for (const [service, { from, to }] of moved) {
        if (next[service]?.cipher !== from) continue
        next[service] = { ...next[service], cipher: to }
        applied.push(service)
      }
      if (applied.length === 0) return out
      entries = next
      try {
        flush(true)
      } catch {
        // Nothing was replaced on disk (the rename is the only replacing
        // step); memory goes back to match it.
        entries = before
        out.kept.push(...applied)
        warn('the moved credentials could not be written; the file is kept as it was')
        return out
      }
      // Read the swap back from DISK, through the same parser a launch uses;
      // a file that does not open every moved cipher is put back as it was.
      const onDisk = load()
      const proven = applied.every((service) => {
        const c = onDisk[service]?.cipher
        if (c === undefined || !c.startsWith(CIPHER_PREFIX)) return false
        try { crypto.decrypt(Buffer.from(c.slice(CIPHER_PREFIX.length), 'base64'), credentialAad(service)); return true } catch { return false }
      })
      if (!proven) {
        entries = before
        try { flush(true) } catch { /* the next launch reads what is on disk and moves again */ }
        out.kept.push(...applied)
        warn('the moved credentials did not read back; the file is kept as it was')
        return out
      }
      out.migrated.push(...applied)
      return out
    }
  }
}
