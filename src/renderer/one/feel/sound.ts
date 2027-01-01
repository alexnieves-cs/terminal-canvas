import { heard, LOUDNESS, NOTES, type Note, type SoundWhen } from './notes'
import { RANK, type MomentKind } from './moments'

/** Made here and fetched from nowhere. Nothing exists until the first sound, and the Mac's audio is let go when it has died away. */
let context: AudioContext | null = null
let out: AudioNode | null = null
let rest = 0
let last = -Infinity

function ready(): { ctx: AudioContext; to: AudioNode } {
  if (context === null || out === null) {
    context = new AudioContext()
    // The top is taken off: these are heard beside somebody's work, for a whole day.
    const top = context.createBiquadFilter(), all = context.createGain()
    top.type = 'lowpass'; top.frequency.value = 2600; top.Q.value = 0.3
    all.gain.value = LOUDNESS
    top.connect(all).connect(context.destination)
    out = top
  }
  return { ctx: context, to: out }
}

function strike(ctx: AudioContext, to: AudioNode, n: Note, at: number): void {
  const amp = ctx.createGain()
  amp.gain.setValueAtTime(0.0001, at)
  amp.gain.exponentialRampToValueAtTime(n.loud, at + n.soft)
  amp.gain.exponentialRampToValueAtTime(0.0001, at + n.soft + n.rings)
  amp.connect(to)
  // A struck bar of wood: the note, and a quiet fourth harmonic that is gone at once.
  for (const [times, share, rings] of [[1, 1, n.rings], [4, 0.16, n.rings * 0.18]] as const) {
    const tone = ctx.createOscillator(), part = ctx.createGain()
    tone.type = 'sine'; tone.frequency.value = n.at * times
    part.gain.setValueAtTime(share, at)
    part.gain.exponentialRampToValueAtTime(0.0001, at + n.soft + rings)
    tone.connect(part).connect(amp)
    tone.start(at); tone.stop(at + n.soft + n.rings + 0.05)
    if (times === 1) tone.onended = () => amp.disconnect()
  }
}

async function play(notes: readonly Note[]): Promise<void> {
  try {
    const { ctx, to } = ready()
    window.clearTimeout(rest)
    if (ctx.state !== 'running') await ctx.resume()
    const from = ctx.currentTime + 0.02, ends = Math.max(...notes.map((n) => n.after + n.soft + n.rings))
    for (const n of notes) strike(ctx, to, n, from + n.after)
    rest = window.setTimeout(() => { void ctx.suspend() }, ends * 1000 + 400)
  } catch (e) {
    // No sound card, or one that was taken away: the light and the words have said it.
    console.warn(`no sound: ${String(e)}`)
  }
}

let later: { timer: number; kind: MomentKind } | null = null
/** `when` is asked again when a sound that was put off comes due: it may have been turned off since. */
export function sound(kind: MomentKind, when: () => SoundWhen): void {
  const now = performance.now(), said = heard(kind, when(), document.hasFocus(), now - last)
  if (said === null) return
  if (said.after > 0) {
    // One waits, the one that matters most.
    if (later !== null && RANK.indexOf(later.kind) <= RANK.indexOf(kind)) return
    if (later !== null) window.clearTimeout(later.timer)
    later = { kind, timer: window.setTimeout(() => { later = null; sound(kind, when) }, said.after + 20) }
    return
  }
  last = now
  void play(said.notes)
}
/** What it is like, for somebody who has just turned it on. */
export function sample(): void { last = performance.now(); void play(NOTES['needs-you']!) }
