import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { SPEECH_BYTES, SPEECH_MODEL, type SpeechModel } from '../shared/voice-speech'

/**
 * M1262. THE SPEECH MODEL ON DISK: fetched when a person asks, checked, kept, removed.
 * Takes its folder and its `fetch`, so a check runs it in plain node.
 *
 * A file has its own name only once its sum was right, so a folder with all of
 * them is a model that can be used, whatever a crash left beside them.
 */
export interface VoiceModel {
  dir: string
  state(): SpeechModel
  get(): Promise<void>
  stop(): void
  remove(): void
}
export interface VoiceModelDeps {
  /** `userData/voice`. */
  root: string
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>
  changed: () => void
  /** Another address for the same files. Their sums are held against the same list. */
  from?: string | undefined
  /** Between two tries. */
  pauseMs?: number
}

const TRIES = 3
/** Nothing at all for this long is a connection that has gone. */
const QUIET_MS = 30_000
/** The window is told at most this often. */
const TELL_MS = 200

export function createVoiceModel(deps: VoiceModelDeps): VoiceModel {
  const dir = join(deps.root, SPEECH_MODEL.name)
  let going: AbortController | null = null
  let now: SpeechModel
  let runs = 0
  const there = (f: { name: string; bytes: number }): boolean => { try { return statSync(join(dir, f.name)).size === f.bytes } catch { return false } }
  const kept = (): SpeechModel => (SPEECH_MODEL.files.every(there) ? { state: 'ready' } : { state: 'none' })
  /** What a run that was stopped or a crash left. A run of its own name never has its file taken by the one before it. */
  const sweep = (): void => { if (existsSync(dir)) for (const name of readdirSync(dir)) if (name.endsWith('.part')) rmSync(join(dir, name), { force: true }) }
  now = kept()
  try { sweep() } catch { /* it is tried again before the next download */ }
  const say = (next: SpeechModel): void => { now = next; deps.changed() }

  async function one(run: number, file: (typeof SPEECH_MODEL.files)[number], signal: AbortSignal, came: (bytes: number) => void): Promise<void> {
    const part = join(dir, `${file.name}.${run}.part`), quiet = new AbortController()
    let timer = setTimeout(() => quiet.abort(), QUIET_MS)
    const out = await open(part, 'w', 0o600)
    try {
      const sum = createHash('sha256')
      let size = 0
      const r = await deps.fetch(`${deps.from ?? SPEECH_MODEL.from}/${file.name}`, { signal: AbortSignal.any([signal, quiet.signal]) })
      if (!r.ok || r.body === null) throw new Error(`${SPEECH_MODEL.host} answered ${r.status}`)
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        clearTimeout(timer)
        timer = setTimeout(() => quiet.abort(), QUIET_MS)
        size += value.byteLength
        // Not what was asked for, and it could go on for ever.
        if (size > file.bytes) { void reader.cancel().catch(() => undefined); break }
        sum.update(value)
        await out.writeFile(value)
        came(size)
      }
      if (size !== file.bytes || sum.digest('hex') !== file.sha256) throw new Error('What came is not the file that was asked for, so it was thrown away')
      await out.close()
      await rename(part, join(dir, file.name))
    } catch (error) {
      await out.close().catch(() => undefined)
      await rm(part, { force: true }).catch(() => undefined)
      throw quiet.signal.aborted && !signal.aborted ? new Error('Nothing came for half a minute') : error
    } finally { clearTimeout(timer) }
  }

  async function get(): Promise<void> {
    if (going !== null || now.state === 'ready') return
    const mine = going = new AbortController()
    const run = runs += 1
    let before = 0, told = 0
    // Stopped while a piece was being written: whoever stopped it has been told already.
    const progress = (got: number): void => { const at = Date.now(); if (mine.signal.aborted || at - told < TELL_MS) return; told = at; say({ state: 'getting', got, of: SPEECH_BYTES }) }
    say({ state: 'getting', got: 0, of: SPEECH_BYTES })
    try {
      await mkdir(dir, { recursive: true })
      sweep()
      for (const file of SPEECH_MODEL.files) {
        if (!there(file) || !(await rightSum(join(dir, file.name), file.sha256))) {
          for (let n = 1; ; n++) {
            try { await one(run, file, mine.signal, (bytes) => progress(before + bytes)); break } catch (error) {
              if (mine.signal.aborted || n === TRIES) throw error
              await new Promise((done) => setTimeout(done, (deps.pauseMs ?? 1500) * n))
            }
          }
        }
        before += file.bytes
      }
      if (!mine.signal.aborted) say({ state: 'ready' })
    } catch (error) {
      if (mine.signal.aborted) return
      console.warn('[voice] the speech model did not come', error)
      say({ state: 'failed', reason: why(error) })
    } finally { if (going === mine) { going = null; if (now.state === 'getting') say(kept()) } }
  }
  function stop(): void {
    if (going === null) return
    going.abort()
    going = null
    say(kept())
  }
  return {
    dir, state: () => now, get, stop,
    remove: () => {
      stop()
      // Models of before too: none is used, and together they are large.
      if (existsSync(deps.root)) for (const name of readdirSync(deps.root)) rmSync(join(deps.root, name), { recursive: true, force: true })
      say(kept())
    }
  }
}

function why(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  if (code === 'ENOSPC') return 'There is no room left on the disk'
  const words = error instanceof Error ? error.message : String(error)
  return /ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ENOTFOUND|fetch failed/.test(words) ? `${SPEECH_MODEL.host} could not be reached` : words
}

const rightSum = (path: string, want: string): Promise<boolean> => new Promise((done) => {
  const sum = createHash('sha256')
  createReadStream(path).on('data', (d) => sum.update(d)).on('error', () => done(false)).on('end', () => done(sum.digest('hex') === want))
})
