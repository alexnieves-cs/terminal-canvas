/**
 * M922. The watch's tick. Off until a person turns it on, every time the app
 * starts: a desk full of agents that began ticking by itself is a fault, not a
 * feature.
 *
 * Each beat of a working agent is one short, quiet knock, placed left to right
 * as it stands on the plate, so a busy crew is a texture and a silent room
 * means nobody is working. Made here with two filters and a burst of noise; the
 * CSP allows no fetched file and none is needed.
 */
let context: AudioContext | null = null
let noise: AudioBuffer | null = null
let last = 0

/** Must be called from a press: a browser starts no sound without one. */
export function startSound(): void {
  context ??= new AudioContext()
  if (noise === null) {
    noise = context.createBuffer(1, Math.round(context.sampleRate * 0.03), context.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.12))
  }
  void context.resume()
}

export function stopSound(): void {
  void context?.suspend()
}

/** `voice` gives each agent its own small bell of a pitch, the same one every time. */
export function tick(voice: number, pan: number): void {
  if (context === null || noise === null || context.state !== 'running') return
  const at = context.currentTime
  // Two dozen agents on the beat would be a buzz: one knock every 14 ms at most.
  if (at - last < 0.014) return
  last = at
  const source = context.createBufferSource()
  source.buffer = noise
  const band = context.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 2400 + (voice % 7) * 330
  band.Q.value = 5
  const gain = context.createGain()
  gain.gain.value = 0.09
  const side = context.createStereoPanner()
  side.pan.value = pan * 0.7
  source.connect(band).connect(gain).connect(side).connect(context.destination)
  source.start(at)
  source.onended = () => side.disconnect()
}
