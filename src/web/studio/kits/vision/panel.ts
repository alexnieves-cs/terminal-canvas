/* Vision kit. No model in the prototype: color and shape rules over a
   192x108 copy of each frame, which is enough to find roofs, pools and
   courts in an aerial pass. It draws what it found, and sends the boxes and
   the counts on. The real kit swaps the rules for a small detector; the
   ports stay the same. */

const W = 192, H = 108
const cv = document.getElementById('c') as HTMLCanvasElement
const ctx = cv.getContext('2d') as CanvasRenderingContext2D
const small = document.createElement('canvas'); small.width = W; small.height = H
const sctx = small.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
let latest: ImageBitmap | null = null
let busy = false
let last = 0
let seen = 0
let boxes: Box[] = []
interface Box { x: number; y: number; w: number; h: number; label: string }

function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d > 0) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx / 255]
}

/** 0 nothing, 1 roof-like, 2 pool-like, 3 court-like */
function classify(r: number, g: number, b: number): number {
  const [h, s, v] = hsv(r, g, b)
  if (h >= 175 && h <= 215 && s > 0.35 && v > 0.55) return 2
  if (h >= 190 && h <= 235 && s > 0.22 && v > 0.3 && v <= 0.7) return 3
  if ((s < 0.16 && v > 0.52) || (v > 0.82 && s < 0.25)) return 1
  if (h >= 0 && h <= 22 && s > 0.35 && v > 0.42 && v < 0.85) return 1
  return 0
}

function detect(bmp: ImageBitmap): Box[] {
  sctx.drawImage(bmp, 0, 0, W, H)
  const px = sctx.getImageData(0, 0, W, H).data
  const cls = new Uint8Array(W * H)
  for (let i = 0; i < W * H; i++) cls[i] = classify(px[i * 4], px[i * 4 + 1], px[i * 4 + 2])
  const seenPx = new Uint8Array(W * H)
  const out: Box[] = []
  const stack: number[] = []
  for (let i = 0; i < W * H; i++) {
    if (!cls[i] || seenPx[i]) continue
    const c = cls[i]
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0
    stack.push(i); seenPx[i] = 1
    while (stack.length) {
      const j = stack.pop() as number
      const x = j % W, y = (j / W) | 0
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      for (const k of [j - 1, j + 1, j - W, j + W]) {
        if (k < 0 || k >= W * H || seenPx[k] || cls[k] !== c) continue
        if ((k === j - 1 && x === 0) || (k === j + 1 && x === W - 1)) continue
        seenPx[k] = 1; stack.push(k)
      }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1
    const fill = n / (bw * bh), aspect = Math.max(bw, bh) / Math.min(bw, bh)
    if (c === 1 && n >= 6 && n <= 160 && fill > 0.5 && aspect < 2.6) out.push({ x: x0 / W, y: y0 / H, w: bw / W, h: bh / H, label: 'roof' })
    else if (c === 2 && n >= 2 && n <= 40 && fill > 0.4) out.push({ x: x0 / W, y: y0 / H, w: bw / W, h: bh / H, label: 'pool' })
    else if (c === 3 && n >= 20 && fill > 0.45 && aspect < 3.5) out.push({ x: x0 / W, y: y0 / H, w: bw / W, h: bh / H, label: 'court' })
    if (out.length >= 400) break
  }
  return out
}

function draw(bmp: ImageBitmap): void {
  const { w, h } = tc.size
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h }
  ctx.drawImage(bmp, 0, 0, w, h)
  ctx.lineWidth = 1.5
  ctx.font = '600 10px Instrument Sans, system-ui'
  for (const b of boxes) {
    const x = b.x * w, y = b.y * h, bw = Math.max(4, b.w * w), bh = Math.max(4, b.h * h)
    const col = b.label === 'roof' ? 'rgba(255,255,255,.9)' : '#F7B955'
    ctx.strokeStyle = col; ctx.strokeRect(x, y, bw, bh)
    if (b.label !== 'roof' || bw > 22) { ctx.fillStyle = col; const tw = ctx.measureText(b.label).width + 8; ctx.fillRect(x - 0.75, y - 14, tw, 13); ctx.fillStyle = '#111'; ctx.fillText(b.label, x + 3, y - 4) }
  }
}

tc.input('frames', (v) => { latest?.close(); latest = v as ImageBitmap })
tc.verb('rules', () => 'roof: grey, white or red-brown, compact; pool: bright cyan; court: blue, large')

function loop(): void {
  requestAnimationFrame(loop)
  const now = performance.now()
  if (tc.paused || busy || !latest || now - last < 160) return
  busy = true; last = now
  const bmp = latest; latest = null
  boxes = detect(bmp)
  draw(bmp)
  bmp.close()
  const roofs = boxes.filter((b) => b.label === 'roof').length
  const pools = boxes.filter((b) => b.label === 'pool').length
  seen += boxes.length
  tc.send('boxes', boxes)
  tc.send('count', boxes.length)
  tc.send('roofs', roofs)
  tc.send('pools', pools + boxes.filter((b) => b.label === 'court').length)
  busy = false
}
setInterval(() => tc.status(`finding, ${boxes.length} in view`), 1000)
requestAnimationFrame(loop)
tc.ready()

// A module, so each kit's names stay its own.
export {}
