import { safeStorage } from 'electron'
import type { KeyWrapper } from './data-key'

/**
 * The one file that imports electron for this feature, so credential-store.ts,
 * data-key.ts and agent-transcript-log.ts stay in the plain-node verify tier —
 * the same deliberate split git-runner.ts keeps from review-engine.ts and
 * session-backend.ts keeps from tmux-args.ts.
 *
 * M805. Only safeStorage's ASYNC calls: Electron 45 deprecated the sync ones
 * and 46 removes them. The keychain no longer seals each value; it wraps the
 * one data key (data-key.ts), and it opens the values M14 and M382 sealed
 * with the old sync call, which `decryptStringAsync` reads, once, to move them.
 *
 * Every member is called LAZILY, after ready: the async encryptor is created
 * on first use after the app is ready, and these adapters are built at module
 * scope in the stores.
 */
export function createSafeStorageWrapper(): KeyWrapper {
  return {
    available: () => safeStorage.isAsyncEncryptionAvailable(),
    wrap: (plaintext) => safeStorage.encryptStringAsync(plaintext),
    unwrap: async (blob) => (await safeStorage.decryptStringAsync(blob)).result
  }
}

/** Opens a value sealed by the old sync `encryptString` (M14 credentials, M382 enc1 lines). */
export function openLegacySealed(blob: Buffer): Promise<string> {
  return safeStorage.decryptStringAsync(blob).then((r) => r.result)
}
