import { join } from 'node:path'
import { app, ipcMain, net, shell, systemPreferences, utilityProcess, type BrowserWindow, type UtilityProcess } from 'electron'
import { IPC } from '../shared/ipc-contract'
import { MODEL_ACTS, SPEECH_RATE, type Heard, type ListenAnswer, type SpeechModel, type ToSpeech } from '../shared/voice-speech'
import { createVoiceModel, type VoiceModel } from './voice-model'

/**
 * M1262. MAIN'S PART IN TALKING: whether it can, and the speech process. Sound
 * passes through here to that process and is kept nowhere.
 */
export interface VoiceEar {
  model: VoiceModel
  listen(id: string): Promise<ListenAnswer>
  sound(id: string, samples: Float32Array): void
  /** They let go: the rest is worked out and comes as the last one. */
  done(id: string): void
  drop(id: string): void
  /** The panel's page is gone, and nobody else would say that the hold is over. */
  gone(): void
  /** The system's own page for who may use the microphone. */
  micSettings(): void
}
export interface VoiceEarDeps {
  window: () => BrowserWindow | null
  changed: () => void
  heard: (h: Heard) => void
}

/** Half a gigabyte is not kept for the next time somebody might talk. */
const IDLE_MS = 3 * 60_000
/** Loading it and working out a whole minute, on a slow Mac. */
const LAST_MS = 45_000
/** A second of sound, and the page sends a tenth. */
const MAX_PIECE = SPEECH_RATE

export function installVoiceEar(deps: VoiceEarDeps): VoiceEar {
  const model = createVoiceModel({ root: join(app.getPath('userData'), 'voice'), fetch: (url, init) => net.fetch(url, init), changed: deps.changed, from: app.isPackaged ? undefined : process.env['TC_VOICE_FROM'] })
  let child: UtilityProcess | null = null
  let now: string | null = null
  let idle: ReturnType<typeof setTimeout> | null = null
  let last: ReturnType<typeof setTimeout> | null = null

  const over = (): void => {
    now = null
    if (last !== null) clearTimeout(last)
    last = null
    if (idle !== null) clearTimeout(idle)
    idle = setTimeout(end, IDLE_MS)
  }
  const fail = (trouble: string): void => { const id = now; if (id === null) return; over(); deps.heard({ id, text: '', done: true, trouble }) }
  function end(): void { const was = child; child = null; was?.kill() }
  const tell = (m: ToSpeech): void => { child?.postMessage(m) }

  function start(): void {
    if (child !== null) return
    // It needs none of what this process was started with, and there can be keys in that.
    const made = child = utilityProcess.fork(join(__dirname, 'voice-worker.js'), [], { serviceName: 'Terminal Canvas speech', env: {}, stdio: 'ignore' })
    made.on('message', (h: Heard) => {
      if (h.id !== now) return
      if (h.trouble !== undefined) { console.warn('[voice] the speech process could not work', h.trouble); end(); fail('Speech could not be turned into text. Try again, or type it'); return }
      if (h.done) over()
      deps.heard(h)
    })
    made.on('exit', () => { if (child === made) { child = null; fail('The part that turns speech into text stopped. Try again, or type it') } })
  }

  async function allowed(): Promise<ListenAnswer> {
    if (process.platform !== 'darwin') return { ok: true }
    const was = systemPreferences.getMediaAccessStatus('microphone')
    if (was === 'granted') return { ok: true }
    // The question takes the keyboard, and whoever was holding a key has let go of it.
    if (was === 'not-determined' && await systemPreferences.askForMediaAccess('microphone')) return { ok: false, reason: 'The microphone is allowed now. Hold again and talk' }
    return { ok: false, fix: 'mic', reason: 'macOS does not let Terminal Canvas use the microphone. Allow it in System Settings, or type' }
  }

  ipcMain.handle(IPC.VOICE_MODEL, (event, act: unknown): SpeechModel => {
    const win = deps.window()
    if (win !== null && !win.isDestroyed() && event.senderFrame === win.webContents.mainFrame && (MODEL_ACTS as readonly unknown[]).includes(act)) {
      if (act === 'get') void model.get()
      if (act === 'stop') model.stop()
      if (act === 'remove') { fail('The speech model was removed'); end(); model.remove() }
    }
    return model.state()
  })
  app.on('will-quit', end)

  return {
    model,
    listen: async (id) => {
      if (model.state().state !== 'ready') return { ok: false, fix: 'model', reason: 'The speech model is not on this Mac yet' }
      const may = await allowed()
      if (!may.ok) return may
      if (now !== null) tell({ kind: 'drop', id: now })
      over()
      if (idle !== null) clearTimeout(idle)
      start()
      now = id
      tell({ kind: 'start', id, dir: model.dir })
      return { ok: true }
    },
    sound: (id, samples) => { if (id === now && samples.length <= MAX_PIECE) tell({ kind: 'sound', id, samples }) },
    done: (id) => {
      if (id !== now) return
      tell({ kind: 'done', id })
      last = setTimeout(() => { end(); fail('That took too long, so nothing was written down. Try again, or type it') }, LAST_MS)
    },
    drop: (id) => { if (id !== now) return; tell({ kind: 'drop', id }); over() },
    gone: () => { if (now !== null) { tell({ kind: 'drop', id: now }); over() } },
    micSettings: () => { void shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone') }
  }
}
