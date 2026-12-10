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
}

export function createSealing(deps: {
  keyring: Keyring
  credentialStore: CredentialStore
  agentTranscripts: AgentTranscriptLog
  openLegacy: (blob: Buffer) => Promise<string>
  log?: (message: string) => void
}): Sealing {
  let once: Promise<SealingReport> | null = null
  const run = async (): Promise<SealingReport> => {
    const state = await deps.keyring.unlock()
    const credentials = await deps.credentialStore.migrateLegacy(deps.openLegacy)
    const transcripts = await deps.agentTranscripts.migrateLegacy(deps.openLegacy)
    deps.log?.(
      `keyring ${state}; credentials moved ${credentials.migrated.length}, kept ${credentials.kept.length}` +
        (credentials.kept.length > 0 ? ` (${credentials.kept.join(', ')})` : '') +
        `; transcripts moved ${transcripts.lines} lines in ${transcripts.files} files, kept ${transcripts.kept}, deferred ${transcripts.deferred}`
    )
    return { state, credentials, transcripts }
  }
  return {
    ready() {
      once ??= run().catch((error: unknown) => {
        once = null
        throw error
      })
      return once
    }
  }
}
