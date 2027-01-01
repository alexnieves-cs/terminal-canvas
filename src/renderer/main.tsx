import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import './fonts/fonts.css'
import './styles.css'
// M700. The Strip bay tokens load LAST, so they win over styles.css by order.
import './tokens.css'
import type { CanvasState } from '@shared/layout-schema'
import type { PresetTemplate } from '@shared/ipc-contract'
import { DEFAULT_CAMERA } from '@shared/layout-schema'
import { NO_DATA_COLLECTION } from '@shared/telemetry-collection'
import { App } from './App'
import { namedInRooms } from './canvas/yours-guard'
import { installDropGuard } from './drop-guard'
import { installLinuxKeys } from './linux-keys'
import { installCoverGate } from './covered'
import { LAST_VERSION_KEY, type StartupInput } from './canvas/splash'
import { stampBootTheme } from './canvas/useTheme'
import { noteBootIssue } from './session/boot-issues'
import { connectAgentWorld } from './feed/agent-world-store'
import { captureBootSpawns } from './session/boot-spawns'
import { openToFloor } from './canvas/one-first'

// Installed before React mounts, and never uninstalled: an unhandled file drop
// navigates the renderer, which kills every PTY in the window. Nothing about
// that is React's concern, so it does not live in a component's effect.
installDropGuard()

// M886. On Linux, Ctrl stands for ⌘ (Ctrl+Shift in a terminal or field):
// shared/linux-keys.ts has the decision. Before the first listener, for the
// same reason as the drop guard: it is the page's, not a component's.
installLinuxKeys()

// M1100. After the translation above and before every other key listener.
installCoverGate()
installCoverGate(document, 'earlier')

const container = document.getElementById('root')
if (!container) throw new Error('#root missing from index.html')

/**
 * What Cmd+N spawns, pushed by main and caught BEFORE React exists.
 *
 * The subscription is at module scope, ahead of boot()'s first await, and the
 * ordering that makes it work is a guarantee rather than a wider race window:
 * module script evaluation finishes before the page's load event, and main
 * sends PRESET_DEFAULT from did-finish-load, which follows that load event.
 * boot() then awaits TWO IPC round trips (layout.load, pty.list) before the
 * first render, so Canvas.tsx's own subscription — inside an effect, at least
 * two macrotask hops later — does not exist yet when the push arrives. It
 * subscribed, the event landed with no listener, and nothing ever re-pushed:
 * a hand-edited "defaultPresetId": "claude" gave a login shell forever, with
 * nothing in any log, because makePanel's fallback is byte-identical to the
 * built-in shell preset that the default usually is.
 *
 * Never unsubscribed: it lives exactly as long as the page does, and a later
 * re-push (the presets or the default changing at runtime) has to keep
 * arriving. Canvas KEEPS its own subscription for that case — this one only
 * has to win the boot race, and the template it caught reaches Canvas as a
 * prop, the same way `initial` and `liveSessionIds` do.
 */
let defaultTemplate: PresetTemplate | undefined
window.canvas.preset.onDefault((template) => {
  defaultTemplate = template
})

// The world feed, for the same race: subscribed before boot()'s first await so
// a push that lands during load reaches the store. Never disconnected.
connectAgentWorld(window.canvas)

// And for spawns: a `tc open` that lands before Canvas subscribes is queued
// until useHistoryVerbs claims it (session/boot-spawns.ts says why).
captureBootSpawns(window.canvas.preset)

// The starting canvas is awaited BEFORE the first render rather than loaded in
// an effect afterwards. useState is synchronous, so an async initial state
// would mean rendering an empty canvas first and running the whole tiering
// pass against it. The window is `show: false` until ready-to-show, so one IPC
// round trip is invisible.
//
// The side benefit outlives the reason: a Canvas that RECEIVES its starting
// state can be mounted by verify:panels against a known layout, instead of
// against whatever a hardcoded constant happens to say.
// The theme is stamped BEFORE the first await: the window shows on its first
// paint, which is long before React, and an unstamped root is the LIGHT theme
// — a pale frame ahead of a dark splash. The OS preference is the first guess;
// the setting refines it below, still ahead of the first render.
stampBootTheme('system')

async function boot(): Promise<void> {
  // M112. The renderer's Sentry, gated on the bridge field main stamped. Off
  // (the default) installs nothing — no global handlers, no console patching
  // — so a process that will never send never sees a byte. Inside boot()
  // rather than a top-level await: main.tsx is a module evaluated before
  // React exists, and a top-level await here would delay the Cmd+N
  // subscription above by an unknown amount, reopening the exact race that
  // subscription's own comment documents.
  if (window.canvas.telemetry.enabled) {
    // No `ipcMode` here: it is a main-process-only option (real 7.18.0
    // types put it on `ElectronMainOptions`, not `ElectronRendererOptions`)
    // and main already pinned Classic in its own sentryInit call. What DOES
    // belong on this side of that pairing is `preload/index.ts`'s
    // `hookupIpc()` (fix round 1, CRITICAL): without it `window.__SENTRY_IPC__`
    // is never exposed into this world, and this init() would fall back to
    // fetching `sentry-ipc://…` — refused by the CSP with no error.
    //
    // Fix round 1 (review, CRITICAL, second half): `defaultIntegrations:
    // false` with no `integrations` here installed NOTHING — not even the
    // global error/rejection handlers an error-reporting SDK exists for.
    // `globalHandlersIntegration` is the one this process actually needs;
    // it is a real export of this SDK's renderer entry (confirmed against
    // the installed package, re-exported from `@sentry/browser`).
    const { init, globalHandlersIntegration } = await import('@sentry/electron/renderer')
    // M804: the same everything-off `dataCollection` main passes (SDK 8's
    // defaults collect every category).
    init({ defaultIntegrations: false, integrations: [globalHandlersIntegration()], dataCollection: NO_DATA_COLLECTION, beforeBreadcrumb: () => null })
  }

  // M1277. Asked for together: one after the other, each waited for an answer that had nothing to do with it. Each is
  // awaited where its own failure is handled below, and one that fails before that is not an unhandled rejection.
  const ask = <T,>(read: () => Promise<T>): Promise<T> => { const answer = (async () => read())(); answer.catch(() => undefined); return answer }
  const asked = { layout: ask(() => window.canvas.layout.load()), sessions: ask(() => window.canvas.pty.list()), workspaces: ask(() => window.canvas.workspace.list()), settings: ask(() => window.canvas.settings.list()), lanes: ask(() => window.canvas.worktree.list()), chats: ask(() => window.canvas.agentSession.list()) }
  // Without a workspace to show, the new window never comes.
  void Promise.all([asked.settings, asked.workspaces]).then(([rows, spaces]) => { if (rows.some((r) => r.id === 'labs.oneZoom' && r.value === true) && spaces.some((w) => w.active)) openToFloor() }, () => undefined)

  // A failed load must still open a WORKING canvas. parseLayout never throws
  // and the store's initial() is built not to throw, precisely so a corrupt
  // file degrades instead of failing — but the IPC hop between them had no
  // such guarantee, and a rejection here means React never mounts and the
  // user gets a permanently blank window on the first frame. That is not
  // hypothetical: an unregistered layout:load handler produced exactly this
  // symptom in verify:canvas while M4b was being built.
  let initial: CanvasState
  try {
    initial = await asked.layout
  } catch (error: unknown) {
    console.error('[layout] could not load the saved canvas; opening a fresh one', error)
    noteBootIssue('The saved canvas could not be read, so a fresh one opened in its place.')
    // Empty panels, not a constructed fallback: Canvas already knows what an
    // empty canvas means (firstRunPanels()), so this reuses that path instead
    // of inventing a second "what does no data look like" decision.
    initial = { panels: [], groups: [], camera: { ...DEFAULT_CAMERA }, selectedId: null, focusedId: null, bookmarks: [], runs: [] }
  }
  // Which panels already have a process behind them.
  //
  // THE RULE THIS SETTLES: dormancy is about SPAWNING, not attaching. A panel
  // with a live tmux session has nothing to spawn, so M4b's "restored panels
  // are dormant" rule does not apply to it — it reattaches when tiering makes
  // it live, exactly as an M3 panel does, and LIVE_BUDGET still caps how many
  // at once. A panel with no live session restores dormant exactly as before.
  //
  //   dormant       — has no process yet; a click is what creates one.
  //   reattachable  — has a process; it only needs a client.
  //
  // This does not disturb lod.ts's "dormancy outranks focus" rule, because a
  // reattachable panel is not dormant and never consults that precedence.
  let liveSessionIds = new Set<string>()
  try {
    const sessions = await asked.sessions
    liveSessionIds = new Set(sessions.map((s) => s.panelId))
  } catch (error: unknown) {
    // An empty set means "everything restores dormant" — the M4b behaviour,
    // which is the safe direction to fail in: it spawns nothing.
    console.warn('[boot] could not list live sessions; restoring every panel dormant', error)
    noteBootIssue('This app could not ask which sessions were still running, so every terminal was restored stopped. Some may still be running; starting one reconnects it.')
  }

  // Every panel id in every workspace, not just the active one.
  //
  // nextIdRef seeds from this. Seeding from `initial.panels` alone was correct
  // while there was exactly one workspace and is a defect the moment there is
  // more than one: PanelId doubles as the tmux session name, so Cmd+N in
  // workspace B could mint an id workspace A is already using, and the second
  // panel to go live would attach to the first one's process — with nothing
  // visibly wrong on either panel. This is the id-collision defect M4a fixed
  // by removing length-derived ids, reachable again through a door M4a could
  // not see.
  let allPanelIds: string[] = initial.panels.map((p) => p.id)
  try {
    const rows = await asked.workspaces
    allPanelIds = rows.flatMap((w) => [...w.panelIds, ...(w.namedByTasks ?? [])])
    allPanelIds = [...allPanelIds, ...await namedInRooms(rows.map((w) => w.id))]
  } catch (error: unknown) {
    // Degrades to the active workspace's ids — the M4b behaviour — or, when only
    // the rooms fail, to every workspace's without what a room still names. The failure
    // direction matters: a SHORTER list can collide, so this is logged loudly
    // rather than swallowed.
    console.warn('[boot] could not read every workspace and its rooms; ids may seed too low', error)
  }
  // And every LIVE session's id, panel or not. A session can outlive the
  // panel that named it (a reload that lands before the layout save, a kill
  // that lost its race), and a counter seeded from the layout alone mints
  // that id again: the new panel attaches to the old process, banner,
  // modes and all, with nothing visibly wrong (verify:panels ctx.panel.1).
  allPanelIds = [...allPanelIds, ...liveSessionIds]
  // M1409. And every conversation main still holds, as a window loaded again in the middle of a start leaves one with no
  // panel; and every one a folder is kept for. A folder outlives its task's workspace and is found by the
  // conversation's id, so a new task that took the id was put to work among the old one's files.
  for (const read of [async () => (await asked.chats).map((c) => c.id), async () => (await asked.lanes).map((w) => w.panelId)]) {
    try { allPanelIds = [...allPanelIds, ...await read()] } catch (error: unknown) { console.warn('[boot] could not read every conversation and folder; ids may seed too low', error) }
  }

  // The startup splash's inputs, resolved here for the same reason as the
  // layout: useState is synchronous, and a splash decided in an effect would
  // paint one frame of bare canvas first. Every failure reads as "on" with no
  // history — the harness flag, not a failed read, is what keeps suites still.
  let startupEnabled = true
  try {
    const rows = await asked.settings
    const row = rows.find((r) => r.id === 'appearance.startupAnimation')
    if (row !== undefined && row.value === false) startupEnabled = false
    stampBootTheme(rows.find((r) => r.id === 'appearance.theme')?.value)
  } catch { /* the default stands */ }
  let lastVersion: string | null = null
  try { lastVersion = window.localStorage.getItem(LAST_VERSION_KEY) } catch { /* storage unavailable */ }
  const startup: StartupInput = {
    enabled: startupEnabled,
    harnessOff: new URLSearchParams(window.location.search).get('tc-splash') === 'off',
    lastVersion,
    version: window.canvas.appVersion ?? ''
  }

  // M700. xterm measures its cell grid once, at open(), against whatever face
  // has loaded by then; Geist Mono swapping in afterwards would leave every
  // open terminal on a stale cell width with no error. So the terminal face
  // (regular and bold, the two weights xterm draws) is awaited before React
  // mounts. A load that fails or stalls falls through after 1.5s to the
  // fallback stack rather than holding the window blank.
  try {
    await Promise.race([
      Promise.all([document.fonts.load('13px "Geist Mono"'), document.fonts.load('bold 13px "Geist Mono"')]),
      new Promise((resolve) => setTimeout(resolve, 1500))
    ])
  } catch { /* the fallback stack stands */ }

  // Deliberately NOT wrapped in StrictMode. StrictMode double-invokes effects
  // in development, which for a terminal means spawning a PTY, killing it, and
  // spawning it again on every mount.
  // defaultTemplate is read HERE, at render time, not captured earlier: the
  // push may have landed at any point during the three awaits above.
  createRoot(container!).render(
    <App
      initial={initial}
      liveSessionIds={liveSessionIds}
      defaultTemplate={defaultTemplate}
      allPanelIds={allPanelIds}
      startup={startup}
    />
  )
}

void boot()
