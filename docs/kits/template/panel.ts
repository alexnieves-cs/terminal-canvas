/* My kit: the template from docs/kits.md. It takes numbers on `value`,
   draws the last one large with a line of the last 120 under it, and sends
   the highest so far on `peak` each time it rises. `tc mykit reset` clears it.
   Rename the folder, `name`, `title` and the verb space before you change
   anything else, then run: npm run kit:try -- <name> */

const KEEP = 120
let values: number[] = []
let peak = -Infinity
let dirty = true

const cv = document.getElementById('c') as HTMLCanvasElement
const ctx = cv.getContext('2d') as CanvasRenderingContext2D

// Inputs: one handler per input port in kit.json.
tc.input('value', (v) => {
  if (typeof v !== 'number') return
  if (values.length === 0) tc.status('live')
  values.push(v)
  if (values.length > KEEP) values.shift()
  // Outputs: send only what kit.json declares, in its type.
  if (v > peak) { peak = v; tc.send('peak', peak) }
  dirty = true
})

// Verbs: "mykit.reset" in kit.json is registered here as "reset".
tc.verb('reset', () => {
  values = []
  peak = -Infinity
  dirty = true
  tc.status('waiting for values')
  return 'cleared'
})

function draw(): void {
  const { w, h } = tc.size
  const dpr = devicePixelRatio || 1
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr)
    cv.style.width = `${w}px`; cv.style.height = `${h}px`
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const last = values[values.length - 1]
  ctx.fillStyle = '#EDEDEE'
  ctx.font = '600 34px system-ui, sans-serif'
  ctx.fillText(last === undefined ? 'no value yet' : last.toFixed(2), 16, 48)
  ctx.fillStyle = '#A0A0A6'
  ctx.font = '12px system-ui, sans-serif'
  ctx.fillText(Number.isFinite(peak) ? `highest ${peak.toFixed(2)}` : 'wire a number into value', 16, 70)
  if (values.length > 1) {
    const lo = Math.min(...values)
    const span = Math.max(...values) - lo || 1
    const top = 86, bot = h - 14
    ctx.strokeStyle = '#F5A524'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    values.forEach((v, i) => {
      const x = 16 + ((w - 32) * i) / (KEEP - 1)
      const y = bot - ((v - lo) / span) * (bot - top)
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
    })
    ctx.stroke()
  }
}

// Draw only when something changed, and never while paused.
function frame(): void {
  if (dirty && !tc.paused) { dirty = false; draw() }
  requestAnimationFrame(frame)
}
tc.onResize(() => { dirty = true })
tc.onPause((paused) => { if (!paused) dirty = true })
requestAnimationFrame(frame)

tc.status('waiting for values')
// Last: inputs and verbs are registered and the first frame is on its way.
tc.ready()

// A module, so this kit's names stay its own.
export {}
