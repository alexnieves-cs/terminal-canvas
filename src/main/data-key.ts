import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { writeFileAtomicDurable } from './atomic-file'

/**
 * M805. THE DATA KEY. Electron 45 deprecated safeStorage's synchronous calls
 * and Electron 46 removes them, but the two stores that seal at rest (the
 * credential store and the agent transcript log) are synchronous by contract:
 * `credentialStore.read()` answers inside one IPC turn, a transcript line is
 * appended inside the event that produced it, and both keep a refusal path
 * that a pending promise would blur. So the keychain is asked ONCE, async,
 * after ready, to unwrap one random 256-bit data key; every seal after that is
 * AES-256-GCM in this process, synchronous, with that key.
 *
 * Where the key lives, and nowhere else:
 *   - on disk only WRAPPED, in `data-key.json` (0600), by safeStorage's
 *     keychain-held key — so a copied data folder without the keychain opens
 *     nothing, exactly as before;
 *   - unwrapped only in this closure. No member returns it, nothing logs it,
 *     and `verify:meta sealing.key.1` pins that only the composition root's
 *     stores build a keyring and no IPC, export, diagnostics or feedback file
 *     names this module or its file.
 *
 * A keychain that is unavailable, or that cannot unwrap the stored key (a
 * reset keychain, another Mac's data folder), or a key file that is gone
 * while values sealed under it remain, leaves the keyring LOCKED:
 * `available()` answers false and both stores take the refusal path they have
 * always had. A key file that cannot be opened is never replaced, because a
 * keychain locked today may open it tomorrow, and a new key would orphan every
 * credential and transcript sealed under the old one.
 *
 * This module imports no Electron, so verify:credentials drives it whole with
 * a fake wrapper; `credential-crypto.ts` is the one file that hands it
 * safeStorage.
 */

/** The keychain, async: safeStorage's three calls in production. */
export interface KeyWrapper {
  available(): Promise<boolean>
  wrap(plaintext: string): Promise<Buffer>
  unwrap(blob: Buffer): Promise<string>
}

/**
 * A synchronous sealer. `aad` is what the sealed value IS (a credential's id,
 * a transcript's file and line), bound in as GCM associated data so a sealed
 * value moved into another slot fails to open instead of answering there.
 */
export interface SealCrypto {
  available(): boolean
  encrypt(plaintext: string, aad: string): Buffer
  decrypt(blob: Buffer, aad: string): string
}

/** What unlock found. Only `unlocked` and `created` seal anything. */
export type KeyringState = 'unlocked' | 'created' | 'unavailable' | 'unreadable' | 'malformed' | 'missing'

export interface Keyring extends SealCrypto {
  /** Idempotent while it succeeds; a failed unlock may be tried again. */
  unlock(): Promise<KeyringState>
  /**
   * M894. The one way out of `missing`, and only a person's choice reaches it
   * (main asks first, in its own dialog). Mints a new key although sealed
   * values remain: those stay on disk exactly as they are and keep failing to
   * open, which is what they already did. It never replaces a key file that
   * exists; then it is an ordinary unlock.
   */
  startOver(): Promise<KeyringState>
}

const FILE_VERSION = 1
const KEY_BYTES = 32
const NONCE_BYTES = 12
const TAG_BYTES = 16
const KEY_HEX = /^[0-9a-f]{64}$/

export function createKeyring(deps: {
  file: string
  wrapper: KeyWrapper
  /**
   * Whether anything on disk is already sealed under A data key (an `enc2:`
   * value). Asked only when the key file is absent: then the key was lost
   * (a restore that left it out, a power cut), and minting a new one would
   * orphan every one of those values with no word. Absent means nothing is.
   */
  sealedExists?: () => boolean
  onWarning?: (message: string) => void
}): Keyring {
  const { file, wrapper } = deps
  const warn = (m: string): void => deps.onWarning?.(m)
  let key: Buffer | null = null
  let pending: Promise<KeyringState> | null = null

  const readWrapped = (): Buffer | 'malformed' => {
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown; wrapped?: unknown }
      if (raw?.version !== FILE_VERSION || typeof raw.wrapped !== 'string' || raw.wrapped === '') return 'malformed'
      return Buffer.from(raw.wrapped, 'base64')
    } catch {
      // No detail: a parse error can quote the file, and the file is a key.
      return 'malformed'
    }
  }

  // Unwrapped hex to bytes, or null. Never thrown: a throw's message is text
  // that could reach a log, and the input is key material.
  const keyOf = (hex: string): Buffer | null => (KEY_HEX.test(hex) ? Buffer.from(hex, 'hex') : null)

  const attempt = async (overOrphans = false): Promise<KeyringState> => {
    let usable = false
    try { usable = await wrapper.available() } catch { usable = false }
    if (!usable) {
      warn('the system keychain is unavailable, so nothing will be sealed this session')
      return 'unavailable'
    }
    if (existsSync(file)) {
      const wrapped = readWrapped()
      if (wrapped === 'malformed') {
        warn('the data key file could not be read; it is kept as it is and nothing will be sealed this session')
        return 'malformed'
      }
      let opened: Buffer | null = null
      try { opened = keyOf(await wrapper.unwrap(wrapped)) } catch { opened = null }
      if (opened === null) {
        warn('the system keychain could not open the data key; it is kept as it is and nothing will be sealed this session')
        return 'unreadable'
      }
      key = opened
      return 'unlocked'
    }
    // The key file is gone but values sealed under it are not: stay locked
    // and say so, rather than mint a key that opens none of them.
    // M894. `overOrphans` is the person's "start over", and nothing else sets it.
    let orphans = false
    if (!overOrphans) try { orphans = deps.sealedExists?.() === true } catch { orphans = true }
    if (orphans) {
      warn('the data key file is missing but sealed values remain; nothing will be sealed this session, and no new key is made over them')
      return 'missing'
    }
    // First launch with sealing (or an upgrade from enc1): mint, wrap, write,
    // then read the file BACK and unwrap it before trusting it, so a key that
    // did not survive the round trip seals nothing.
    // A key file this attempt wrote and could not prove is removed again: it
    // guards nothing yet, and left behind it would read as `unreadable` on
    // every later launch. Only a file THIS attempt created is ever removed.
    const fresh = randomBytes(KEY_BYTES)
    let wrote = false
    const discard = (): void => {
      if (wrote) try { rmSync(file, { force: true }) } catch { /* the next launch reports it */ }
    }
    try {
      const wrapped = await wrapper.wrap(fresh.toString('hex'))
      writeFileAtomicDurable(file, JSON.stringify({ version: FILE_VERSION, wrapped: wrapped.toString('base64') }), { mode: 0o600, mkdir: true })
      wrote = true
      const back = readWrapped()
      const opened = back === 'malformed' ? null : keyOf(await wrapper.unwrap(back))
      if (opened === null || !timingSafeEqual(opened, fresh)) {
        discard()
        warn('the new data key did not read back; nothing will be sealed this session')
        return 'unreadable'
      }
    } catch {
      discard()
      warn('the system keychain refused to wrap a data key; nothing will be sealed this session')
      return 'unavailable'
    }
    key = fresh
    return 'created'
  }

  const live = (): Buffer => {
    if (key === null) throw new Error('the keyring is locked')
    return key
  }

  return {
    unlock() {
      if (key !== null) return Promise.resolve('unlocked')
      pending ??= attempt().then((state) => {
        if (key === null) pending = null
        return state
      })
      return pending
    },
    startOver() {
      if (key !== null) return Promise.resolve('unlocked')
      // An unlock in flight answers first, and a key file that exists is
      // never replaced: then this is an ordinary unlock.
      return (pending ?? Promise.resolve(null)).then(() => {
        if (key !== null) return 'unlocked'
        const overOrphans = !existsSync(file)
        pending ??= attempt(overOrphans).then((next) => {
          if (key === null) pending = null
          return next
        })
        return pending
      })
    },
    available: () => key !== null,
    // nonce ‖ tag ‖ ciphertext. A fresh random 96-bit nonce per seal: with
    // one key per data folder and well under 2^32 seals, random nonces stay
    // far inside GCM's collision bound.
    encrypt(plaintext, aad) {
      const nonce = randomBytes(NONCE_BYTES)
      const cipher = createCipheriv('aes-256-gcm', live(), nonce)
      cipher.setAAD(Buffer.from(aad, 'utf8'))
      const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
      return Buffer.concat([nonce, cipher.getAuthTag(), body])
    },
    decrypt(blob, aad) {
      if (blob.length < NONCE_BYTES + TAG_BYTES) throw new Error('not a sealed value')
      const decipher = createDecipheriv('aes-256-gcm', live(), blob.subarray(0, NONCE_BYTES))
      decipher.setAAD(Buffer.from(aad, 'utf8'))
      decipher.setAuthTag(blob.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES))
      return Buffer.concat([decipher.update(blob.subarray(NONCE_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8')
    }
  }
}
