/** M1260. Where the panel stands and whether the app's window may close. Pure: `verify:one-voice` runs it in plain node. */
export interface Box { x: number; y: number; width: number; height: number }

/** The windows that are not the app's own. The keyboard being in one says nothing about the person being in the app. */
export const besideTheApp = new WeakSet<object>()

export const PANEL_WIDTH = 560
/** Room under the menu bar, and beside the edge of the screen. */
const GAP = 6
const MIN_HEIGHT = 96
const MAX_HEIGHT = 680

/** Under the menu bar item when that is on this screen, else in the middle at the top. Always whole on the screen. */
export function panelBox(height: number, work: Box, tray: Box | null): Box {
  const tall = Math.round(Math.min(Math.max(MIN_HEIGHT, Number.isFinite(height) ? height : MIN_HEIGHT), MAX_HEIGHT, work.height - 2 * GAP))
  const wide = Math.min(PANEL_WIDTH, work.width - 2 * GAP)
  const middle = tray === null ? null : tray.x + tray.width / 2
  // A menu bar item hidden behind the notch, or not drawn yet, says it is nowhere.
  const under = middle !== null && tray !== null && tray.width > 0 && middle >= work.x && middle <= work.x + work.width
  const x = under && middle !== null ? middle - wide / 2 : work.x + (work.width - wide) / 2
  return {
    x: Math.round(Math.min(Math.max(x, work.x + GAP), work.x + work.width - wide - GAP)),
    y: Math.round(work.y + GAP), width: Math.round(wide), height: tall
  }
}

/** Closing the window would stop the rooms, so with the new window open and work going on it hides. A quit always closes it. */
export const hidesInstead = (now: { one: boolean; going: boolean; quitting: boolean }): boolean => now.one && now.going && !now.quitting
