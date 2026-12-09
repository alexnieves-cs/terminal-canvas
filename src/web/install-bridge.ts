import cast from '../../scripts/fixtures/rd-sample/workspace.json'
import shapes from 'virtual:tc-door-shapes'
import { createDemoBridge } from './fake-bridge'
import { installDemoChrome } from './demo-chrome'
import type { Cast } from './demo-layout'
import { createTour, tourWanted, whenReady } from './demo-tour'

/**
 * Lane N (M565). Puts the fake bridge where preload would have put the real
 * one. The cast is the rd-sample fixture's JSON, imported from its own
 * directory so the sample names stay there (its README).
 */
const chrome = installDemoChrome()
const demo = createDemoBridge({ cast: cast as Cast, shapes, notice: chrome.notice, appVersion: __TC_VERSION__ })
window.canvas = demo.bridge
// Read-only, for scripts/demo-smoke.cjs: what each terminal was sent.
;(window as unknown as { tcDemo: { transcript(panelId: string): string } }).tcDemo = { transcript: demo.transcript }

// M827 (ST2). The one-minute tour (demo-tour.ts): once per browser, then from the strip.
const tour = createTour(document, { reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches })
chrome.action('Replay tour', () => tour.start())
if (tourWanted()) whenReady(document, () => tour.start())
;(window as unknown as { tcDemo: { tour: typeof tour } }).tcDemo.tour = tour
