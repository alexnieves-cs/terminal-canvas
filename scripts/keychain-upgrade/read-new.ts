/* M893, step 3 of 3: what the 6.6 build reads back after its own launch moved
   the values.

   Bundled from THIS tree. The move itself was not done here: the real built
   app did it (scripts/keychain-upgrade.cjs launches out/main/index.js over the
   same data folder and waits for its `[sealing]` line). This file only opens
   what that launch left, through the same modules and the same keyring options
   bootstrap/stores.ts uses, and reports whether the values are the ones step 1
   wrote. It calls no migrate: a value still under the old seal would read as
   refused here, which is the point. */
import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createKeyring } from '../../src/main/data-key'
import { createSafeStorageWrapper } from '../../src/main/credential-crypto'
import { createCredentialStore } from '../../src/main/credential-store'
import { createAgentTranscriptLog } from '../../src/main/agent-transcript-log'

const data = process.env.KU_DATA ?? ''
const token = process.env.KU_TOKEN ?? ''
app.setName('terminal-canvas')
app.setPath('userData', data)

app.whenReady().then(async () => {
  const report: Record<string, unknown> = { electron: process.versions.electron }
  try {
    report.asyncAvailable = safeStorage.isAsyncEncryptionAvailable()
    // The forward closure stores.ts uses: both stores are read only inside unlock().
    const keyring = createKeyring({
      file: join(data, 'data-key.json'),
      wrapper: createSafeStorageWrapper(),
      sealedExists: () => credentials.hasSealed() || transcripts.hasSealed(),
      onWarning: (m) => console.warn('[sealing]', m)
    })
    const credentials = createCredentialStore({ filePath: join(data, 'credentials.json'), crypto: keyring, onWarning: (m) => console.warn('[credentials]', m) })
    const transcripts = createAgentTranscriptLog({ dir: join(data, 'agent-transcripts'), crypto: keyring })
    report.keyring = await keyring.unlock()
    report.credentialMatches = credentials.read('github') === token
    const read = transcripts.read('ku-panel')
    report.transcript = read.turns.map((t) => (t.blocks[0] as { text?: string }).text)
    report.unreadable = read.unreadable ?? 0
    report.keyFile = existsSync(join(data, 'data-key.json'))
    const credText = readFileSync(join(data, 'credentials.json'), 'utf8')
    report.credentialEnc2 = credText.includes('enc2:')
    const dir = join(data, 'agent-transcripts')
    report.transcriptPrefixes = readdirSync(dir)
      .filter((f) => !f.endsWith('.tmp'))
      .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => l !== '').map((l) => l.slice(0, 5)))
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error)
  }
  console.log(`KU_READ ${JSON.stringify(report)}`)
  app.exit(0)
})
