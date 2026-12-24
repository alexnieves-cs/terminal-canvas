import { nativeImage, type NativeImage } from 'electron'

/**
 * M1260. The menu bar item's mark: a room in a room, the one zoom. Drawn here
 * rather than kept as a file, because it is black and clear and nothing else: a
 * template image, which macOS paints for a light bar, a dark one and a pressed one.
 */
const SIZE = 18
const SCALE = 2

let made: NativeImage | null = null
export function menuBarMark(): NativeImage {
  if (made !== null) return made
  const n = SIZE * SCALE, bytes = Buffer.alloc(n * n * 4)
  // How much of a pixel lies within `r` of a point: its edge is one pixel soft.
  const within = (x: number, y: number, cx: number, cy: number, r: number): number => Math.min(1, Math.max(0, r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) + 0.5))
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const ring = within(x, y, n / 2, n / 2, 14) - within(x, y, n / 2, n / 2, 11)
    const dot = within(x, y, n / 2 + 2.5, n / 2 + 2.5, 5)
    bytes[(y * n + x) * 4 + 3] = Math.round(255 * Math.max(ring, dot))
  }
  made = nativeImage.createFromBitmap(bytes, { width: n, height: n, scaleFactor: SCALE })
  made.setTemplateImage(true)
  return made
}
