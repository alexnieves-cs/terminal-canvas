import type { TerminalPicture } from '@renderer/terminal/picture'

/** M1121. One terminal's picture on a 2D canvas: letters at a readable size, the newest at the bottom, cut at the right. */

export interface PaintBox { width: number; height: number }

/** Below this nobody reads it at a glance, so a wider line is cut at the right instead: a line's start says most. */
const SMALLEST = 11
const LARGEST = 14
/** Letters that let the longest line in, `cols` wide, within those two. */
export function letterSize(box: PaintBox, cols: number): number {
  return Math.round(Math.min(LARGEST, Math.max(SMALLEST, (box.width - PAD * 2) / Math.max(1, cols) / 0.6)) * 2) / 2
}
/** As many rows as there could be space for. Which of them are drawn waits for the letter size. */
export const mostRows = (box: PaintBox): number => rowsIn(box, SMALLEST)
const widest = (rows: TerminalPicture['rows']): number => Math.max(1, ...rows.map((runs) => { const r = runs[runs.length - 1]; return r === undefined ? 0 : r.col + r.text.trimEnd().length }))
export const PAD = 12
export const LINE = 1.4
export const rowsIn = (box: PaintBox, size: number): number => Math.max(1, Math.floor((box.height - PAD * 2) / (size * LINE)))

export function paint(canvas: HTMLCanvasElement, box: PaintBox, picture: TerminalPicture, look: { font: string; ground: string; ink: string }): void {
  // More than two device pixels to one costs four times the memory for a difference nobody sees at this size.
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const w = Math.round(box.width * ratio)
  const h = Math.round(box.height * ratio)
  // Setting a size clears the canvas and drops its memory, so only when it changed.
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
  const g = canvas.getContext('2d')
  if (g === null) return
  const size = letterSize(box, widest(picture.rows))
  const step = size * LINE
  g.setTransform(ratio, 0, 0, ratio, 0, 0)
  g.fillStyle = look.ground
  g.fillRect(0, 0, box.width, box.height)
  g.textBaseline = 'middle'
  const plain = `${size}px ${look.font}`
  g.font = plain
  const cell = g.measureText('MMMMMMMMMM').width / 10
  const rows = picture.rows.slice(-rowsIn(box, size))
  let font = plain
  rows.forEach((runs, y) => {
    const top = PAD + y * step
    for (const run of runs) {
      const x = PAD + run.col * cell
      if (x > box.width) break
      if (run.bg !== null) { g.fillStyle = run.bg; g.fillRect(x, top, Math.ceil([...run.text].length * cell), Math.ceil(step)) }
      const want = run.bold ? `600 ${plain}` : plain
      if (want !== font) { g.font = want; font = want }
      g.globalAlpha = run.dim ? 0.6 : 1
      g.fillStyle = readable(run.fg ?? look.ink, run.bg ?? look.ground, look.ink)
      g.fillText(run.text, x, top + step / 2)
    }
    g.globalAlpha = 1
  })
}

/** Letters this small need more than the 3:1 a program's yellow on white often gets. */
const ENOUGH = 4.5
const known = new Map<string, string>()

/** A program's colour, moved towards the ink only as far as it takes to be read on what is behind it. */
export function readable(colour: string, behind: string, ink: string): string {
  const key = `${colour} ${behind} ${ink}`
  const had = known.get(key)
  if (had !== undefined) return had
  const [from, back, to] = [rgb(colour), rgb(behind), rgb(ink)]
  let answer = colour
  if (from !== null && back !== null && to !== null && contrast(from, back) < ENOUGH) {
    // Towards the ink, and where the program painted a ground of its own that the ink is no better on, black or white.
    const end = [to, [0, 0, 0], [255, 255, 255]].find((c) => contrast(c, back) >= ENOUGH) ?? to
    for (let k = 1; k <= 10; k += 1) {
      const mixed = from.map((c, i) => Math.round(c + ((end[i] ?? 0) - c) * k / 10))
      answer = `rgb(${mixed.join(',')})`
      if (contrast(mixed, back) >= ENOUGH) break
    }
  }
  // A program can use any of sixteen million colours, and this must not keep them all.
  if (known.size > 2000) known.clear()
  known.set(key, answer)
  return answer
}
function rgb(colour: string): number[] | null {
  const short = /^#([\da-f])([\da-f])([\da-f])$/i.exec(colour)
  const long = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})/i.exec(colour)
  const parts = short?.slice(1).map((c) => c + c) ?? long?.slice(1)
  return parts?.map((c) => parseInt(c, 16)) ?? null
}
const light = (c: number[]): number => c.reduce((sum, v, i) => {
  const s = v / 255
  return sum + (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4) * ([0.2126, 0.7152, 0.0722][i] ?? 0)
}, 0)
export const contrast = (a: number[], b: number[]): number => {
  const [x, y] = [light(a), light(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
