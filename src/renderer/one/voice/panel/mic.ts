import { SPEECH_RATE } from '@shared/voice-speech'
import worklet from './mic-worklet.js?worker&url'

/** M1262. Close it, and the last of what was said is handed over first. */
export interface Mic { close(): Promise<void> }

/** Opens the microphone. Chromium brings it to the model's own rate. Throws in words a person can read. */
export async function openMic(onSound: (samples: Float32Array) => void, onLost: () => void): Promise<Mic> {
  let stream: MediaStream
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }) } catch (e) { throw new Error(why(e)) }
  const shut = (): void => { for (const t of stream.getTracks()) t.stop() }
  const sound = new AudioContext({ sampleRate: SPEECH_RATE })
  try {
    await sound.audioWorklet.addModule(worklet)
    const ear = new AudioWorkletNode(sound, 'tc-ear', { numberOfOutputs: 0 })
    let ended: (() => void) | null = null
    ear.port.onmessage = (e: MessageEvent<Float32Array | null>) => { if (e.data === null) ended?.(); else onSound(e.data) }
    sound.createMediaStreamSource(stream).connect(ear)
    for (const t of stream.getTracks()) t.addEventListener('ended', onLost)
    await sound.resume()
    let closing: Promise<void> | null = null
    return {
      close: () => closing ??= (async () => {
        // The light goes out at once. What was said before that is still on its way through.
        const last = new Promise<void>((done) => { ended = done; setTimeout(done, 300) })
        ear.port.postMessage(null)
        shut()
        await last
        await sound.close().catch(() => undefined)
      })()
    }
  } catch (e) {
    shut()
    void sound.close().catch(() => undefined)
    throw new Error(`The microphone could not be read: ${e instanceof Error ? e.message : String(e)}`)
  }
}

function why(e: unknown): string {
  const name = e instanceof DOMException ? e.name : ''
  if (name === 'NotFoundError') return 'There is no microphone. Connect one, or type'
  if (name === 'NotReadableError') return 'Another app is holding the microphone. Close it there, or type'
  return 'The microphone could not be opened. Type it, and look in System Settings, Privacy, Microphone'
}
