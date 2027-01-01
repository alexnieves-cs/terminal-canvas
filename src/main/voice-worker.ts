import { join } from 'node:path'
import { anySound, SPEECH_RATE, SPEECH_SECONDS, type Heard, type ToSpeech } from '../shared/voice-speech'

/**
 * M1262. THE SPEECH PROCESS. Sound in, text out, and nothing else: it opens no
 * connection, writes no file and is started only while somebody uses it. It is a
 * process of its own because working out a sentence takes half a second in which
 * nothing else runs, and because the model holds half a gigabyte.
 *
 * The model takes a whole recording and not a stream, so what is there is worked
 * out again each time some more has come. That is why words already on the screen
 * can still change, and it keeps up: ten seconds of speech take about one.
 */
interface Recognizer { createStream(): Stream; decode(s: Stream): void; getResult(s: Stream): { text: string } }
interface Stream { acceptWaveform(rate: number, samples: Float32Array): void; free(): void }

const port = (process as unknown as { parentPort: { on(e: 'message', fn: (m: { data: ToSpeech }) => void): void; postMessage(m: Heard): void } }).parentPort
/** Worked out again only after this much more. */
const STEP = SPEECH_RATE * 0.4
let ear: Recognizer | null = null
let now: { id: string; dir: string; sound: Float32Array; length: number; read: number; done: boolean } | null = null
let timer: ReturnType<typeof setTimeout> | null = null

function load(dir: string): Recognizer {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- it starts a 16 MB program as it loads, so not before it is wanted
  const sherpa = require('sherpa-onnx') as { createOfflineRecognizer(config: unknown): Recognizer }
  return sherpa.createOfflineRecognizer({
    featConfig: { sampleRate: SPEECH_RATE, featureDim: 80 },
    modelConfig: { moonshine: { encoder: join(dir, 'encoder_model.ort'), mergedDecoder: join(dir, 'decoder_model_merged.ort') }, tokens: join(dir, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0 }
  })
}

function textOf(samples: Float32Array): string {
  if (ear === null || !anySound(samples)) return ''
  const s = ear.createStream()
  try { s.acceptWaveform(SPEECH_RATE, samples); ear.decode(s); return ear.getResult(s).text.trim() } finally { s.free() }
}

/** One step, and then whatever came meanwhile is taken in before the next. */
function soon(): void { if (timer === null) timer = setTimeout(() => { timer = null; step() }, 0) }
function step(): void {
  const it = now
  if (it === null) return
  try {
    ear ??= load(it.dir)
    if (!it.done && it.length - it.read < STEP) return
    it.read = it.length
    const text = textOf(it.sound.subarray(0, it.length))
    port.postMessage({ id: it.id, text, done: it.done })
    if (it.done) { now = null; return }
  } catch (error) {
    now = null
    port.postMessage({ id: it.id, text: '', done: true, trouble: error instanceof Error ? error.message : String(error) })
    return
  }
  soon()
}

port.on('message', ({ data: m }) => {
  if (m.kind === 'start') now = { id: m.id, dir: m.dir, sound: new Float32Array(SPEECH_RATE * (SPEECH_SECONDS + 5)), length: 0, read: 0, done: false }
  else if (now === null || now.id !== m.id) return
  else if (m.kind === 'sound') { const more = m.samples.subarray(0, now.sound.length - now.length); now.sound.set(more, now.length); now.length += more.length }
  else if (m.kind === 'done') now.done = true
  else now = null
  soon()
})
