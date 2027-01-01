import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { hookupIpc } from '@sentry/electron/preload-namespaced'
import type { WatcherStateEvent, CloudLaneView } from '@shared/ipc-contract'
import type { AgentSessionEvent } from '../shared/agent-session'
import type { PresenceRoster } from '../shared/presence'
import type { WorldConnection } from '../shared/world-events'
import type { VmLaneInfo } from '../shared/vm-lane'
import type { TeamObserved } from '../shared/team'
import type { TeamAskRow } from '../shared/team-asks'
import type { TeamFlowSnapshot } from '../shared/team-flow'
import type { AccountSessionMeta } from '../shared/account'
import type { CanvasSharedView, SharedSaveMeta, SharedTextPush } from '../shared/canvas-ops'
import type { PersistedRoutine } from '../shared/routines'
import {
  IPC,
  IPC_EVENTS,
  type CanvasBridge,
  type OneCommand,
  type PresetTemplate,
  type CapturedPanel,
  type SpawnRequest,
  type FileReadRequest, type ToolboxReadRequest, type ToolboxPermissionsRequest,
  type FileWriteRequest,
  type FileCreateRequest,
  type FileChangedEvent,
  type DiagnosticsSnapshot
} from '../shared/ipc-contract'
import type { ReviewSubject, ReviewDiffRequest, ReviewCommitRequest, ReviewDiscardRequest } from '../shared/review'
import type {
  AgentStateUpdate,
  LiveSessionUpdate,
  PanelId,
  PanelSpec,
  PtyDataChunk,
  PtyExitInfo,
  PtyResizeRequest,
  PtyWriteRequest,
  SubagentUpdate
} from '../shared/types'
import type { CanvasState } from '../shared/layout-schema'
import type { PanelTextExportRequest } from '../shared/export'
import type { OrphanRow } from '../shared/orphans'
import type { HostState } from '../shared/exit-explain'
import type { BootProgressEvent } from '../shared/ipc-contract'
import type { SettingValue } from '../shared/settings-schema'
import type { PanelUsage } from '../shared/cost'
import type { EventRow, TimelineFilter } from '../shared/run-ledger'
import type { MachineCostTarget } from '../shared/machine-cost'

/**
 * Every subscribe helper returns its own unsubscribe function. Without this,
 * a React StrictMode double-mount (or any panel remount) stacks duplicate
 * listeners and the same PTY output gets written to xterm twice.
 */
function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: T): void => listener(payload)
  ipcRenderer.on(channel, wrapped)
  return () => ipcRenderer.removeListener(channel, wrapped)
}

// M112. The flag main stamped on this window's argv. process.argv is readable
// in a preload, sandboxed or not; the renderer itself never sees argv, which
// is why the fact crosses as a bridge FIELD.
//
// Fix round 1 (review): this preload does NOT call the renderer SDK's own
// init() — it never did anything useful here. Classic IPC mode (main pinned
// it) needs `window.__SENTRY_IPC__` exposed into the MAIN world before the
// renderer's init() runs; without it, `renderer/ipc.js`'s own
// `getImplementation` falls back to fetching `sentry-ipc://…`, which the CSP
// (`default-src 'self'`) refuses with NO error — the exact silent failure
// this whole feature exists to avoid, and main pinning Classic makes worse
// (Both mode's IPC-first, fetch-fallback behaviour becomes fetch-ONLY, since
// nothing ever registers the protocol handler either). `hookupIpc()` is the
// `@sentry/electron/preload-namespaced` entry point that does exactly one
// thing — install a `sendEnvelope`/`sendScope`/… object on `window` and
// bridge it into the main world via `contextBridge.exposeInMainWorld` — with
// none of `@sentry/core`'s weight behind it (confirmed against the installed
// package: it imports only `electron` and its own tiny `common/ipc.js`), so
// it is called PLAINLY here rather than behind a dynamic import the way
// `/main` and `/renderer` are: there is no SDK instrumentation to defer,
// only a namespacing utility, and gating the CALL (not the import) is enough
// to keep a `--tc-telemetry` off run from ever touching `window`.
// verify:meta telemetry.5 pins this shape as text so a future edit cannot
// silently swap this back for the dead `sentryRendererInit` path.
const telemetryEnabled = process.argv.includes('--tc-telemetry=1')
if (telemetryEnabled) {
  hookupIpc()
}

// R-020. Events sent before the splash subscribes are kept. did-finish-load
// is earlier than Canvas's effect, and a send with no listener is gone.
const bootQueue: BootProgressEvent[] = []
let bootListener: ((event: BootProgressEvent) => void) | null = null
ipcRenderer.on(IPC_EVENTS.BOOT_PROGRESS, (_event: IpcRendererEvent, payload: BootProgressEvent) => {
  if (bootListener !== null) bootListener(payload)
  else bootQueue.push(payload)
})

const bridge: CanvasBridge = {
  pty: {
    create: (spec: PanelSpec) => ipcRenderer.invoke(IPC.PTY_CREATE, spec),
    write: (req: PtyWriteRequest) => ipcRenderer.invoke(IPC.PTY_WRITE, req),
    resize: (req: PtyResizeRequest) => ipcRenderer.invoke(IPC.PTY_RESIZE, req),
    kill: (panelId: PanelId) => ipcRenderer.invoke(IPC.PTY_KILL, panelId),
    list: () => ipcRenderer.invoke(IPC.PTY_LIST),
    onData: (listener) => subscribe<PtyDataChunk>(IPC_EVENTS.PTY_DATA, listener),
    onExit: (listener) => subscribe<PtyExitInfo>(IPC_EVENTS.PTY_EXIT, listener)
  },
  machine: {
    sample: (targets: MachineCostTarget[]) => ipcRenderer.invoke(IPC.MACHINE_COST_SAMPLE, targets)
  },
  edit: {
    onCopy: (listener) => subscribe<void>(IPC_EVENTS.EDIT_COPY, listener),
    onPaste: (listener) => subscribe<string>(IPC_EVENTS.EDIT_PASTE, listener),
    onUndo: (listener) => subscribe<void>(IPC_EVENTS.EDIT_UNDO, listener),
    onRedo: (listener) => subscribe<void>(IPC_EVENTS.EDIT_REDO, listener)
  },
  layout: {
    load: () => ipcRenderer.invoke(IPC.LAYOUT_LOAD),
    save: (state: CanvasState, meta?: SharedSaveMeta) => ipcRenderer.invoke(IPC.LAYOUT_SAVE, state, meta)
  },
  dialog: {
    confirm: (ask: { message: string; detail?: string; verb: string }) => ipcRenderer.invoke(IPC.DIALOG_CONFIRM, ask)
  },
  canvas: {
    // canvas:counts is a main -> renderer REQUEST, not an invoke: main sends a
    // one-shot reply channel name, and the renderer answers on it directly
    // rather than the renderer initiating with ipcRenderer.invoke.
    onModel: (provide) => {
      const wrapped = (_event: IpcRendererEvent, replyChannel: string): void => {
        ipcRenderer.send(replyChannel, provide())
      }
      ipcRenderer.on(IPC_EVENTS.CANVAS_MODEL, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.CANVAS_MODEL, wrapped)
    },
    // M113. The request rides WITH the reply channel: a board op has a payload
    // where counts and model have none.
    // M138. The mint is ASYNC (a chat is created over IPC before it has an
    // id), so the reply is sent when the handler's promise settles — a
    // rejection answers as a refusal naming the error, never silence.
    onPoolMint: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        Promise.resolve()
          .then(() => handle(envelope.req))
          .then((reply) => ipcRenderer.send(envelope.replyChannel, reply),
            (error: unknown) => ipcRenderer.send(envelope.replyChannel, { kind: 'refused', reason: error instanceof Error ? error.message : String(error) }))
      }
      ipcRenderer.on(IPC_EVENTS.POOL_MINT, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.POOL_MINT, wrapped)
    },
    onPlan: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        Promise.resolve().then(() => handle(envelope.req)).then(
          (reply) => ipcRenderer.send(envelope.replyChannel, reply),
          () => ipcRenderer.send(envelope.replyChannel, { kind: 'refused', reason: 'the canvas could not execute the plan' }))
      }
      ipcRenderer.on(IPC_EVENTS.CANVAS_PLAN, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.CANVAS_PLAN, wrapped)
    },
    onBoard: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        ipcRenderer.send(envelope.replyChannel, handle(envelope.req))
      }
      ipcRenderer.on(IPC_EVENTS.BOARD_ADD, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.BOARD_ADD, wrapped)
    },
    onCounts: (provide) => {
      const wrapped = (_event: IpcRendererEvent, replyChannel: string): void => {
        ipcRenderer.send(replyChannel, provide())
      }
      ipcRenderer.on(IPC_EVENTS.CANVAS_COUNTS, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.CANVAS_COUNTS, wrapped)
    },
    onReset: (listener) => subscribe<void>(IPC_EVENTS.CANVAS_RESET, listener),
    onTidy: (listener) => subscribe<void>(IPC_EVENTS.CANVAS_TIDY, () => listener()),
    onFeedback: (listener) => subscribe<void>(IPC_EVENTS.CANVAS_FEEDBACK, () => listener()),
    onFlip: (listener) => subscribe<void>(IPC_EVENTS.CANVAS_FLIP, () => listener()),
    requestReset: (req) => ipcRenderer.invoke(IPC.CANVAS_REQUEST_RESET, req)
  },
  preset: {
    onSpawn: (listener) => subscribe<PresetTemplate>(IPC_EVENTS.PRESET_SPAWN, listener),
    onDefault: (listener) => subscribe<PresetTemplate>(IPC_EVENTS.PRESET_DEFAULT, listener),
    // Same shape as canvas.onCounts: a main -> renderer REQUEST, answered on a
    // one-shot reply channel whose name main invents and sends.
    onCapture: (provide: () => CapturedPanel | null) => {
      const wrapped = (_event: IpcRendererEvent, replyChannel: string): void => {
        ipcRenderer.send(replyChannel, provide())
      }
      ipcRenderer.on(IPC_EVENTS.PRESET_CAPTURE, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.PRESET_CAPTURE, wrapped)
    },
    list: () => ipcRenderer.invoke(IPC.PRESET_LIST),
    rename: (id: string, name: string) => ipcRenderer.invoke(IPC.PRESET_RENAME, id, name),
    remove: (id: string) => ipcRenderer.invoke(IPC.PRESET_DELETE, id),
    setDefault: (id: string) => ipcRenderer.invoke(IPC.PRESET_SET_DEFAULT, id),
    spawnById: (id: string) => ipcRenderer.invoke(IPC.PRESET_SPAWN_BY_ID, id),
    template: (id: string) => ipcRenderer.invoke(IPC.PRESET_TEMPLATE, id),
    setWorktree: (id: string, on: boolean) => ipcRenderer.invoke(IPC.PRESET_SET_WORKTREE, id, on),
    savePanel: (captured: CapturedPanel) => ipcRenderer.invoke(IPC.PRESET_SAVE_PANEL, captured),
    markReviewed: (id: string) => ipcRenderer.invoke(IPC.PRESET_MARK_REVIEWED, id)
  },
  // M80. A preset's resolved template, for a template's node.
  // (declared inside `preset` below)
  // Saved shapes of work.
  // M83. The project memory.
  memory: {
    list: (root: string, limit: number) => ipcRenderer.invoke(IPC.MEMORY_LIST, root, limit),
    add: (req) => ipcRenderer.invoke(IPC.MEMORY_ADD, req)
  },
  teammate: {
    list: () => ipcRenderer.invoke(IPC.TEAMMATE_LIST),
    save: (teammate, cwd) => ipcRenderer.invoke(IPC.TEAMMATE_SAVE, teammate, cwd),
    remove: (id: string) => ipcRenderer.invoke(IPC.TEAMMATE_DELETE, id),
    choosePlace: () => ipcRenderer.invoke(IPC.TEAMMATE_CHOOSE_PLACE)
  },
  // M1100. Menu commands for the One zoom window.
  one: {
    onCommand: (listener) => subscribe<OneCommand>(IPC_EVENTS.ONE_COMMAND, listener)
  },
  voice: { model: (act) => ipcRenderer.invoke(IPC.VOICE_MODEL, act) },
  // M1260. The menu bar panel's asks, answered by the window that holds the rooms.
  quick: {
    news: (news) => ipcRenderer.invoke(IPC.QUICK_VIEW, news),
    onAsk: (answer) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof answer>[0] }): void => {
        Promise.resolve().then(() => answer(envelope.req)).then(
          (reply) => ipcRenderer.send(envelope.replyChannel, reply),
          (e: unknown) => ipcRenderer.send(envelope.replyChannel, { ok: false, reason: e instanceof Error ? e.message : String(e) }))
      }
      ipcRenderer.on(IPC_EVENTS.QUICK_ASK, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.QUICK_ASK, wrapped)
    }
  },
  room: {
    list: (workspaceId: string) => ipcRenderer.invoke(IPC.ROOM_LIST, workspaceId),
    save: (workspaceId: string, save) => ipcRenderer.invoke(IPC.ROOM_SAVE, workspaceId, save)
  },
  moving: {
    look: (workspaceId, changes) => ipcRenderer.invoke(IPC.MOVING_LOOK, workspaceId, changes),
    make: (workspaceId, changes, seal) => ipcRenderer.invoke(IPC.MOVING_MAKE, workspaceId, changes, seal),
    undo: (workspaceId, moveId) => ipcRenderer.invoke(IPC.MOVING_UNDO, workspaceId, moveId)
  },
  // M127. The shelf, read and written whole.
  shelf: {
    list: () => ipcRenderer.invoke(IPC.SHELF_LIST),
    save: (shelf) => ipcRenderer.invoke(IPC.SHELF_SAVE, shelf)
  },
  // M128. One plugin's details text, verbatim.
  plugin: {
    details: (id) => ipcRenderer.invoke(IPC.PLUGIN_DETAILS, id)
  },
  routine: {
    list: () => ipcRenderer.invoke(IPC.ROUTINE_LIST),
    save: (routine) => ipcRenderer.invoke(IPC.ROUTINE_SAVE, routine),
    remove: (id: string) => ipcRenderer.invoke(IPC.ROUTINE_DELETE, id),
    run: (id: string) => ipcRenderer.invoke(IPC.ROUTINE_RUN, id),
    onFire: (listener) => subscribe<PersistedRoutine>(IPC_EVENTS.ROUTINE_FIRE, listener)
  },
  template: {
    list: () => ipcRenderer.invoke(IPC.TEMPLATE_LIST),
    save: (template, expectedRevision) => ipcRenderer.invoke(IPC.TEMPLATE_SAVE, template, expectedRevision),
    remove: (id: string) => ipcRenderer.invoke(IPC.TEMPLATE_DELETE, id)
  },
  prompt: {
    list: (cwd: string | null) => ipcRenderer.invoke(IPC.PROMPT_LIST, cwd),
    save: (name: string, body: string) => ipcRenderer.invoke(IPC.PROMPT_SAVE, name, body),
    remove: (id: string) => ipcRenderer.invoke(IPC.PROMPT_DELETE, id)
  },
  files: {
    list: (path: string, all?: true) => ipcRenderer.invoke(IPC.FS_LIST, path, all)
  },
  env: {
    report: (again?: boolean) => ipcRenderer.invoke(IPC.ENV_REPORT, again === true),
    engines: (again?: boolean) => ipcRenderer.invoke(IPC.ENV_ENGINES, again === true),
    adoptable: () => ipcRenderer.invoke(IPC.TMUX_ADOPTABLE)
  },
  combine: {
    run: (req: { root: string; lanes: string[] }) => ipcRenderer.invoke(IPC.COMBINE_RUN, req),
    inputs: (req: { root: string; lanes: string[] }) => ipcRenderer.invoke(IPC.COMBINE_INPUTS, req),
    integrate: (req: unknown) => ipcRenderer.invoke(IPC.COMBINE_INTEGRATE, req),
    receipts: (root: string) => ipcRenderer.invoke(IPC.COMBINE_RECEIPTS, root)
  },
  lane: {
    merge: (req: unknown) => ipcRenderer.invoke(IPC.LANE_MERGE, req),
    update: (lane: string) => ipcRenderer.invoke(IPC.LANE_UPDATE, lane),
    clashes: (lane: string) => ipcRenderer.invoke(IPC.LANE_CLASHES, lane),
    history: (req) => ipcRenderer.invoke(IPC.REPLAY_HISTORY, req),
    publish: (req: unknown) => ipcRenderer.invoke(IPC.LANE_PUBLISH, req),
    radar: (lanes: unknown) => ipcRenderer.invoke(IPC.LANE_RADAR, lanes)
  },
  vm: {
    lanes: () => ipcRenderer.invoke(IPC.VM_LANES),
    onChanged: (listener) => subscribe<VmLaneInfo[]>(IPC_EVENTS.VM_LANES_CHANGED, listener)
  },
  cloud: {
    list: () => ipcRenderer.invoke(IPC.CLOUD_LIST),
    dispatch: (req: unknown) => ipcRenderer.invoke(IPC.CLOUD_DISPATCH, req),
    refresh: (id: string) => ipcRenderer.invoke(IPC.CLOUD_REFRESH, id),
    forget: (id: string) => ipcRenderer.invoke(IPC.CLOUD_FORGET, id),
    merge: (id: string) => ipcRenderer.invoke(IPC.CLOUD_MERGE, id),
    radar: (lanes: unknown) => ipcRenderer.invoke(IPC.CLOUD_RADAR, lanes),
    onChanged: (listener) => subscribe<CloudLaneView>(IPC_EVENTS.CLOUD_CHANGED, listener)
  },
  // M570 (lane O). The lessons a review taught.
  learn: {
    read: (roots: unknown) => ipcRenderer.invoke(IPC.LEARN_READ, roots),
    record: (facts: unknown) => ipcRenderer.invoke(IPC.LEARN_RECORD, facts),
    propose: (req: unknown) => ipcRenderer.invoke(IPC.LEARN_PROPOSE, req),
    decide: (req: unknown) => ipcRenderer.invoke(IPC.LEARN_DECIDE, req),
    prove: (req: unknown) => ipcRenderer.invoke(IPC.LEARN_PROVE, req)
  },
  tonight: {
    start: (batch: unknown) => ipcRenderer.invoke(IPC.TONIGHT_START, batch),
    stop: () => ipcRenderer.invoke(IPC.TONIGHT_STOP),
    status: () => ipcRenderer.invoke(IPC.TONIGHT_STATUS)
  },
  fork: {
    turns: (panelId: string) => ipcRenderer.invoke(IPC.FORK_TURNS, panelId),
    branch: (req: unknown) => ipcRenderer.invoke(IPC.FORK_BRANCH, req)
  },
  tournament: {
    start: (spec: unknown) => ipcRenderer.invoke(IPC.TOURNAMENT_START, spec),
    stop: () => ipcRenderer.invoke(IPC.TOURNAMENT_STOP),
    status: () => ipcRenderer.invoke(IPC.TOURNAMENT_STATUS)
  },
  sealing: {
    status: () => ipcRenderer.invoke(IPC.SEALING_STATUS),
    startOver: () => ipcRenderer.invoke(IPC.SEALING_START_OVER)
  },
  setup: {
    read: (cwd: string) => ipcRenderer.invoke(IPC.SETUP_READ, cwd),
    save: (setup: unknown) => ipcRenderer.invoke(IPC.SETUP_SAVE, setup),
    prepare: (req: { lane: string }) => ipcRenderer.invoke(IPC.SETUP_PREPARE, req),
    preflight: (req: { root: string; tools: readonly string[] }) => ipcRenderer.invoke(IPC.SETUP_PREFLIGHT, req)
  },
  editor: {
    open: (target: unknown) => ipcRenderer.invoke(IPC.EDITOR_OPEN, target)
  },
  recipes: {
    list: () => ipcRenderer.invoke(IPC.RECIPE_LIST),
    save: (recipe: unknown) => ipcRenderer.invoke(IPC.RECIPE_SAVE, recipe),
    remove: (id: string) => ipcRenderer.invoke(IPC.RECIPE_DELETE, id),
    history: (id: string) => ipcRenderer.invoke(IPC.RECIPE_HISTORY, id)
  },
  rules: {
    list: () => ipcRenderer.invoke(IPC.RULES_LIST),
    save: (rule: unknown) => ipcRenderer.invoke(IPC.RULES_SAVE, rule),
    remove: (id: string) => ipcRenderer.invoke(IPC.RULES_REMOVE, id),
    pause: (id: string, paused: boolean) => ipcRenderer.invoke(IPC.RULES_PAUSE, id, paused),
    setOn: (on: boolean) => ipcRenderer.invoke(IPC.RULES_SWITCH, on),
    consider: (req: unknown) => ipcRenderer.invoke(IPC.RULES_CONSIDER, req),
    onChanged: (listener) => subscribe<void>(IPC_EVENTS.RULES_CHANGED, listener)
  },
  phone: {
    view: () => ipcRenderer.invoke(IPC.PHONE_VIEW),
    act: (act: unknown) => ipcRenderer.invoke(IPC.PHONE_ACT, act),
    onChanged: (listener) => subscribe<void>(IPC_EVENTS.PHONE_CHANGED, listener)
  },
  ledger: {
    list: (panelId: string, limit: number) => ipcRenderer.invoke(IPC.LEDGER_LIST, panelId, limit),
    timeline: (filter: TimelineFilter, limit: number) => ipcRenderer.invoke(IPC.LEDGER_TIMELINE, filter, limit),
    event: (row: Omit<EventRow, 'kind'>) => ipcRenderer.invoke(IPC.LEDGER_EVENT, row),
    output: (runId: string) => ipcRenderer.invoke(IPC.CHECK_OUTPUT, runId),
    usage: (since: number) => ipcRenderer.invoke(IPC.LEDGER_USAGE, since)
  },
  agentSession: {
    create: (spec) => ipcRenderer.invoke(IPC.AGENT_CREATE, spec),
    send: (id, text, attachments) => ipcRenderer.invoke(IPC.AGENT_SEND, id, text, attachments ?? []),
    clipboardImage: () => ipcRenderer.invoke(IPC.AGENT_CLIPBOARD_IMAGE),
    clipboardFile: () => ipcRenderer.invoke(IPC.ATTACHMENT_CLIPBOARD_FILE),
    interrupt: (id) => ipcRenderer.invoke(IPC.AGENT_INTERRUPT, id),
    cancelQueued: (id) => ipcRenderer.invoke(IPC.AGENT_CANCEL_QUEUED, id),
    terminate: (id) => ipcRenderer.invoke(IPC.AGENT_TERMINATE, id),
    takeOver: (id, now) => ipcRenderer.invoke(IPC.AGENT_TAKE_OVER, id, now === true),
    handBack: (id) => ipcRenderer.invoke(IPC.AGENT_HAND_BACK, id),
    queueEdit: (req) => ipcRenderer.invoke(IPC.AGENT_QUEUE_EDIT, req),
    sendCorrection: (id, text, attachments) => ipcRenderer.invoke(IPC.AGENT_SEND_CORRECTION, id, text, attachments ?? []),
    dispose: (req) => ipcRenderer.invoke(IPC.AGENT_DISPOSE, req),
    answer: (req) => ipcRenderer.invoke(IPC.AGENT_ANSWER, req),
    list: () => ipcRenderer.invoke(IPC.AGENT_LIST),
    transcript: (id) => ipcRenderer.invoke(IPC.AGENT_TRANSCRIPT, id),
    importSession: (req) => ipcRenderer.invoke(IPC.AGENT_IMPORT, req),
    onEvent: (listener) => subscribe<AgentSessionEvent>(IPC_EVENTS.AGENT_EVENT, listener),
    autoStart: (req) => ipcRenderer.invoke(IPC.AGENT_AUTO_START, req),
    autoStop: (id) => ipcRenderer.invoke(IPC.AGENT_AUTO_STOP, id),
    grants: (id) => ipcRenderer.invoke(IPC.AGENT_GRANTS, id),
    revokeGrants: (id) => ipcRenderer.invoke(IPC.AGENT_REVOKE_GRANTS, id),
    poolStart: (req) => ipcRenderer.invoke(IPC.AGENT_POOL_START, req),
    poolStop: (req) => ipcRenderer.invoke(IPC.AGENT_POOL_STOP, req),
    onPoolEvent: (listener) => {
      const wrapped = (_event: IpcRendererEvent, e: Parameters<typeof listener>[0]): void => listener(e)
      ipcRenderer.on(IPC_EVENTS.POOL_EVENT, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.POOL_EVENT, wrapped)
    }
  },
  snapshot: {
    list: () => ipcRenderer.invoke(IPC.SNAPSHOT_LIST),
    restore: (at, afterId) => ipcRenderer.invoke(IPC.SNAPSHOT_RESTORE, at, afterId)
  },
  vault: {
    read: (root) => ipcRenderer.invoke(IPC.VAULT_READ, root),
    onChanged: (listener) => subscribe<void>(IPC_EVENTS.VAULT_CHANGED, () => listener())
  },
  watcher: {
    create: (req) => ipcRenderer.invoke(IPC.WATCHER_CREATE, req),
    run: (id) => ipcRenderer.invoke(IPC.WATCHER_RUN, id),
    stop: (id) => ipcRenderer.invoke(IPC.WATCHER_STOP, id),
    dispose: (id) => ipcRenderer.invoke(IPC.WATCHER_DISPOSE, id),
    list: () => ipcRenderer.invoke(IPC.WATCHER_LIST),
    onState: (listener) => subscribe<WatcherStateEvent>(IPC_EVENTS.WATCHER_STATE, listener)
  },
  spawn: {
    sheet: (req: SpawnRequest) => ipcRenderer.invoke(IPC.SPAWN_SHEET, req),
    recent: () => ipcRenderer.invoke(IPC.SPAWN_RECENT),
    recentUsed: () => ipcRenderer.invoke(IPC.SPAWN_RECENT_USED),
    onOpenSheet: (listener) => subscribe<unknown>(IPC_EVENTS.SPAWN_OPEN_SHEET, (which) => listener(which === 'task' ? 'task' : undefined))
  },
  links: {
    open: (req: { panelId: string; target: string }) => ipcRenderer.invoke(IPC.LINK_OPEN, req)
  },
  export: {
    panelText: (req: PanelTextExportRequest) => ipcRenderer.invoke(IPC.EXPORT_PANEL_TEXT, req),
    canvasPng: () => ipcRenderer.invoke(IPC.EXPORT_CANVAS_PNG),
    flowchart: (req) => ipcRenderer.invoke(IPC.EXPORT_FLOWCHART, req),
    nightFilm: (req) => ipcRenderer.invoke(IPC.EXPORT_NIGHT_FILM, req)
  },
  film: {
    night: (req) => ipcRenderer.invoke(IPC.FILM_NIGHT, req)
  },
  tool: {
    generate: (req: { description: string; folder: string }) => ipcRenderer.invoke(IPC.TOOL_GENERATE, req)
  },
  goalTeam: {
    draft: (req) => ipcRenderer.invoke(IPC.TEAM_DRAFT, req)
  },
  lead: {
    plan: (req) => ipcRenderer.invoke(IPC.LEAD_PLAN, req),
    answer: (req) => ipcRenderer.invoke(IPC.LEAD_ANSWER, req)
  },
  // M320. The task doors.
  tasks: {
    evidence: (req) => ipcRenderer.invoke(IPC.TASK_EVIDENCE, req),
    index: () => ipcRenderer.invoke(IPC.TASK_EVIDENCE_INDEX),
    exportHandoff: (req) => ipcRenderer.invoke(IPC.TASK_EXPORT_HANDOFF, req)
  },
  diagnostics: {
    sample: () => ipcRenderer.invoke(IPC.DIAGNOSTICS_SAMPLE),
    prepare: (snapshot: DiagnosticsSnapshot) => ipcRenderer.invoke(IPC.DIAGNOSTICS_PREVIEW, snapshot),
    export: (previewId: string) => ipcRenderer.invoke(IPC.DIAGNOSTICS_EXPORT, previewId)
  },
  session: {
    info: () => ipcRenderer.invoke(IPC.SESSION_BACKEND),
    lastExit: () => ipcRenderer.invoke(IPC.SESSION_LAST_EXIT),
    crashReport: () => ipcRenderer.invoke(IPC.CRASH_REPORT_DRAFT),
    usageSummary: () => ipcRenderer.invoke(IPC.FEEDBACK_USAGE),
    jobs: () => ipcRenderer.invoke(IPC.JOB_LIST),
    recoverJob: (req) => ipcRenderer.invoke(IPC.JOB_RECOVER, req),
    onLive: (listener) => subscribe<LiveSessionUpdate>(IPC_EVENTS.SESSION_LIVE, listener),
    onRecover: (listener) => subscribe<OrphanRow[]>(IPC_EVENTS.SESSION_RECOVER, listener),
    onSubagents: (listener) => subscribe<SubagentUpdate>(IPC_EVENTS.SUBAGENT_STATE, listener),
    onUsage: (listener) =>
      subscribe<{ panelId: PanelId; usage: PanelUsage }>(IPC_EVENTS.USAGE_PANEL, listener),
    onHost: (listener) => subscribe<HostState>(IPC_EVENTS.SESSION_HOST, listener)
  },
  settings: {
    list: () => ipcRenderer.invoke(IPC.SETTINGS_LIST),
    set: (id: string, value: SettingValue) => ipcRenderer.invoke(IPC.SETTINGS_SET, id, value),
    onChanged: (listener) => subscribe<string>(IPC_EVENTS.SETTINGS_CHANGED, listener)
  },
  agent: {
    onState: (listener) => subscribe<AgentStateUpdate>(IPC_EVENTS.AGENT_STATE, listener),
    acknowledge: (panelId: PanelId) => ipcRenderer.invoke(IPC.AGENT_ACKNOWLEDGE, panelId),
    onAttentionJump: (listener) => subscribe<PanelId>(IPC_EVENTS.ATTENTION_JUMP, listener)
  },
  workspace: {
    list: () => ipcRenderer.invoke(IPC.WORKSPACE_LIST),
    activate: (id: string, outgoing: CanvasState) =>
      ipcRenderer.invoke(IPC.WORKSPACE_ACTIVATE, id, outgoing),
    create: (name: string) => ipcRenderer.invoke(IPC.WORKSPACE_CREATE, name),
    rename: (id: string, name: string) =>
      ipcRenderer.invoke(IPC.WORKSPACE_RENAME, id, name),
    remove: (id: string) => ipcRenderer.invoke(IPC.WORKSPACE_DELETE, id),
    merged: () => ipcRenderer.invoke(IPC.WORKSPACE_MERGED),
    movePanels: (panelIds: PanelId[], target: { workspaceId: string } | { newName: string }) =>
      ipcRenderer.invoke(IPC.WORKSPACE_MOVE_PANELS, panelIds, target)
  },
  review: {
    panel: (panelId: PanelId) => ipcRenderer.invoke(IPC.REVIEW_PANEL, panelId),
    baseline: (panelId: PanelId) => ipcRenderer.invoke(IPC.REVIEW_BASELINE, panelId),
    at: (subject: ReviewSubject) => ipcRenderer.invoke(IPC.REVIEW_AT, subject),
    diff: (req: ReviewDiffRequest) => ipcRenderer.invoke(IPC.REVIEW_DIFF, req),
    commit: (req: ReviewCommitRequest) => ipcRenderer.invoke(IPC.REVIEW_COMMIT, req),
    discard: (req: ReviewDiscardRequest) => ipcRenderer.invoke(IPC.REVIEW_DISCARD, req),
    across: (root: string) => ipcRenderer.invoke(IPC.REVIEW_ACROSS, root),
    identity: (req: { root: string; base: string }) => ipcRenderer.invoke(IPC.REVIEW_IDENTITY, req)
  },
  git: {
    status: (root: string) => ipcRenderer.invoke(IPC.GIT_STATUS, root),
    root: (dir: string) => ipcRenderer.invoke(IPC.GIT_ROOT, dir),
  },
  scrollback: {
    tail: (req: { panelId: string; lines: number }) => ipcRenderer.invoke(IPC.SCROLLBACK_TAIL, req),
    clear: () => ipcRenderer.invoke(IPC.SCROLLBACK_CLEAR),
    search: (query: string) => ipcRenderer.invoke(IPC.SCROLLBACK_SEARCH, query)
  },
  worktree: {
    list: () => ipcRenderer.invoke(IPC.WORKTREE_LIST),
    remove: (id: string) => ipcRenderer.invoke(IPC.WORKTREE_REMOVE, id),
    reveal: (id: string) => ipcRenderer.invoke(IPC.WORKTREE_REVEAL, id)
  },
  credential: {
    list: () => ipcRenderer.invoke(IPC.CREDENTIAL_LIST),
    set: (req: { service: string; token: string }) => ipcRenderer.invoke(IPC.CREDENTIAL_SET, req),
    remove: (service: string) => ipcRenderer.invoke(IPC.CREDENTIAL_DELETE, service),
    verify: (service: string) => ipcRenderer.invoke(IPC.CREDENTIAL_VERIFY, service)
  },
  auth: {
    login: () => ipcRenderer.invoke(IPC.AUTH_LOGIN),
    logout: (githubId?: string) => ipcRenderer.invoke(IPC.AUTH_LOGOUT, githubId),
    sessions: () => ipcRenderer.invoke(IPC.AUTH_SESSIONS),
    use: (githubId: string) => ipcRenderer.invoke(IPC.AUTH_USE, githubId),
    status: () => ipcRenderer.invoke(IPC.AUTH_STATUS),
    onChanged: (listener) => subscribe<AccountSessionMeta[]>(IPC_EVENTS.AUTH_CHANGED, listener)
  },
  presence: {
    report: (local) => ipcRenderer.invoke(IPC.PRESENCE_LOCAL, local),
    rosters: () => ipcRenderer.invoke(IPC.PRESENCE_ROSTERS),
    onRemote: (listener) => subscribe<PresenceRoster>(IPC_EVENTS.PRESENCE_REMOTE, listener)
  },
  sharedCanvas: {
    op: (op) => ipcRenderer.invoke(IPC.CANVAS_OP, op),
    view: () => ipcRenderer.invoke(IPC.CANVAS_SHARED_VIEW),
    onView: (listener) => subscribe<CanvasSharedView | null>(IPC_EVENTS.CANVAS_SHARED, listener),
    share: (req) => ipcRenderer.invoke(IPC.WORKSPACE_SHARE, req),
    shares: () => ipcRenderer.invoke(IPC.WORKSPACE_SHARES),
    open: (shareId) => ipcRenderer.invoke(IPC.WORKSPACE_OPEN_SHARE, shareId),
    setMember: (req) => ipcRenderer.invoke(IPC.WORKSPACE_SHARE_MEMBER, req),
    members: (shareId) => ipcRenderer.invoke(IPC.WORKSPACE_SHARE_MEMBERS, shareId)
  },
  sharedText: {
    open: (workspaceId) => ipcRenderer.invoke(IPC.TEXT_OPEN, workspaceId),
    close: (workspaceId) => ipcRenderer.invoke(IPC.TEXT_CLOSE, workspaceId),
    update: (workspaceId, update) => ipcRenderer.invoke(IPC.TEXT_UPDATE, workspaceId, update),
    onRemote: (listener) => subscribe<SharedTextPush>(IPC_EVENTS.TEXT_REMOTE, listener)
  },
  world: {
    onEvents: (listener) => subscribe<unknown[]>(IPC_EVENTS.WORLD_EVENTS, listener),
    onConnection: (listener) => subscribe<WorldConnection>(IPC_EVENTS.WORLD_CONNECTION, listener),
    status: () => ipcRenderer.invoke(IPC.WORLD_STATUS),
    retry: () => ipcRenderer.invoke(IPC.WORLD_RETRY)
  },
  team: {
    list: (orgId) => ipcRenderer.invoke(IPC.TEAM_LIST, orgId),
    observe: (req) => ipcRenderer.invoke(IPC.TEAM_OBSERVE, req),
    onObserved: (listener) => subscribe<TeamObserved>(IPC_EVENTS.TEAM_OBSERVED, listener),
    asks: () => ipcRenderer.invoke(IPC.TEAM_ASKS),
    answerAsk: (req) => ipcRenderer.invoke(IPC.TEAM_ASK_ANSWER, req),
    onAsks: (listener) => subscribe<TeamAskRow[]>(IPC_EVENTS.TEAM_ASKS_CHANGED, listener),
    flow: () => ipcRenderer.invoke(IPC.TEAM_FLOW),
    writeFlow: (req) => ipcRenderer.invoke(IPC.TEAM_FLOW_WRITE, req),
    onFlow: (listener) => subscribe<TeamFlowSnapshot>(IPC_EVENTS.TEAM_FLOW_CHANGED, listener)
  },
  broker: {
    audit: (limit, service) => ipcRenderer.invoke(IPC.BROKER_AUDIT, limit, service)
  },
  github: {
    list: (panelId) => ipcRenderer.invoke(IPC.GITHUB_LIST, panelId),
    publish: (req) => ipcRenderer.invoke(IPC.GITHUB_PUBLISH, req)
  },
  file: {
    open: () => ipcRenderer.invoke(IPC.FILE_OPEN),
    read: (req: FileReadRequest) => ipcRenderer.invoke(IPC.FILE_READ, req),
    close: (panelId: PanelId) => ipcRenderer.invoke(IPC.FILE_CLOSE, panelId),
    write: (req: FileWriteRequest) => ipcRenderer.invoke(IPC.FILE_WRITE, req),
    create: (req: FileCreateRequest) => ipcRenderer.invoke(IPC.FILE_CREATE, req),
    onChanged: (listener) => subscribe<FileChangedEvent>(IPC_EVENTS.FILE_CHANGED, listener),
    pathForFile: (file: File) => webUtils.getPathForFile(file)
  },
  toolbox: {
    read: (req: ToolboxReadRequest) => ipcRenderer.invoke(IPC.TOOLBOX_READ, req),
    permissions: (req: ToolboxPermissionsRequest) => ipcRenderer.invoke(IPC.TOOLBOX_PERMISSIONS, req)
  },
  // M129. The four writers. Main derives the writable roots itself — the
  // renderer names a path, never a root.
  skill: {
    write: (req) => ipcRenderer.invoke(IPC.SKILL_WRITE, req),
    create: (req) => ipcRenderer.invoke(IPC.SKILL_CREATE, req),
    rename: (req) => ipcRenderer.invoke(IPC.SKILL_RENAME, req),
    remove: (req) => ipcRenderer.invoke(IPC.SKILL_DELETE, req),
    trail: (panelId) => ipcRenderer.invoke(IPC.SKILL_TRAIL, panelId)
  },
  browser: {
    read: (req) => ipcRenderer.invoke(IPC.BROWSER_READ, req)
  },
  preview: {
    discover: (req) => ipcRenderer.invoke(IPC.PREVIEW_DISCOVER, req),
    capture: (req) => ipcRenderer.invoke(IPC.PREVIEW_CAPTURE, req)
  },
  asset: {
    put: (req) => ipcRenderer.invoke(IPC.ASSET_PUT, req),
    choose: () => ipcRenderer.invoke(IPC.ASSET_CHOOSE)
  },
  docx: {
    import: (req) => ipcRenderer.invoke(IPC.DOCX_IMPORT, req)
  },
  flowchart: {
    read: (req) => ipcRenderer.invoke(IPC.FLOWCHART_READ, req)
  },
  node: {
    fetch: (req) => ipcRenderer.invoke(IPC.NODE_FETCH, req)
  },
  portable: {
    write: (req) => ipcRenderer.invoke(IPC.PORTABLE_EXPORT, req),
    read: (req) => ipcRenderer.invoke(IPC.PORTABLE_IMPORT, req)
  },
  pack: {
    read: (req) => ipcRenderer.invoke(IPC.PACK_READ, req),
    add: (req) => ipcRenderer.invoke(IPC.PACK_ADD, req),
    write: (req) => ipcRenderer.invoke(IPC.PACK_EXPORT, req),
    sample: () => ipcRenderer.invoke(IPC.PACK_SAMPLE)
  },
  board: {
    lane: (req) => ipcRenderer.invoke(IPC.BOARD_LANE, req),
    laneStatus: (req) => ipcRenderer.invoke(IPC.BOARD_LANE_STATUS, req),
    openPr: (req) => ipcRenderer.invoke(IPC.BOARD_OPEN_PR, req),
    commentPr: (req) => ipcRenderer.invoke(IPC.BOARD_COMMENT_PR, req),
    repositories: (req) => ipcRenderer.invoke(IPC.BOARD_REPOSITORIES, req)
  },
  update: {
    check: () => ipcRenderer.invoke(IPC.UPDATE_CHECK)
  },
  image: {
    read: (path) => ipcRenderer.invoke(IPC.IMAGE_READ, path)
  },
  starter: {
    prepare: () => ipcRenderer.invoke(IPC.STARTER_PREPARE)
  },
  practice: {
    prepare: (project) => ipcRenderer.invoke(IPC.PRACTICE_PREPARE, project),
    picture: (dir, name) => ipcRenderer.invoke(IPC.PRACTICE_PICTURE, dir, name),
    room: () => ipcRenderer.invoke(IPC.PRACTICE_ROOM)
  },
  platform: process.platform,
  telemetry: { enabled: telemetryEnabled },
  // The startup splash needs the version BEFORE first paint; the update
  // check's answer is async and belongs to the update notice.
  appVersion: (process.argv.find((a) => a.startsWith('--tc-version=')) ?? '').slice('--tc-version='.length),
  // M407 follow-up. A FIELD like `platform`: the folder main's expandTilde
  // reads, so a terminal's name can fold `/Users/<me>/x` and `~/x` into one place.
  // Main stamps it as `--tc-home=` on argv: a sandboxed preload has no `os`.
  home: (process.argv.find((a) => a.startsWith('--tc-home=')) ?? '').slice('--tc-home='.length),
  // M610. A FIELD like `platform`: the hosted page stamps `--tc-hosted=1`
  // (src/host-web/install.ts); the desktop app never does.
  hosted: process.argv.includes('--tc-hosted=1'),
  // M702. Kit panels: two invokes for the review sheet, and the socket's
  // three asks answered on board:add's ephemeral reply channel.
  kits: {
    list: () => ipcRenderer.invoke(IPC.KITS_LIST),
    set: (req) => ipcRenderer.invoke(IPC.KITS_SET, req),
    onChanged: (listener) => {
      const wrapped = (): void => listener()
      ipcRenderer.on(IPC_EVENTS.KITS_CHANGED, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.KITS_CHANGED, wrapped)
    },
    onAdd: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        ipcRenderer.send(envelope.replyChannel, handle(envelope.req))
      }
      ipcRenderer.on(IPC_EVENTS.KIT_ADD, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.KIT_ADD, wrapped)
    },
    onVerb: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        handle(envelope.req).then((reply) => ipcRenderer.send(envelope.replyChannel, reply),
          () => ipcRenderer.send(envelope.replyChannel, { kind: 'refused', reason: 'the kit panel could not run the command' }))
      }
      ipcRenderer.on(IPC_EVENTS.KIT_VERB, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.KIT_VERB, wrapped)
    },
    onReview: (listener) => {
      const wrapped = (_event: IpcRendererEvent, req: Parameters<typeof listener>[0]): void => listener(req)
      ipcRenderer.on(IPC_EVENTS.KIT_REVIEW, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.KIT_REVIEW, wrapped)
    }
  },
  wires: {
    onAsk: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        Promise.resolve().then(() => handle(envelope.req)).then(
          (reply) => ipcRenderer.send(envelope.replyChannel, reply),
          () => ipcRenderer.send(envelope.replyChannel, { kind: 'refused', reason: 'the canvas could not answer that wire line' }))
      }
      ipcRenderer.on(IPC_EVENTS.WIRE_ASK, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.WIRE_ASK, wrapped)
    }
  },
  decide: {
    onAsk: (handle) => {
      const wrapped = (_event: IpcRendererEvent, envelope: { replyChannel: string; req: Parameters<typeof handle>[0] }): void => {
        // Nothing is said for one that broke: it may have gone through, and main says exactly that when it is told nothing.
        handle(envelope.req).then((reply) => ipcRenderer.send(envelope.replyChannel, reply),
          (e: unknown) => { console.error('an answer from outside the window failed', e); ipcRenderer.send(envelope.replyChannel, null) })
      }
      ipcRenderer.on(IPC_EVENTS.DECIDE_ASK, wrapped)
      return () => ipcRenderer.removeListener(IPC_EVENTS.DECIDE_ASK, wrapped)
    },
    changed: () => { void ipcRenderer.invoke(IPC.DECIDE_CHANGED) }
  },
  boot: {
    onProgress: (listener) => {
      bootListener = listener
      const queued = bootQueue.splice(0, bootQueue.length)
      for (const event of queued) listener(event)
      return () => { if (bootListener === listener) bootListener = null }
    }
  }
}

contextBridge.exposeInMainWorld('canvas', bridge)
