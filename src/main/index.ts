import { join } from 'node:path'
import { writeFileSync, chmodSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { app, dialog } from 'electron'
import { registerIpcHandlers } from './ipc'
import { createBrowserHandlers } from './browser-read'
import { resolveShellEnv, whichFromEnv } from './shell-env'
import { probeTmux } from './tmux-probe'
import { resolveSocket } from './tmux-args'
import { createControlServer } from './control-server'
import { parseControlUrl, CONTROL_SCHEME } from './control-protocol'
import { launcherScript, writeLauncher } from './launcher'
import { isPracticeRoom } from './practice-window'
import { runQuit } from './quit'
import { webContents } from 'electron'
import { IPC_EVENTS, type BootProgressEvent } from '../shared/ipc-contract'
import { publishBootProgress, skipRemaining } from './bootstrap/boot-progress'
import { createMainState, createPanelTokens } from './bootstrap/context'
import { createStores } from './bootstrap/stores'
import { wipeAppDataIfAsked } from './reset-data-wipe'
import { createPlaces } from './bootstrap/places'
import { createMenuActions } from './bootstrap/menu-actions'
import { installMenuBar, menuBarPlace, paintMenuBar } from './menu-bar'
import { oneZoomOpen } from './bootstrap/one-window'
import { installVoicePanel, type VoicePanel } from './voice-panel'
import { installTmuxAdopt } from './tmux-adopt'
import { installCloudLanes } from './bootstrap/cloud-wiring'
import { createControlWiring } from './bootstrap/control-wiring'
import { createAccountWiring } from './bootstrap/account-handlers'
import { createCanvasSyncWiring, createPresenceWiring, createShareDoors, createTeamReporterWiring, createTeamAskWiring, createTeamAskDoors, createTeamFlowDoors } from './bootstrap/presence-wiring'
import { startWorldSimWiring } from './bootstrap/world-sim-wiring'
import { createWorldFeedWiring } from './bootstrap/world-feed-wiring'
import { createEventLogWiring } from './bootstrap/event-log-wiring'
import type { WorldSim } from './world-sim'
import { createShareControl } from './share-control'
import { confirm } from './bootstrap/dialogs'
import { createWindow, sendToRenderer } from './bootstrap/window'
import { createBrowserWiring } from './bootstrap/browser-wiring'
import { startAgentRuntime, createJobDoors } from './bootstrap/agent-runtime'
import { createTaskDoors } from './bootstrap/task-handlers'
import { withDigests } from './task-evidence'
import { recordDecision } from './decision-audit'
import { initTelemetry } from './bootstrap/telemetry-init'
import { bootFixSentence, createCrashLog, installCrashGuard } from './crash-guard'
import { crashReportDraft } from './crash-report'
import { readUsageSummary } from './usage-summary'
import { sweepOrphans } from './bootstrap/orphan-sweep'
import { createWatchWiring } from './bootstrap/watch-handlers'
import { createKitHandlers } from './bootstrap/kit-handlers'
import { createDecideWiring } from './bootstrap/decide-wiring'
import { createPanelKits } from './panel-kits'
import { installKitProtocol, registerKitScheme } from './kit-protocol'
import { createAgentHandlers } from './bootstrap/agent-handlers'
import { createPaletteWiring } from './bootstrap/palette-handlers'
import { createToolboxHandlers } from './bootstrap/toolbox-handlers'
import { createPhoneWiring, type PhoneHandlers } from './phone-wiring'
import { createMoving } from './moving'
import { createSealingDoor } from './bootstrap/sealing-door'
import {
  createEngineReaderWiring, createEnvReporter, createExportHandlers, createFlowchartHandlers, createLinkHandlers, createPreviewHandlers,
  createScrollbackHandlers, createTrailReader, createWorktreeHandlers
} from './bootstrap/panel-handlers'
import {
  createAssetHandlers, createBoardHandlers, createDocxHandlers, createNodeFetchHandlers,
  createPackWiring, createPortableHandlers, createPublishHandlers, createToolGeneratorWiring, createTeamDrafterWiring, createLeadPlannerWiring, createJudgeWiring,
  createUpdateHandlers
} from './bootstrap/workspace-handlers'

/**
 * THE COMPOSITION ROOT. Every collaborator main owns is constructed here and
 * nowhere else; the modules under `bootstrap/` hold the wiring, and this file
 * holds the ORDER — which is the part that is load-bearing.
 *
 * Three phases, and each one's position is a decision:
 *   1. Module scope: the single-instance lock, the object graph, and the two
 *      doors macOS can knock on before `whenReady` (`open-url`).
 *   2. `app.whenReady()`: the env probe first, then everything that needs a
 *      resolved PATH — the agent runtime, the tmux backend, the window.
 *   3. `before-quit` / `window-all-closed`: teardown, gated on the same lock.
 *
 * `bootstrap/context.ts` explains why the late-resolved values travel as a
 * mutable `state` record rather than as arguments. Read that before moving a
 * construction earlier or later than it sits here.
 */

const state = createMainState()
const tokens = createPanelTokens()

// M702. tc-kit:// must be privileged before ready (Electron's rule), so it is
// registered here, at module scope; its handler is installed in whenReady,
// before the window loads. The kits read app and userData paths at use.
registerKitScheme()
const panelKits = createPanelKits({
  appPath: () => app.getAppPath(),
  userData: () => app.getPath('userData'),
  changed: () => { const wc = state.window?.webContents; if (wc && !wc.isDestroyed()) wc.send(IPC_EVENTS.KITS_CHANGED) }
})

// M650. FIRST, before the object graph below can throw: every later line of
// this file runs with a listener already installed. It reads `state.window`
// at use (context.ts's rule) — "booted" is "a window has been made", and a
// failure before that has nothing to carry on behind (crash-guard.ts).
// `everHadWindow` rather than `state.window !== null`: macOS keeps the app up
// with its window closed, and that is not boot.
let everHadWindow = false
// M872 (FB1). Crash records from before this are the previous runs'; the
// report drafts from the crashed run's window alone (main/crash-report.ts).
const LAUNCHED_AT = Date.now()
const crashGuard = installCrashGuard({
  proc: process,
  log: createCrashLog({ file: () => join(app.getPath('userData'), 'crash-log.jsonl') }),
  now: () => Date.now(),
  version: app.getVersion(),
  paths: () => ({ userData: app.getPath('userData'), home: app.getPath('home') }),
  booted: () => everHadWindow,
  fatal: (record) => {
    // showErrorBox is the one dialog that is safe before `ready`. The words
    // are the scrubbed record's: this box gets screenshotted into bug reports.
    // RL3: a cause a person can fix by hand (a read-only data folder, a full
    // disk) leads the box with the fix; the raw line stays under it. The same
    // sentence goes to stdout, which is where verify:hostile reads it.
    const fix = bootFixSentence(record)
    if (fix !== null) console.log(`[crash] fix: ${fix}`)
    dialog.showErrorBox('Terminal Canvas could not start', `${fix === null ? '' : `${fix}\n\n`}${record.name}: ${record.message}\n\nThe details are in crash-log.jsonl in the app's data folder.`)
    app.exit(1)
  }
})
// A renderer that broke is loaded again (bounded — crash-guard.ts, rule 4).
// Only the app's own window: a browser pane's guest is a `webview`, and its
// node already says "crashed" and offers the reload itself.
app.on('render-process-gone', (_event, contents, details) => {
  // The practice room closes itself. Counted here, its crashes would use up the reloads the app's own window has.
  if (isPracticeRoom(contents)) return
  // getType() throws on a destroyed webContents, so that is asked first.
  const type = contents.isDestroyed() ? 'destroyed' : contents.getType()
  crashGuard.report('renderer-gone', new Error(`${type} renderer gone: ${details.reason} (exit ${details.exitCode})`))
  // The menu bar panel is a window too, and is made again when it is next opened (M1260).
  if (type !== 'window' || contents !== state.window?.webContents) return
  if (crashGuard.shouldReload(details.reason)) contents.reload()
})
app.on('child-process-gone', (_event, details) => {
  // A clean exit of a utility process is a process ending, not a crash.
  if (details.reason === 'clean-exit') return
  crashGuard.report('child-gone', new Error(`${details.type} process gone: ${details.reason} (exit ${details.exitCode})`))
})

/**
 * Whether this process owns the app. TWO COPIES OF ONE BUILD ARE DESTRUCTIVE
 * TO EACH OTHER, and silently: they share one userData directory, so one
 * store's coalesced write lands on top of the other's, and they resolve the
 * SAME tmux socket, so before-quit's default shutdown() — kill-server — destroys the
 * OTHER instance's running agents with nothing said anywhere. Reachable by
 * double-clicking the dock icon while a copy is already open, which
 * window-all-closed's darwin branch makes easy: an instance with no window is
 * still an instance, and still holds the socket.
 *
 * The dev build is NOT the pair this blocks. app.getName() differs between the
 * two ('terminal-canvas' from package.json versus the packaged productName
 * 'Terminal Canvas'), so they already have separate userData paths and
 * separate locks, and resolveSocket already gives them separate sockets. What
 * is left is two copies of the SAME build, which is exactly the destructive
 * case and nothing else.
 *
 * TC_ALLOW_MULTI is a developer escape hatch with no UI, the same shape as
 * TC_TMUX_SOCKET — and it is only safe in combination with that override,
 * since two instances sharing one socket is the whole hazard above.
 */
const allowMultipleInstances = process.env['TC_ALLOW_MULTI']?.trim() === '1'
const hasInstanceLock = allowMultipleInstances || app.requestSingleInstanceLock()
if (!hasInstanceLock) {
  console.warn(
    '[startup] another instance of this build is already running; ' +
      'focusing it and quitting. Set TC_ALLOW_MULTI=1 (with TC_TMUX_SOCKET) ' +
      'to run a second one deliberately.'
  )
  app.quit()
}

// R-014. A demo cast, not the person's canvas. createStores captures
// userData at construction, so the throwaway directory is chosen first.
// A packaged build ignores the switch: it has no fixture beside it, and
// must not retarget the real store.
if (process.env.TC_FIXTURE === 'rd-sample' && !app.isPackaged) {
  const dir = mkdtempSync(join(tmpdir(), 'tc-rd-sample-'))
  app.setPath('userData', dir)
  console.log(`[fixture] TC_FIXTURE=rd-sample userData=${dir}`)
}

// M884. Reset app data's second half: the confirmed relaunch removes the
// app's data HERE, after the instance lock and any fixture userData, and
// before createStores opens a single file. Without the flag it does nothing.
// A losing instance must not run it: the winner's files are open.
if (hasInstanceLock) {
  wipeAppDataIfAsked(process.argv, { userData: app.getPath('userData'), home: app.getPath('home'), packaged: app.isPackaged })
}

const stores = createStores(state)
// M1260. The menu bar panel, once the app is ready.
let voicePanel: VoicePanel | null = null

/**
 * The login environment is resolved inside whenReady, so availability costs
 * nothing extra — it is the same whichFromEnv the startup diagnostic runs.
 * Probed ONCE: a brew install mid-session is not noticed until relaunch,
 * which is a known limit rather than a bug.
 */
const which = (command: string): string | null => whichFromEnv(command, state.loginEnv)

const places = createPlaces(stores)
const menu = createMenuActions(state, stores, which)
const account = createAccountWiring(state, stores, app.getPath('userData'))
state.currentUserId = () => account.currentUserId()
stores.ptyManager.ownerOf = () => account.currentUserId()
// The agent store's real feed: observes the agent runtime's fan-out and every
// agent:state, and changes neither. Read at use through `state` (rule 1).
state.worldFeed = createWorldFeedWiring(state, () => stores.ptyManager.resendStates())
// M701. The opt-in local event log. Built here so its focus listeners exist
// before the first window; it writes nothing while the setting is off.
state.eventLog = createEventLogWiring(stores, app.getPath('userData'))
stores.ptyManager.onAgentState = (update, agent) => {
  state.worldFeed?.terminal(update, agent)
  state.eventLog?.terminal(update, agent)
}
// Presence rides the account's identity; built here, started after the env probe.
state.presence = createPresenceWiring(state, stores, account)
// The shared canvas binds into the hub's rooms (bindCanvas reads this at use).
// M377. A teammate's side of the team queue; its list is pushed on every asks change.
const teamAskDoors = createTeamAskDoors(state, account)
// M582. Handoffs and the shared review queue, over the same binding.
const teamFlowDoors = createTeamFlowDoors(state, account)
state.canvasSync = createCanvasSyncWiring(state, stores, account, app.getPath('userData'), teamAskDoors.push, teamFlowDoors.push)
// M376. The team queue's owner side (off until agents.teamAsks is on).
state.teamAsks = createTeamAskWiring(state, stores, account, app.getPath('userData'))
const shareDoors = createShareDoors(state, stores, account)
// The Team view's server rows, written from the hub's summary on its own slow beat.
const teamReporter = createTeamReporterWiring(state.presence, account)
// M1201. The agents' own browsers: nothing is made until an agent in a room asks for one.
state.browsers = createBrowserWiring(state, stores, tokens)
// SIMULATE_AGENTS=true only: the scripted world-event feed, started once the
// window exists and stopped at quit. A no-op in every other launch.
let worldSim: WorldSim | null = null
/** M1310. The door for a paired phone (phone-wiring.ts), made after ready. */
let phones: PhoneHandlers | undefined
// M336–M337. `tc accounts|use|shares|share|open-share|share-role`: the same
// account and share doors the app's menu and dialog use, each change behind a
// Cancel-default dialog.
const shareControl = createShareControl({
  account,
  doors: shareDoors,
  activeWorkspaceName: () => {
    const id = stores.layoutStore.activeWorkspaceId()
    return stores.layoutStore.workspaces().find((w) => w.id === id)?.name ?? 'this workspace'
  },
  confirm: (ask) => confirm(state.window, ask)
})
// M366. Built before the control wiring so `tc toolbox` and `toolbox:read`
// ask plugins through the SAME runner; it reads `state` at use, not here.
const toolbox = createToolboxHandlers(state, places)
// M488. The kit is built on the next lines; the merger is reached through it at use.
const control = createControlWiring(state, stores, places, tokens, account, shareControl, toolbox.listPlugins, (req) => kit.laneMerge(req), panelKits)
// M311–M314. Built at module scope with the other collaborators; every
// closure inside reads `state` at the point of use (context.ts's rule).
const kit = createKitHandlers(state, stores, app.getPath('userData'))
// M1210. Accept, send back, allow and deny from outside the window: `state.decide.for('the menu bar', [...])` is the only way in.
state.decide = createDecideWiring(state, stores)

// M54. The URL door. Registered at module scope because macOS delivers a
// launch-time URL before whenReady's body runs. The URL never reaches the
// renderer — this is not a navigation, and will-navigate /
// setWindowOpenHandler stay exactly as they are.
app.on('open-url', (event, url) => {
  event.preventDefault()
  if (!hasInstanceLock) return
  const parsed = parseControlUrl(url)
  if (parsed.kind === 'bad') { console.warn(`[control] refused URL ${url}: ${parsed.error}`); return }
  void control.handler(parsed.req).then((r) => { if (!r.ok) console.warn(`[control] URL refused — ${r.error ?? ''}`) })
})

app.whenReady().then(async () => {
  // THE GATE, AND IT MUST STAY AHEAD OF EVERYTHING BELOW. app.quit() above
  // still runs the ready and quit handlers, so a losing instance that reached
  // even the first line of this body would start a tmux client on the winner's
  // socket and write the winner's layout.json on the way back out — the very
  // damage the lock is taken to prevent, caused by the fix. The same rule
  // guards before-quit; between them, a process without the lock touches no
  // store, no socket and no PTY.
  if (!hasInstanceLock) return

  // M805. Unlock the data key and move older sealed values, started FIRST so
  // the keychain works while the env probe runs. Awaited below, before the
  // agent runtime (its first transcript line is sealed) and before any window
  // (the renderer's first reads include transcripts and credentials).
  const sealingReady = stores.sealing.ready()
    .then(() => true)
    .catch((error: unknown) => {
      console.warn('[sealing] could not unlock the data key', error)
      return true
    })

  // Resolve the login-shell environment before the first PTY can be requested,
  // so no panel ever spawns with the bare launchd PATH.
  const env = await resolveShellEnv()
  state.loginEnv = env
  state.probedAt = Date.now()
  for (const binary of ['claude', 'codex', 'copilot', 'gemini', 'opencode', 'git']) {
    const found = whichFromEnv(binary, env)
    // The diagnostic and the review engine's git are ONE resolution, not two.
    // This loop already computed the right answer before M9a's fix round and
    // only logged it, while git-runner.ts spawned the bare name against the
    // launchd PATH — see MainState's own comment on gitPath.
    if (binary === 'git') state.gitPath = found
    if (binary === 'claude') state.claudePath = found
    if (binary === 'codex') state.codexPath = found
    if (binary === 'copilot') state.copilotPath = found
    if (binary === 'gemini') state.geminiPath = found
    if (binary === 'opencode') state.opencodePath = found
    console.log(`[startup] ${binary}: ${found ?? 'NOT FOUND on resolved PATH'}`)
  }

  // M805. Waited for, because until it settles a locked keyring reads as
  // EMPTY to everything after this line: a relaunched chat's spend cap would
  // start from zero, an adopted thread would not resume, and chats would
  // restore as unreadable lines. A Keychain prompt is a system dialog the
  // person can answer with no window of ours up; Deny settles it (locked,
  // refusal path). The sync calls this replaces blocked main outright on the
  // same prompt. The bound is only for a prompt nobody will ever answer
  // (a headless run on a real keychain): past it the app runs degraded as
  // described, says so, and the move finishes in the background behind each
  // store's compare-before-replace.
  const settled = await Promise.race([sealingReady, new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 60_000))])
  if (!settled) console.warn('[sealing] the keychain has not answered in 60 s; starting with sealed chats and credentials unread until it does')

  // M71/M76/M138. The agent runtime, its approval tracker and the pool caller
  // — all three onto `state`, all three needing the env probe above.
  startAgentRuntime(state, stores, tokens)

  // Presence after the probe: TC_PRESENCE_URL may live only in the login
  // shell's env. Not awaited — a slow account refresh must not hold the window.
  void state.presence?.start()
    .then(() => teamReporter.start())
    .catch((error: unknown) => console.warn('[presence] could not start', error))

  // After the env probe, because tmux must be resolved from the LOGIN PATH:
  // launchd gives a GUI app a bare PATH and /opt/homebrew/bin is not on it.
  //
  // The socket is resolved from app.isPackaged so a packaged build and a dev
  // build never share a tmux server: before-quit's default arm calls shutdown(), which is
  // kill-server, and a shared socket would mean quitting either one destroys
  // the other's agents. TC_TMUX_SOCKET is a developer override with no UI.
  const tmuxSocket = resolveSocket({
    packaged: app.isPackaged,
    override: process.env['TC_TMUX_SOCKET']
  })
  state.backend = await probeTmux(env, app.getPath('userData'), tmuxSocket)

  // One line naming everything an outside observer needs, because for a
  // PACKAGED app stdout is the only channel there is: no IPC into a test
  // harness, no renderer hook, and — unlike every other Electron suite here —
  // no custom entry point, since scripts/panels-entry.cjs works by BEING the
  // entry and a packaged app runs its own main.
  //
  // Reaching this line is itself the evidence that node-pty loaded: session-
  // backend.ts imports it at module scope, so a .node binary trapped inside the
  // asar throws during import and the app never gets here.
  //
  // The resolved PATH is included because it is the only way to tell a
  // recovered login environment from launchd's bare one — and shell-env.ts's
  // entire reason for existing has never been observable under npm run dev,
  // where the app inherits the developer's own terminal environment.
  console.log(
    `[startup] packaged=${app.isPackaged} userData=${app.getPath('userData')} ` +
      `socket=${tmuxSocket} backend=${state.backend.kind} (${state.backend.reason}) ` +
      `PATH=${env['PATH'] ?? '<none>'}`
  )

  // Load before the menu and window exist: Task 10 gives the menu the restore
  // settings, and the renderer's first act is layout:load, which needs a
  // resolved store to answer from.
  if (process.env.TC_FIXTURE === 'rd-sample' && !app.isPackaged) {
    // Runtime require: the loader is a script outside the bundle. A static
    // import would try to pack scripts/ into the asar, and this branch is
    // already unreachable in a packaged build.
    const { writeSampleLayout } = require(join(process.cwd(), 'scripts/fixtures/rd-sample/load.cjs')) as {
      writeSampleLayout: (layoutPath: string, cwd: string, root?: string) => void
    }
    writeSampleLayout(join(app.getPath('userData'), 'layout.json'), process.cwd())
  }
  stores.layoutStore.load()
  // M701. After the store loads (the switch lives there) and after the gate.
  state.eventLog?.app('start')

  // AFTER the store loads (the setting lives there) and BEFORE the window
  // exists (the renderer learns the decision as an argv flag, not a channel).
  await initTelemetry(state, stores)

  // M55. The orphan sweep and the stale-baseline drop, both of which need the
  // store loaded and neither of which needs a window.
  const recovered = await sweepOrphans(state, stores)

  menu.rebuildMenu()

  const watch = createWatchWiring(state, stores)
  // M84. Read by the quit sequence: a watcher's child is an ordinary process
  // that nothing else in that sequence would reach.
  state.watchRunner = watch.runner

  const palette = createPaletteWiring(state, stores, places, menu, control, which)
  // M101. Arm every routine the layout holds; a tick that fell while the app
  // was closed is marked missed here (startup only), never fired.
  palette.armRoutines(true)

  // M769. By NAME (IpcDeps in main/ipc.ts). Until M769 this call was
  // positional, so a skipped or swapped argument re-bound every later one to
  // the wrong collaborator and showed up as a wrong answer on a channel, not
  // a type error. The harness entries (scripts/panels-harness.cjs, shot.cjs,
  // verify-canvas.cjs, verify-ipc-surface.cjs) pass the same named object.
  phones = createPhoneWiring(state, stores)
  registerIpcHandlers({
    ptyManager: stores.ptyManager,
    layoutStore: stores.layoutStore,
    getBackendInfo: () => ({
      kind: state.backend.kind,
      reason: state.backend.reason
    }),
    palette: palette.handlers,
    // M1260. The menu bar item is another thing when the One zoom window is on.
    rebuildMenu: () => { menu.rebuildMenu(); paintMenuBar() },
    reviewEngine: stores.reviewEngine,
    reviewCommit: stores.reviewCommit,
    credentialStore: stores.credentialStore,
    fileWatchers: stores.fileWatchers,
    getWindow: () => state.window,
    toolboxCache: stores.toolboxCache,
    diagnosticsDir: join(app.getPath('userData'), 'diagnostics'),
    // M874 (FB3). The export now carries the crash log, scrubbed again.
    crashLogFile: join(app.getPath('userData'), 'crash-log.jsonl'),
    // M1301. The canvas from before a move is kept here, and nothing trims it.
    moving: createMoving({ dir: join(app.getPath('userData'), 'before-rooms'), store: stores.layoutStore }),
    scrubPaths: () => ({ userData: app.getPath('userData'), home: app.getPath('home') }),
    worktrees: createWorktreeHandlers(stores),
    scrollback: createScrollbackHandlers(stores),
    envReport: createEnvReporter(state, stores, which),
    engines: createEngineReaderWiring(state, stores, which),
    links: createLinkHandlers(stores, kit.editorOpen),
    // M52. The ledger's read half.
    ledgerList: (panelId, limit) => stores.runLedger.list(panelId, limit),
    reviewDiscard: stores.reviewDiscard,
    exporters: createExportHandlers(state, stores),
    agents: createAgentHandlers(state, stores, places),
    watchers: watch.handlers,
    // M103. The guest is resolved by the id the node learned on did-attach;
    // main checks it is a webview before reading anything.
    browser: createBrowserHandlers({ guestOf: (id) => webContents.fromId(id) ?? null }),
    board: createBoardHandlers(stores, places, control),
    listPlugins: toolbox.listPlugins,
    pluginDetails: toolbox.pluginDetails,
    skillWriters: toolbox.skillWrite,
    skillTrail: createTrailReader(state, stores),
    update: createUpdateHandlers(),
    preview: createPreviewHandlers(),
    assets: createAssetHandlers(state),
    nodes: createNodeFetchHandlers(),
    portable: createPortableHandlers(state),
    docx: createDocxHandlers(state),
    tools: createToolGeneratorWiring(state),
    team: createTeamDrafterWiring(state),
    lead: createLeadPlannerWiring(state, kit.setupRead, stores.runLedger),
    judge: createJudgeWiring(state, stores.runLedger),
    pack: createPackWiring(state, stores, menu.afterPresetChange, which),
    publisher: createPublishHandlers(state, stores, control),
    // M300. The durable record's two doors, on the SAME ledger the M52 read
    // half above uses — one file, one queue, one trim.
    ledgerTimeline: (filter, limit) => stores.runLedger.timeline(filter, limit),
    ledgerEvent: async (row) => {
      try {
        // M320. An artifact row's per-path digests are MAIN's, taken from
        // the files as they are now, at the moment the row lands — the
        // reviewed version a later reader compares the live file with.
        const landed = await withDigests(row)
        // M369. A person's decision is mirrored, scrubbed, into the audit
        // that outlives the ledger's trim. After the ledger: a row the
        // ledger refused is not a decision this app recorded. M373: one
        // function keeps that order for main's own writers too.
        return await recordDecision(stores.runLedger, stores.decisionAudit, landed)
      } catch {
        // A row that did not land is reported as not landed. The caller says
        // so; it does not get a silent true and a record with a hole in it.
        return false
      }
    },
    // M306. One check run's exact output, from its own store beside the ledger.
    checkOutput: (runId) => stores.checkOutputs.read(runId),
    // M311–M314. The workflow kit: combine, repository setup, editor, recipes.
    kit,
    // Brief #20. What was running when the window last went away, once.
    lastExit: () => stores.lastExit.take(),
    // M872 (FB1). The reopen notice's "report this": the previous run's crash
    // records, read fresh at each ask and drafted, never sent.
    crashReport: () => crashReportDraft({
      file: join(app.getPath('userData'), 'crash-log.jsonl'),
      crashedRun: stores.lastExit.crashedRun(),
      launchedAt: LAUNCHED_AT,
      version: app.getVersion(),
      platform: `${process.platform === 'darwin' ? 'macOS' : process.platform} ${process.arch}`,
      paths: { userData: app.getPath('userData'), home: app.getPath('home') }
    }),
    // M876 (FB7). The feedback sheet's usage summary, read fresh at each ask
    // from the opt-in usage log; `off` whenever the log is off.
    usageSummary: () => readUsageSummary({
      dir: join(app.getPath('userData'), 'event-log'),
      enabled: () => stores.layoutStore.getSetting('telemetry.localEventLog') === true
    }),
    // M316. The job journal's doors: what an interrupted pool left, and the choices.
    jobs: createJobDoors(state, stores),
    // M320–M321. The task doors: deliverables, their search index, the gated
    // hand-off export, and the recipe preflight.
    tasks: createTaskDoors(state, stores),
    // The account: sign in through GitHub, sign out, the sessions on this Mac.
    account,
    // Presence: the renderer's reports in, every workspace's roster out.
    presence: {
      local: (r) => state.presence?.local(r),
      rosters: () => state.presence?.rosters() ?? [],
      // The Team view: the org's rows through the account, and one read-only room.
      team: (orgId) => account.team(orgId),
      observe: (req) => state.presence?.observe(req),
      // The shared canvas: the workspace doc is the presence room's doc.
      canvasOp: (op) => state.canvasSync?.op(op) ?? { ok: true },
      canvasView: () => state.canvasSync?.view() ?? null,
      canvasSaved: (ack) => state.canvasSync?.saved(ack),
      layoutSaved: (panels) => state.eventLog?.panels(panels),
      canvasActivated: () => state.canvasSync?.activated(),
      textOpen: (id) => state.canvasSync?.textOpen(id) ?? null,
      textClose: (id) => state.canvasSync?.textClose(id),
      textUpdate: (id, update) => state.canvasSync?.textUpdate(id, update) ?? { ok: false, reason: 'sharing is not wired in this build' },
      teamAsks: teamAskDoors.teamAsks,
      answerTeamAsk: teamAskDoors.answerTeamAsk,
      teamFlow: teamFlowDoors.teamFlow,
      writeTeamFlow: teamFlowDoors.writeTeamFlow,
      ...shareDoors
    },
    // The flowchart's file doors: a diagram out through the outward gate, a Mermaid file in.
    flowcharts: createFlowchartHandlers(state),
    // The world feed's connection and its retry.
    world: {
      status: () => state.worldFeed?.status() ?? { state: 'live' },
      retry: () => state.worldFeed?.retry() ?? { state: 'live' }
    },
    // M702. Kit panels: the list and the review sheet's one switch.
    panelKits: { list: () => ({ kits: panelKits.list() }), set: (name, on) => panelKits.set(name, on) },
    // M894. The missing-key notice's two doors; the yes is main's own dialog.
    sealingDoor: createSealingDoor(state, stores.sealing),
    // M1310. The door for a paired phone. Shut until a person opens it, and always with One zoom off.
    phones,
  })
  // M651. The run marker, behind the gate and BEFORE the window: its first
  // call reads what the previous run left, and the renderer's `lastExit` ask
  // must find that answer already there. Kept current from the manager's own
  // spawn and exit events, coalesced — never a poll: `list()` on tmux is a
  // subprocess, and an idle canvas must cost nothing. A death on tmux keeps
  // the sessions whatever `keepOnQuit` says: nothing ran the quit that would
  // have ended them.
  const markAlive = (): void => {
    try {
      stores.lastExit.alive(state.backend.kind === 'tmux', stores.ptyManager.list().map((s) => s.panelId))
    } catch (error) {
      console.warn('[last-exit] could not refresh the run marker', error)
    }
  }
  markAlive()
  // M702. Kit files, before the window can ask for one.
  installKitProtocol(panelKits)
  let markTimer: ReturnType<typeof setTimeout> | null = null
  // M866. ...and once more after the burst has gone quiet. On tmux the
  // spawn event fires when the CLIENT starts, and `list()` asks the tmux
  // server, which on a loaded machine (or while it is starting its first
  // session) may not have the new session yet: the 250 ms mark wrote five of
  // six, no later event came, and the marker stayed one short for the life
  // of the run (verify:reliability recover.0 on the Mac runner). Two
  // trailing marks, re-armed by every change, so they cost nothing at idle.
  const trailing: ReturnType<typeof setTimeout>[] = []
  stores.ptyManager.onSessionsChanged = () => {
    for (const t of trailing.splice(0)) clearTimeout(t)
    for (const ms of [1500, 5000]) trailing.push(setTimeout(markAlive, ms))
    if (markTimer !== null) return
    markTimer = setTimeout(() => { markTimer = null; markAlive() }, 250)
  }
  // M1260. Before the window, because it decides what closing that window does.
  voicePanel = installVoicePanel({
    window: () => state.window,
    openHidden: () => createWindow(state, stores, { hidden: true }),
    settings: stores.layoutStore,
    tray: menuBarPlace,
    file: join(app.getPath('userData'), 'voice.json')
  })
  state.windowMade = voicePanel.mind
  createWindow(state, stores)
  everHadWindow = true
  // R-019. Measured after the probe, the layout load and the window. Sends
  // go to the window that already exists — not sendToRenderer, which would
  // show a window that was not up. Preload keeps an event that arrives
  // before the splash subscribes.
  const sendBoot = (event: BootProgressEvent): void => {
    publishBootProgress((channel, payload) => {
      const wc = state.window !== null && !state.window.isDestroyed() ? state.window.webContents : null
      if (wc === null || wc.isDestroyed()) return
      const deliver = (): void => { if (!wc.isDestroyed()) wc.send(channel, payload) }
      if (wc.isLoading()) wc.once('did-finish-load', deliver)
      else deliver()
    }, event)
  }
  const snap = stores.layoutStore.current()
  const ws = snap.workspaces.find((w) => w.id === snap.activeWorkspaceId) ?? snap.workspaces[0]
  const recent = stores.layoutStore.recentDirectories()
  const panelPath = ws?.panels.find((p): p is typeof p & { cwd: string } => 'cwd' in p && typeof p.cwd === 'string' && p.cwd !== '')?.cwd
  const workspacePath = (recent[0] !== undefined && recent[0] !== '' ? recent[0] : panelPath) ?? app.getPath('userData')
  sendBoot({ step: 'workspace', workspace: { name: ws?.name.trim() || 'Workspace', path: workspacePath } })
  sendBoot({
    step: 'layout',
    layout: { tasks: ws?.workItems?.length ?? 0, objects: ws?.panels.length ?? 0 }
  })
  // Panels restored from disk stay dormant until a person opens them, so
  // this boot attaches nothing. A later create() that finds a session
  // already running reports that one reattach.
  let tmuxDone = 0
  let tmuxTotal = 0
  let optionHeld = false
  sendBoot({ step: 'tmux', tmux: { done: tmuxDone, total: tmuxTotal } })
  stores.ptyManager.onBootReattach = () => {
    const listed = state.backend.list()
    tmuxTotal = Math.max(tmuxTotal, listed === null ? tmuxDone + 1 : listed.length, tmuxDone + 1)
    tmuxDone += 1
    sendBoot({ step: 'tmux', tmux: { done: tmuxDone, total: tmuxTotal }, ...(optionHeld ? { optionHeld: true } : {}) })
  }
  const agentsFound = [state.claudePath ? 'claude' : '', state.codexPath ? 'codex' : '', state.copilotPath ? 'copilot' : ''].filter((name) => name !== '')
  sendBoot({ step: 'agents', agentsFound })
  state.window?.webContents.on('before-input-event', (_event, input) => {
    if (!input.alt || optionHeld) return
    optionHeld = true
    const panes = (state.backend.list() ?? []).map((pane) => ({ panelId: pane.panelId, pid: pane.pid, reattached: false }))
    // Unfinished panes are marked asleep. killed is empty — nothing is killed.
    skipRemaining(panes, true)
    const total = Math.max(tmuxTotal, panes.length)
    sendBoot({ step: 'tmux', tmux: { done: tmuxDone, total }, optionHeld: true })
  })
  worldSim = startWorldSimWiring(state)

  // M55. The restore answer reaches the renderer once it can hold panels;
  // sendToRenderer waits for the load. The ids are the sessions' own.
  if (recovered.length > 0) sendToRenderer(state, stores, IPC_EVENTS.SESSION_RECOVER, recovered)

  // M54. The door, on the winning side of the lock only (the gate above),
  // and the launcher that reaches it. The CLI file is read as NODE outside
  // this process, where app.asar is not readable — hence the unpacked path.
  void createControlServer({ path: stores.controlSocketPath, handle: control.handler })
    .then((server) => { state.controlServer = server })
    .catch((error: unknown) => console.warn(`[control] could not listen on ${stores.controlSocketPath}: ${String(error)}`))
  try {
    const appPath = app.isPackaged ? app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked') : app.getAppPath()
    writeLauncher({
      dir: stores.launcherDir,
      script: launcherScript({ execPath: process.execPath, cliPath: join(appPath, 'out', 'main', 'tc.js') }),
      writeFile: (p, content) => { writeFileSync(p, content); chmodSync(p, 0o755) }
    })
  } catch (error: unknown) {
    console.warn(`[control] could not write the tc launcher: ${String(error)}`)
  }
  // Only the packaged build registers itself: the dev binary would register
  // Electron.app as the handler for every terminal-canvas:// link on the Mac.
  if (app.isPackaged) app.setAsDefaultProtocolClient(CONTROL_SCHEME)

  app.on('activate', () => {
    if (state.window === null || state.window.isDestroyed()) createWindow(state, stores)
    // M1260. Closed with work going on, it is hidden, and the Dock is how a person asks for it back.
    else if (oneZoomOpen(stores.layoutStore) && !state.window.isVisible() && !state.window.isMinimized()) {
      // At launch too, while the page still loads, and a window shown then is blank.
      const back = state.window
      if (back.webContents.isLoading()) back.webContents.once('did-stop-loading', () => { if (!back.isDestroyed()) back.show() })
      else back.show()
    }
  })

  // The UX pass (5.1). The menu-bar count and the system-wide New task chord,
  // on the winning side of the lock only, like the control door above. The
  // window is read at use (rule 1): it can be closed and remade.
  installMenuBar(() => state.window, stores.layoutStore, (from) => voicePanel?.toggle(from))
  installTmuxAdopt(() => state.loginEnv)
  // M543. Cloud lanes: beside registerIpcHandlers like tmux:adopt, since they
  // need the control wiring's broker, which is built after it. The origin is read per dispatch, at use.
  const cloud = installCloudLanes(state, {
    broker: control.broker,
    originOf: async (cwd) => {
      const answer = await stores.gitRunner(['-C', cwd, 'remote', 'get-url', 'origin'])
      return answer.ok && answer.stdout.trim() !== '' ? answer.stdout.trim() : null
    },
    git: stores.gitRunner,
    commonRootOf: (p) => stores.reviewEngine.commonRootOf(p)
  })
  app.on('will-quit', () => cloud.stop())

  // A second launch of this build reaches the running instance here rather
  // than starting a process of its own. Restoring is not optional: on darwin
  // the window can be CLOSED while the app runs on, which is the state a user
  // relaunches from the dock to escape, so an implementation that only calls
  // focus() would leave the relaunch looking like it did nothing at all.
  app.on('second-instance', () => {
    if (state.window === null || state.window.isDestroyed()) {
      createWindow(state, stores)
      return
    }
    if (state.window.isMinimized()) state.window.restore()
    state.window.show()
    state.window.focus()
  })
}).catch((error: unknown) => {
  // M650. The boot itself rejected. Without this the app ran on with no
  // window and no word (crash-guard.ts, rule 3).
  crashGuard.bootFailed(error)
})

app.on('before-quit', () => {
  // M1260. First: a window that hid instead of closing would hold the quit up.
  voicePanel?.quitting()
  // See the whenReady gate: a losing instance quits through here, and killAll
  // -> shutdown() is kill-server on a socket the WINNER owns, while flushSync
  // writes a store this process never loaded. Both are total and silent.
  if (!hasInstanceLock) return

  // M701. The quit record, written now: the process may be gone before a timer.
  state.eventLog?.app('quit')
  state.eventLog?.flushSync()

  // M54. Unlink the socket on the way out; a stale file is replaced at the
  // next listen anyway, but a clean quit should not leave a door on disk.
  void state.controlServer?.close()
  // M1310. Nobody on the network is answered while the app goes.
  void phones?.stop()

  // Presence: our awareness state removed on the way out, so peers see us
  // leave now rather than after y-protocols' 30s timeout.
  state.presence?.stop()
  worldSim?.stop()
  void state.browsers?.stopAll()
  // M573 (lane O). A lesson replay's agent is killed, never left running on
  // after the app, billing, in a scratch tree nobody will read.
  kit.learn?.stop()
  // Offline in the org's rows too; not awaited — quit does not wait on a network.
  void teamReporter.stop()

  // The file watchers are the renderer's, not a session's, and go either way.
  try {
    stores.fileWatchers.closeAll()
  } catch (error) {
    console.warn('[files] closeAll failed during quit', error)
  }
  // M38. Whether quitting ENDS the agents (M4c's sequence, the default) or
  // KEEPS them on the socket for the next launch to reattach is the
  // `session.keepOnQuit` setting — read HERE, at quit time, never captured
  // at boot, or the toggle would silently do nothing until the next launch.
  // The direct backend has no sessions to keep, so it always ends. The
  // ordering inside each arm lives in quit.ts with its reasons, where
  // verify:pty-manager can run it against a real server.
  const keepOnQuit = stores.layoutStore.getSetting('session.keepOnQuit') === true && state.backend.kind === 'tmux'
  // Brief #20. Which panels had a session at this moment, recorded BEFORE the
  // teardown below empties the list — the next launch's only way to tell a
  // session the quit stopped from one that was kept and died anyway.
  try {
    stores.lastExit.record('quit', keepOnQuit, stores.ptyManager.list().map((s) => s.panelId))
  } catch (error) {
    console.warn('[quit] could not record the running sessions', error)
  }
  runQuit({
    keep: keepOnQuit,
    manager: stores.ptyManager,
    backend: state.backend,
    flush: () => stores.layoutStore.flushSync(),
    agents: state.agents ?? undefined,
    tonight: state.tonight ?? undefined,
    vmLanes: state.vmLanes ?? undefined,
    tournament: state.tournament ?? undefined,
    // M84. A watcher's child is an ordinary process: nothing else in this
    // sequence would reach it, and a quit mid-run would orphan it.
    watchers: state.watchRunner ?? undefined
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
