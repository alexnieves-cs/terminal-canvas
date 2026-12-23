/**
 * M1041. The numbers of the canvas ground, once: the shader is written from them
 * (ground-painter.ts) and `verify:eight:material eight.contrast.2` runs the same sum to find
 * the brightest and deepest the ground can get, which is what text is measured on.
 */
import type { EightTheme, Mark, Rgb } from './palette'

/** The light an agent throws. More saturated than its mark: this is spread over 300px and mixed with paper. */
export const LIGHT_RGB: Record<Mark, Rgb> = {
  build: [0.18, 0.5, 1],
  check: [0.56, 0.36, 1],
  need: [1, 0.68, 0.12],
  done: [0.16, 0.78, 0.42],
  fail: [1, 0.36, 0.3],
  idle: [0.6, 0.66, 0.78]
}
/** The glow along the bottom edge drifts between these, whatever the agents do. */
export const BASE_RGB: readonly Rgb[] = [[0.2, 0.5, 1], [0.55, 0.36, 1], [0.2, 0.8, 0.95], [1, 0.45, 0.66]]
/** The wave that leaves an accepted piece of work. */
export const WAVE_RGB: Rgb = [0.16, 0.78, 0.42]

export interface GroundMix { paper: Rgb; tint: number; amount: number; dot: Rgb; dotAmount: number }
/** `tint`: how far a light keeps its own colour. `amount`: how far the paper may move towards it. */
export const GROUND: Record<EightTheme, GroundMix> = {
  light: { paper: [0.972, 0.98, 0.996], tint: 0.62, amount: 0.62, dot: [0.3, 0.38, 0.55], dotAmount: 0.24 },
  dark: { paper: [0.055, 0.059, 0.075], tint: 0.62, amount: 0.58, dot: [0.8, 0.86, 1], dotAmount: 0.19 }
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** The ground under light of colour `k` at strength 0..1. The shader's `lit()`, in TypeScript. */
export function litGround(theme: EightTheme, k: Rgb, strength: number): Rgb {
  const g = GROUND[theme]
  const lit: Rgb = theme === 'light' ? mix([1, 1, 1], k, g.tint) : [k[0] * g.tint, k[1] * g.tint, k[2] * g.tint]
  return mix(g.paper, lit, strength * g.amount)
}
