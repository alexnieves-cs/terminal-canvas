/**
 * M1262. TALKING TO THE PANEL: what its page, main and the speech process say to each other.
 *
 * Sound goes one way: page → main → the speech process, and is gone once it is
 * text. None of it is written to disk and none of it leaves the Mac. Text comes
 * back and goes into the field it was spoken into; a person sends it from there.
 */

/** The speech model. Not in the app: fetched once, when somebody asks for it. */
export const SPEECH_MODEL = {
  /** The folder it is kept in. Another model is another name, and the old one is not read as it. */
  name: 'moonshine-base-en-2026-02-27',
  /** One fixed revision. Each file is held against its sum, so what another address or a later day gives is not used. */
  from: 'https://huggingface.co/csukuangfj2/sherpa-onnx-moonshine-base-en-quantized-2026-02-27/resolve/8f4d6c58c03d40bcea40043bb7120a878f2bbef6',
  host: 'huggingface.co',
  files: [
    { name: 'encoder_model.ort', bytes: 31_326_816, sha256: '7c66495948d0d08ec1af454cd4b5514862ae6511e94712a60e6d83eaec8dc8cf' },
    { name: 'decoder_model_merged.ort', bytes: 109_424_400, sha256: 'd9d7b333af34bc552580576ddcf248a1c6c839e0d3b43b09afb9376ed009899d' },
    { name: 'tokens.txt', bytes: 549_350, sha256: '2870d843e14c1e187bf1913a521562a63b53933814bd7f2145120468f494a049' }
  ]
} as const
export const SPEECH_BYTES: number = SPEECH_MODEL.files.reduce((n, f) => n + f.bytes, 0)
export const SPEECH_SIZE = `${Math.round(SPEECH_BYTES / 1e6)} MB`

/** What the model hears: one channel, sixteen thousand times a second. */
export const SPEECH_RATE = 16_000
/** The longest that is listened to at once. Every word is worked out again as more comes, so a long one gets slow. */
export const SPEECH_SECONDS = 60

export type SpeechModel =
  | { state: 'none' }
  | { state: 'getting'; got: number; of: number }
  | { state: 'ready' }
  | { state: 'failed'; reason: string }
/** What the app's settings may ask about it. */
export const MODEL_ACTS = ['look', 'get', 'stop', 'remove'] as const
export type ModelAct = (typeof MODEL_ACTS)[number]

/** What the panel knows about talking. */
export interface QuickVoice {
  model: SpeechModel
  /** Read the lead's answers aloud. */
  aloud: boolean
}
/** What the panel may ask for besides sound. `mic`: the page of the system's settings where the microphone is allowed. */
export const VOICE_ACTS = ['get', 'stop', 'mic'] as const
export type VoiceAct = (typeof VOICE_ACTS)[number]

export type ListenAnswer = { ok: true } | { ok: false; reason: string; /** Where it can be put right. */ fix?: 'model' | 'mic' }
/** Words so far, or all of them. `trouble`: there will be none. */
export interface Heard { id: string; text: string; done: boolean; trouble?: string }

/** Main to the speech process. */
export type ToSpeech =
  | { kind: 'start'; id: string; dir: string }
  | { kind: 'sound'; id: string; samples: Float32Array }
  | { kind: 'done'; id: string }
  | { kind: 'drop'; id: string }

/** Whether there is anything in it to hear. Given silence, the model makes words up. */
export function anySound(samples: Float32Array): boolean {
  const step = SPEECH_RATE / 20
  let loud = 0
  for (let at = 0; at + step <= samples.length; at += step) {
    let sum = 0
    for (let i = at; i < at + step; i++) sum += samples[i]! * samples[i]!
    if (Math.sqrt(sum / step) > 0.006) loud += 1
    // Three twentieths of a second: shorter than any word, longer than a click.
    if (loud >= 3) return true
  }
  return false
}

/** What was there, and what was said after it. */
export const joined = (before: string, said: string): string => (said === '' ? before : before === '' || /\s$/.test(before) ? before + said : `${before} ${said}`)
