/**
 * M920. The turn itself, as numbers. No three, no React: `verify:movement`
 * runs it in plain node.
 *
 * The window is not photographed and swapped for a picture. The live DOM is
 * laid over the watch case drawn behind it by the SAME camera matrix, so its
 * edges stay on the case's edges for the whole turn and the terminals in it
 * never stop. A transform is not a layout change: no panel is measured again,
 * so no agent is sent a resize.
 */
export const FOV = 26
/** The case as wide as the window is: 13.6 tall in a landscape window, so the plate always fits inside it. */
export const CASE_W = 21.6
export const CASE_H = 13.6
/** How far in front of the case's middle the window's face sits. */
export const FACE_Z = 0.31
export const TURN_MS = 1150
/** Reduce Motion: a cross-fade, no rotation at all. */
export const FADE_MS = 160

export function caseSize(vw: number, vh: number): { w: number; h: number } {
  const a = vw / Math.max(1, vh)
  return a >= CASE_W / CASE_H ? { w: CASE_H * a, h: CASE_H } : { w: CASE_W, h: CASE_W / a }
}

/** The camera distance at which the window's face fills the view exactly: a turn begins and ends here, on the pixel. */
export function flushDistance(h: number): number {
  return h / 2 / Math.tan((FOV * Math.PI) / 360) + FACE_Z
}

export const ease = (t: number): number => { const c = Math.min(1, Math.max(0, t)); return c * c * c * (c * (c * 6 - 15) + 10) }

/** 0 with the window facing you, 1 with its back to you. */
export function turnedBy(yaw: number): number {
  return (1 - Math.cos(yaw)) / 2
}

/**
 * The CSS transform that lays a `vw × vh` element, origin top left, over the
 * face of the case. `m` is projection × view × board, column-major as three
 * keeps it. `facing` is false once the back is towards the camera.
 */
export function faceTransform(m: ArrayLike<number>, vw: number, vh: number, w: number, h: number): { css: string; facing: boolean; m: number[] } {
  const e = (i: number): number => m[i] as number
  const col = (r: number): [number, number, number] => [
    (e(r) * w) / vw,
    (-e(4 + r) * h) / vh,
    (-e(r) * w) / 2 + (e(4 + r) * h) / 2 + e(8 + r) * FACE_Z + e(12 + r)
  ]
  const x = col(0)
  const y = col(1)
  const k = col(3)
  const X = x.map((v, i) => ((v + (k[i] as number)) / 2) * vw)
  const Y = y.map((v, i) => (((k[i] as number) - v) / 2) * vh)
  const d = k[2]
  const out = [X[0], Y[0], 0, k[0], X[1], Y[1], 0, k[1], 0, 0, d, 0, X[2], Y[2], 0, k[2]].map((v) => {
    const n = (v as number) / d
    return Math.abs(n) < 1e-9 ? 0 : n
  })
  // The face's own corners on screen, wound the way they are when it faces you.
  const at = (px: number, py: number): [number, number] => {
    const q = (out[3] as number) * px + (out[7] as number) * py + 1
    return [((out[0] as number) * px + (out[4] as number) * py + (out[12] as number)) / q, ((out[1] as number) * px + (out[5] as number) * py + (out[13] as number)) / q]
  }
  const [o, a, b] = [at(0, 0), at(vw, 0), at(0, vh)]
  const facing = (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) > 0
  return { css: `matrix3d(${out.map((v) => +v.toFixed(9)).join(',')})`, facing, m: out }
}

/** The nearest rest angle to where a throw is heading: every half turn is one face or the other. */
export function restOf(yaw: number, velocity = 0): number {
  return Math.round((yaw + Math.min(1, Math.max(-1, velocity * 0.1))) / Math.PI) * Math.PI
}

export const isBack = (rest: number): boolean => Math.abs(Math.round(rest / Math.PI)) % 2 === 1
