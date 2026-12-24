/**
 * M1260. NOBODY SEES THIS WINDOW, said by main and not by Chromium, which has
 * been told nothing (`unseen` in main/voice-panel.ts says why). So the page says
 * it to itself: everything that draws already stops for `document.hidden`, and
 * the moving styles stop here. What works on a timer goes on.
 */
const MARK = 'one-away'

export function setAway(on: boolean): void {
  const was = Object.hasOwn(document, 'hidden')
  if (on === was) return
  if (on) {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    const still = document.createElement('style')
    still.id = MARK
    still.textContent = '*, *::before, *::after { animation-play-state: paused !important; }'
    document.head.append(still)
  } else {
    // Own properties over the document's real ones, so taking them away is the whole way back.
    Reflect.deleteProperty(document, 'hidden')
    Reflect.deleteProperty(document, 'visibilityState')
    document.getElementById(MARK)?.remove()
  }
  document.dispatchEvent(new Event('visibilitychange'))
}
