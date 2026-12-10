/* M893, step 1 of 3: what a 6.5 install leaves on disk.

   Bundled from the OLD tree (the workflow copies this file into its scripts/
   folder first), so every import below is that release's own module: its
   credential store, its transcript log and its keychain adapter, which calls
   Electron 43's SYNC safeStorage.encryptString. Only the composition is this
   file's: the three constructor calls are the ones that release's
   bootstrap/stores.ts makes, at the same paths under userData.

   The app's name is set to the dev build's ('terminal-canvas', package.json's
   name, there is no productName), because safeStorage's keychain item is named
   after the app: the 6.6 build launched next must find the item this wrote. */
import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createCredentialStore } from '../src/main/credential-store'
import { createSafeStorageCrypto } from '../src/main/credential-crypto'
import { createAgentTranscriptLog } from '../src/main/agent-transcript-log'

const data = process.env.KU_DATA ?? ''
const token = process.env.KU_TOKEN ?? ''
const text = process.env.KU_TEXT ?? ''
app.setName('terminal-canvas')
app.setPath('userData', data)

const finish = (report: Record<string, unknown>): void => {
  console.log(`KU_WRITE ${JSON.stringify(report)}`)
  app.exit(0)
}

app.whenReady().then(() => {
  const report: Record<string, unknown> = { electron: process.versions.electron, userData: app.getPath('userData') }
  try {
    report.available = safeStorage.isEncryptionAvailable()
    const crypto = createSafeStorageCrypto()
    const credentials = createCredentialStore({
      filePath: join(data, 'credentials.json'),
      crypto,
      onWarning: (m) => console.warn('[credentials]', m)
    })
    const set = credentials.set('github', token)
    report.set = set.ok
    report.credentialReadsBack = credentials.read('github') === token
    const transcripts = createAgentTranscriptLog({ dir: join(data, 'agent-transcripts'), crypto })
    transcripts.appendTurn('ku-panel', { id: 'u-ku-1', role: 'user', blocks: [{ type: 'text', text }], at: Date.now() })
    transcripts.appendTurn('ku-panel', { id: 'u-ku-2', role: 'user', blocks: [{ type: 'text', text: `${text} (2)` }], at: Date.now() })
    const read = transcripts.read('ku-panel')
    report.transcriptReadsBack = read.turns.map((t) => (t.blocks[0] as { text?: string }).text)
    // Shapes on disk, never values: the prefix each sealed value carries.
    const credFile = join(data, 'credentials.json')
    report.credentialFile = existsSync(credFile) ? /"(enc\d?:)?[A-Za-z0-9+/=]{16,}"/.exec(readFileSync(credFile, 'utf8'))?.[1] ?? 'no-prefix' : 'absent'
    const dir = join(data, 'agent-transcripts')
    report.transcriptPrefixes = existsSync(dir)
      ? readdirSync(dir).flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n').filter((l) => l !== '').map((l) => l.slice(0, 5)))
      : []
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error)
  }
  finish(report)
})
