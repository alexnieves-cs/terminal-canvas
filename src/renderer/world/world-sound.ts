/**
 * M713. The room's sound — OFF unless the person turns it on (Alex's call,
 * 2026-12-08). Pure cue table: a soft sine per beat, synthesised with WebAudio
 * (no fetched file, nothing the CSP refuses), never louder than `GAIN_CAP`.
 */

export const GAIN_CAP = 0.08

export interface Cue {
  /** Hz. */
  freq: number
  ms: number
  gain: number
}

const CUES: Readonly<Record<string, Cue>> = {
  wait: { freq: 660, ms: 220, gain: 0.06 },
  done: { freq: 880, ms: 260, gain: 0.05 },
  stuck: { freq: 196, ms: 300, gain: 0.06 },
  handoff: { freq: 523, ms: 160, gain: 0.04 },
  arrive: { freq: 440, ms: 140, gain: 0.03 }
}

export function soundDefault(): boolean {
  return false
}

export function cueFor(kind: string): Cue | null {
  const c = CUES[kind]
  return c === undefined ? null : { ...c, gain: Math.min(c.gain, GAIN_CAP) }
}

let on = soundDefault()
let ctx: AudioContext | null = null

export function soundOn(): boolean {
  return on
}

export function setSoundOn(next: boolean): void {
  on = next
  if (!next && ctx !== null) { void ctx.close(); ctx = null }
}

/** Play one cue, if sound is on. A browser with no AudioContext is silent, never an error. */
export function playCue(kind: string): void {
  const cue = cueFor(kind)
  if (!on || cue === null || typeof AudioContext === 'undefined') return
  ctx ??= new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.value = cue.freq
  const t = ctx.currentTime
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(cue.gain, t + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + cue.ms / 1000)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + cue.ms / 1000 + 0.05)
}
