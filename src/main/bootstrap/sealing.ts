import type { CredentialMigration, CredentialStore } from '../credential-store'
import type { Keyring, KeyringState } from '../data-key'
import type { AgentTranscriptLog, TranscriptMigration } from '../agent-transcript-log'

/**
 * M805. The one async step sealing needs: unlock the data key, then move what
 * the old sync keychain calls sealed (credentials first, they are small and a
 * chat may need one, then transcripts). Started at the top of whenReady and
 * awaited only up to a bound, because a keychain that shows a prompt nobody
 * answers must not hold the window; the move finishes in the background then,
 * and each store's own guards (compare before replace) make that safe.
 *
 * The report carries counts and ids only: never a value, never the key.
 */
export interface SealingReport {
  state: KeyringState
  credentials: CredentialMigration
  transcripts: TranscriptMigration
}

export interface Sealing {
  ready(): Promise<SealingReport>
  /**
   * M894. The keyring's state now: what `ready()` found, or what the last
   * start-over left. Waits for `ready()` the first time.
   */
  state(): Promise<KeyringState>
  /**
   * M894. The person chose "start over with a new key" in main's dialog.
   * Only from `missing`; any other state answers itself unchanged. After a new
   * key, the moves run again (an enc1 value left beside the lost key's moves now).
   */
  startOver(): Promise<KeyringState>
}

export function createSealing(deps: {
  keyring: Keyring
  credentialStore: CredentialStore
  agentTranscripts: AgentTranscriptLog
  openLegacy: (blob: Buffer) => Promise<string>
  log?: (message: string) => void
}): Sealing {
  let once: Promise<SealingReport> | null = null
  let current: KeyringState | null = null
  const run = async (unlock: () => Promise<KeyringState> = () => deps.keyring.unlock()): Promise<SealingReport> => {
    const state = await unlock()
    current = state
    // Each move on its own: a store that throws costs its own move this
    // launch (the next one tries again), never the other store's.
    let credentials: CredentialMigration = { migrated: [], kept: [] }
    let transcripts: TranscriptMigration = { files: 0, lines: 0, kept: 0, deferred: 0 }
    try { credentials = await deps.credentialStore.migrateLegacy(deps.openLegacy) } catch { deps.log?.('the credential move stopped; it runs again next launch') }
    try { transcripts = await deps.agentTranscripts.migrateLegacy(deps.openLegacy) } catch { deps.log?.('the transcript move stopped; it runs again next launch') }
    // Counts only: an id here can be an account identifier.
    deps.log?.(
      `keyring ${state}; credentials moved ${credentials.migrated.length}, kept ${credentials.kept.length}` +
        `; transcripts moved ${transcripts.lines} lines in ${transcripts.files} files, kept ${transcripts.kept}, deferred ${transcripts.deferred}`
    )
    return { state, credentials, transcripts }
  }
  const ready = (): Promise<SealingReport> => {
    once ??= run().catch((error: unknown) => {
      once = null
      throw error
    })
    return once
  }
  return {
    state: async () => current ?? (await ready()).state,
    async startOver() {
      const before = current ?? (await ready()).state
      if (before !== 'missing') return before
      const report = await run(() => deps.keyring.startOver())
      // A start-over that could not finish (the keychain refused the wrap, or
      // the read-back failed) put the disk back as it was: the key is still
      // missing, so the notice and a second try stay available this session.
      if (report.state !== 'unlocked' && report.state !== 'created') current = 'missing'
      return current ?? report.state
    },
    ready
  }
}
