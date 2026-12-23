/**
 * M940. The zoom that panel names, handles and labels are counter-scaled by.
 *
 * `--chrome-scale` and `--far-scale` sit on the world and are inherited, so
 * writing them restyles every element in every panel. Written on every frame of
 * a pinch, that was the largest part of the frame on the CI Mac. While the zoom
 * moves they now hold until the camera has drifted HOLD_RATIO from the value
 * they were set for, and land exactly once it stops. A name is briefly up to a
 * tenth larger or smaller than its resting size, during the movement only.
 *
 * The world's own transform is never held: only the counter-scale is. `camera-paint.ts` applies both (M1021).
 */
export const HOLD_RATIO = 1.1
export const SETTLE_MS = 120

/** The scale to draw with: what was held, until the camera is HOLD_RATIO away from it. */
export function holdScale(held: number, scale: number): number {
  const drift = scale / held
  return drift < HOLD_RATIO && drift > 1 / HOLD_RATIO ? held : scale
}
