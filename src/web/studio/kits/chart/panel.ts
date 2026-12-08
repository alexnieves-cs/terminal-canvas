/* Chart kit: two series in, lines out. A number wired to a series input
   arrives one at a time and is kept; an array replaces the series. */

const KEEP = 240
const series: Record<'a' | 'b', number[]> = { a: [], b: [] }
const labels: Record<'a' | 'b', string> = { a: 'a', b: 'b' }
const COLORS = { a: '#EDEDEE', b: '#F5A524' }
const cv = document.getElementById('c') as HTMLCanvasElement
const lg = document.getElementById('lg') as HTMLDivElement
const ctx = cv.getContext('2d') as CanvasRenderingContext2D
lg.style.cssText = 'position:absolute;left:14px;bottom:8px;display:flex;gap:14px;color:#A0A0A6'
let dirty = true

function take(k: 'a' | 'b', v: unknown): void {
  if (Array.isArray(v)) series[k] = v.slice(-KEEP) as number[]
  else if (typeof v === 'number') { series[k].push(v); if (series[k].length > KEEP) series[k].shift() }
  dirty = true
}
tc.input('a', (v) => take('a', v))
tc.input('b', (v) => take('b', v))
tc.verb('clear', () => { series.a = []; series.b = []; dirty = true; return 'cleared' })
tc.verb('label', (args) => {
  const [k, ...rest] = args
  if (k !== 'a' && k !== 'b') return 'tc chart label a|b <words>'
  labels[k] = rest.join(' ').slice(0, 24) || k
  dirty = true
  return `${k} is "${labels[k]}"`
})

function draw(): void {
  const { w, h } = tc.size
  const dpr = devicePixelRatio || 1
  if (cv.width !== w * dpr || cv.height !== h * dpr) { cv.width = w * dpr; cv.height = h * dpr; cv.style.width = `${w}px`; cv.style.height = `${h}px` }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  const all = [...series.a, ...series.b]
  const top = 14, bot = h - 34, left = 40, right = w - 14
  let lo = all.length ? Math.min(...all) : 0
  let hi = all.length ? Math.max(...all) : 1
  if (hi - lo < 1e-9) { hi += 1; lo -= 1 }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad
  ctx.strokeStyle = '#232326'; ctx.lineWidth = 1; ctx.fillStyle = '#717177'; ctx.font = '11px Instrument Sans, system-ui'
  for (let i = 0; i <= 2; i++) {
    const y = top + ((bot - top) * i) / 2
    ctx.beginPath(); ctx.moveTo(left, y + 0.5); ctx.lineTo(right, y + 0.5); ctx.stroke()
    const val = hi - ((hi - lo) * i) / 2
    ctx.fillText(Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(1), 6, y + 4)
  }
  for (const k of ['b', 'a'] as const) {
    const s = series[k]
    if (s.length < 2) continue
    ctx.strokeStyle = COLORS[k]; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'
    ctx.beginPath()
    s.forEach((v, i) => { const x = left + ((right - left) * i) / (KEEP - 1) + (right - left) * (1 - (s.length - 1) / (KEEP - 1)); const y = bot - ((v - lo) / (hi - lo)) * (bot - top); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y) })
    ctx.stroke()
    const last = s[s.length - 1]
    ctx.fillStyle = COLORS[k]; ctx.beginPath(); ctx.arc(right, bot - ((last - lo) / (hi - lo)) * (bot - top), 2.6, 0, 7); ctx.fill()
  }
  lg.innerHTML = (['a', 'b'] as const).filter((k) => series[k].length).map((k) => `<span><i style="display:inline-block;width:10px;height:2px;margin-right:6px;vertical-align:middle;background:${COLORS[k]}"></i>${labels[k]} ${fmt(series[k][series[k].length - 1])}</span>`).join('')
}
const fmt = (n: number): string => (Math.abs(n) >= 100 ? n.toFixed(0) : Math.abs(n) >= 10 ? n.toFixed(1) : n.toFixed(2))

function frame(): void { if (dirty && !tc.paused) { dirty = false; draw() } requestAnimationFrame(frame) }
tc.onResize(() => { dirty = true })
requestAnimationFrame(frame)
tc.status('live')
tc.ready()

// A module, so each kit's names stay its own.
export {}
