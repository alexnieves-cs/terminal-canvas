/* Crash test kit: sends a beat, and breaks on command. throw raises past
   every handler, hang busy-loops so pings go unanswered, junk sends values
   its port type refuses. Each should end in a restart, never a stall. */
const cv = document.getElementById('c') as HTMLCanvasElement
const ctx = cv.getContext('2d') as CanvasRenderingContext2D
let n = 0
setInterval(() => { n++; if (!tc.paused) tc.send('beat', Math.sin(n / 3) * 10) }, 250)
function draw(): void {
  requestAnimationFrame(draw)
  const { w, h } = tc.size
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
  ctx.fillStyle = '#0F0F11'; ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#34C3C9'; ctx.beginPath(); ctx.arc(w / 2, h / 2, 10 + 6 * Math.sin(performance.now() / 200), 0, 7); ctx.fill()
}
requestAnimationFrame(draw)
tc.verb('throw', () => { setTimeout(() => { throw new Error('crash-test threw on purpose') }, 0); return 'throwing' })
tc.verb('hang', () => { setTimeout(() => { const end = Date.now() + 6000; while (Date.now() < end) { /* hang */ } }, 0); return 'hanging for 6 s' })
tc.verb('junk', () => { for (let i = 0; i < 30; i++) tc.send('beat', 'not a number'); return 'sent 30 bad values' })
tc.status('beating')
tc.ready()

// A module, so each kit's names stay its own.
export {}
