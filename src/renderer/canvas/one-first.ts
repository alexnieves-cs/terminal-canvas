/** Long after a slow machine has the new window up, and short enough to wait out if it never comes. */
const GIVE_UP_MS = 5000

/**
 * M1277. The app is opening to the One zoom window, so nobody will see the canvas first. Left alone it was laid out
 * and painted whole, and then covered: half of the time it took to get to the floor. So the page is told at once
 * what OneZoom tells it when it mounts (theme.css: the app is not drawn), and the window's own code is asked for now
 * and not by the first render.
 *
 * Not `cover()`: that one takes a key listener added from then on for the new window's, and the canvas has yet to
 * add its own. And it must never be for ever: should the new window neither come nor say
 * that it failed (OneZoomHost), the canvas is there again.
 */
export function openToFloor(load: () => Promise<unknown> = () => import('../one/OneZoom')): void {
  document.body.dataset.oneZoom = ''
  const back = (): void => { if (document.querySelector('.one') === null) delete document.body.dataset.oneZoom }
  // The host asks for it again, and says what went wrong.
  load().catch(back)
  setTimeout(back, GIVE_UP_MS)
}

/* M1277. The startup splash covers the floor too, and went on for two seconds after there was a floor to use. */
let stands = false
const waiting = new Set<() => void>()

/** The floor is drawn, or there are words in its place that somebody has to read. */
export function floorStands(): void { stands = true; for (const w of [...waiting]) w(); waiting.clear() }

/** Calls `then` once when there is something to see in the new window, and at once if there is. With the switch off: never. */
export function whenFloorStands(then: () => void): () => void {
  if (stands) then()
  else waiting.add(then)
  return () => { waiting.delete(then) }
}
