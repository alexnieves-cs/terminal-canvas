/* M1262. Runs on the sound's own thread. Hands over a tenth of a second at a time, and what is left when it is told to end. */
class Ear extends AudioWorkletProcessor {
  constructor() {
    super()
    this.piece = new Float32Array(sampleRate / 10)
    this.at = 0
    this.over = false
    this.port.onmessage = () => { this.hand(); this.over = true; this.port.postMessage(null) }
  }
  hand() {
    if (this.at === 0) return
    const piece = this.piece.slice(0, this.at)
    this.at = 0
    this.port.postMessage(piece, [piece.buffer])
  }
  process([input]) {
    for (const v of input[0] ?? []) { this.piece[this.at++] = v; if (this.at === this.piece.length) this.hand() }
    return !this.over
  }
}
registerProcessor('tc-ear', Ear)
