import { randomBytes, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { homedir, networkInterfaces } from 'node:os'
import { connect as netConnect } from 'node:net'
import { join } from 'node:path'
import { AgentSessionManager } from '../agent-session'
import { createAttachmentFiles } from '../attachments'
import { claudeCliRunner } from '../claude-cli-runner'
import { runAutoCheck } from '../auto-check-runner'
import { createTonightRunner } from '../tonight-runner'
import { app, powerSaveBlocker } from 'electron'
import { createVmLanes } from '../vm-lanes'
import { probeVmRuntimesLive, vmProxyPlace } from '../vm-runtime'
import { createEgressLog, createVmProxy } from '../vm-proxy'
import { createVmDoors } from '../vm-doors'
import { whichFromEnv } from '../shell-env'
import { customAcpCommand, setCustomAcpCommand, splitAcpCommand } from '../backend-adapters'
import { codexHomeOf, createCodexSessionReader } from '../codex-session-reader'
import { BACKENDS } from '../../shared/agent-backends'
import { VM_DEFAULT_CPUS, VM_DEFAULT_IMAGE, VM_DEFAULT_MEMORY_MIB } from '../../shared/vm-lane'
import { createPoolCaller } from '../pool-caller'
import { createJobHandlers, type JobHandlers } from '../job-recovery'
import type { RepoMark } from '../../shared/job-journal'
import { createApprovalTracker } from '../approvals'
import { expandTilde } from '../pty-manager'
import { requestFromRendererWith } from '../ipc'
import { resolveTranscript } from '../transcript-reader'
import { carriedMeter } from '../agent-transcript-log'
import { windowUtilization } from '../../shared/rate-limit'
import { promptCount } from '../../shared/turn-fork'
import { effectiveCaps, type AgentCaps, type AgentSessionEvent } from '../../shared/agent-session'
import { IPC_EVENTS, type PoolMintReply, type PoolMintRequest } from '../../shared/ipc-contract'
import type { PanelTokens, MainState } from './context'
import type { Stores } from './stores'
import { changedSince, markFolder } from '../folder-changes'

/**
 * M71/M76/M138. The agent runtime, its approval tracker and the pool caller —
 * built together because they are one cycle: the manager asks the tracker for
 * a pre-answered grant, the tracker subscribes to the manager's events, and
 * the pool folds the manager's own cumulative spend.
 *
 * Called from `app.whenReady()` AFTER the env probe, for the reason the
 * PtyManager is: the manager needs the login environment (how the CLI finds
 * its login and its config) and the CLI's resolved path. It writes all three
 * back onto `state`, which is where every handler reads them from.
 */
export function startAgentRuntime(state: MainState, stores: Stores, tokens: PanelTokens): void {
  const { layoutStore, agentTranscripts, attention, controlSocketPath, launcherDir } = stores
  // M351. A chat panel's own caps by its id (a session's id IS its panel's), in any workspace.
  const chatCapsOf = (id: string): AgentCaps | undefined => {
    for (const w of layoutStore.current().workspaces) {
      for (const p of w.panels) if (p.id === id && p.kind === 'chat') return p.chat.caps
    }
    return undefined
  }
  const env = state.loginEnv

  // M552 (lane J). Sandboxed lanes wrap the runner and the check runner: a
  // panel marked sandboxed runs in a VM, every other spawn is untouched. No
  // probe at launch: an app that never runs a sandboxed task never asks a VM
  // runtime anything. The doors' `prepare` probes before every entry, and
  // every environment report probes too (state.vmProbe).
  // M554. One allowlisting proxy per place a runtime's VMs reach the Mac,
  // started on the first sandboxed run and never before: an app that never
  // runs one never listens. Every CONNECT lands in the egress log, in memory
  // and appended to userData/vm-lanes/egress.jsonl.
  const vmStateRoot = join(app.getPath('userData'), 'vm-lanes')
  const egress = createEgressLog((line) => { mkdirSync(vmStateRoot, { recursive: true }); appendFileSync(join(vmStateRoot, 'egress.jsonl'), line) })
  state.vmEgress = egress
  const proxies = new Map<string, { reach: string; port: number }>()
  const vmLanes = createVmLanes({
    inner: claudeCliRunner,
    runCheck: runAutoCheck,
    exec: (binary, args, execEnv) => { execFile(whichFromEnv(binary, env) ?? binary, args, { env: execEnv, timeout: 30_000 }, () => { /* a VM already gone is the common case */ }) },
    mkdir: (path) => mkdirSync(path, { recursive: true }),
    rm: (path) => rmSync(path, { recursive: true, force: true }),
    realpath: (path) => realpathSync(expandTilde(path)),
    exists: (path) => existsSync(path),
    home: realpathSync(homedir()),
    stateRoot: vmStateRoot,
    runtime: () => state.vmProbe?.chosen ?? null,
    settings: () => ({
      image: String(layoutStore.getSetting('vm.image') || VM_DEFAULT_IMAGE),
      cpus: Number(layoutStore.getSetting('vm.cpus')) || VM_DEFAULT_CPUS,
      memoryMiB: Number(layoutStore.getSetting('vm.memoryMiB')) || VM_DEFAULT_MEMORY_MIB,
      allow: String(layoutStore.getSetting('vm.allowHosts') ?? '').split(',').map((h) => h.trim()).filter((h) => h !== '')
    }),
    proxy: (runtime) => {
      const place = vmProxyPlace(runtime, networkInterfaces())
      const live = place === null ? undefined : proxies.get(place.bind)
      return live === undefined ? null : { host: live.reach, port: live.port }
    },
    newToken: () => randomBytes(24).toString('hex'),
    loginEnv: env,
    onChange: (lanes) => { state.window?.webContents.send(IPC_EVENTS.VM_LANES_CHANGED, lanes) }
  })
  state.vmLanes = vmLanes
  const vmProxy = createVmProxy({ lanes: vmLanes, dial: (host, port) => netConnect(port, host), log: (e) => egress.add(e), now: Date.now })

  // M847. The custom ACP row's program and arguments, read from the setting
  // at SPAWN time (a command typed in Settings applies to the next chat). An
  // absolute path is taken as written; a bare name is resolved on the login
  // PATH like every other CLI, and one not found is no command at all, so the
  // send is refused by the row's own sentence instead of an ENOENT.
  setCustomAcpCommand(() => {
    const words = splitAcpCommand(layoutStore.getSetting('agents.acpCommand'))
    if (words === undefined) return undefined
    const command = words.program.startsWith('/') ? words.program : whichFromEnv(words.program, env)
    return command === null ? undefined : { command, args: words.args }
  })

  // The bare name is kept when the probe found nothing: the spawn then fails
  // with ENOENT and the session reads `exited` with the reason in its stderr
  // tail, which is a named failure. M72 disables the chat verb by name before
  // it gets that far.
  const agents = new AgentSessionManager({
    runner: vmLanes.runner,
    // M1290. A getter: the program may be installed while the app is open (Check again finds it).
    get command() { return state.claudePath ?? 'claude' },
    // M90. Present only when found: an absent codex makes a codex send
    // `refused-backend`, never a spawn of a bare name that ENOENTs.
    ...(state.codexPath === null ? {} : { codex: { command: state.codexPath } }),
    // M118/M119. Present only when found, like codex: the copilot binary serves both its JSONL row and its ACP row.
    // M722. The codex binary likewise serves its app-server row.
    binaries: {
      ...(state.copilotPath === null ? {} : { copilot: { command: state.copilotPath }, acp: { command: state.copilotPath } }),
      ...(state.codexPath === null ? {} : { 'codex-app': { command: state.codexPath } }),
      // M847. The opt-in ACP rows. Present only when found, like the rest.
      ...(state.geminiPath === null ? {} : { gemini: { command: state.geminiPath } }),
      ...(state.opencodePath === null ? {} : { opencode: { command: state.opencodePath } }),
      // A GETTER, so the manager's lookup reads the setting at spawn time
      // (agent-session.ts reads `binaries[backend]?.command` per send).
      get 'acp-custom'() { const c = customAcpCommand(); return c === undefined ? undefined : { command: c.command } }
    },
    hasTurns: (id) => agentTranscripts.read(id).turns.length > 0,
    // M725. Where copilot's images become `--attachment` files, owner-only, for one turn.
    attachmentFiles: createAttachmentFiles(join(app.getPath('temp'), 'terminal-canvas-attachments')),
    // M354. The meter a relaunch starts from, read from the panel's own log.
    carried: (id) => carriedMeter(agentTranscripts.read(id)),
    env,
    newSessionId: () => randomUUID(),
    // M73. Whether the CLI already holds a transcript for a session id —
    // M17's glob, so a restored chat panel that has had a turn resumes and
    // one that never did pins. Decided at spawn, never persisted.
    transcriptExists: (sessionId) => resolveTranscript(sessionId) !== undefined,
    // M82. Read LIVE, like every other setting the manager consults: a ceiling
    // raised in the palette must take effect on the next send.
    limits: () => ({
      maxConcurrent: Number(layoutStore.getSetting('agents.maxConcurrent')) || 0,
      budgetUsd: Number(layoutStore.getSetting('agents.budgetUsd')) || 0,
      budgetWindowPercent: Number(layoutStore.getSetting('agents.budgetWindowPercent')) || 0
    }),
    // M350. Each node's own caps, read LIVE the same way. The context cap is
    // set in thousands, and enforced in tokens.
    // M351. An agent's OWN caps (its chat's record, in main's copy of the
    // layout) stand over those defaults, figure by figure. Main's copy, not
    // the renderer's word: a cap is enforced from what was saved.
    caps: (id) => effectiveCaps(chatCapsOf(id), {
      usd: Number(layoutStore.getSetting('agents.nodeCapUsd')) || 0,
      context: (Number(layoutStore.getSetting('agents.nodeCapContextK')) || 0) * 1000
    }),
    // M98. Resolved at CALL time through `state.approvals`: the tracker is
    // created after the manager (it subscribes to it), so a captured
    // reference here would be null for the life of the app.
    // M1201. Its browser stops with it, at once, and it is told that it has one.
    onInterrupt: (id, why) => state.browsers?.interrupted(id, why),
    browserDir: (id, cwd, order) => state.browsers?.dirFor(id, cwd, order),
    preAnswer: (id, toolName, input) => state.approvals?.granted(id, toolName, input) ?? false
    ,
    // M475. A gated auto run's check: the login shell, the session's folder.
    // M552. A sandboxed lane's check runs in its own fresh VM instead.
    runCheck: vmLanes.runCheck,
    watchFolder: async (cwd) => {
      const mark = await markFolder(stores.gitRunner, cwd)
      return mark === null ? null : { changes: () => changedSince(stores.gitRunner, mark) }
    },
    // M102. Each headless session gets the door and its OWN panel id and token
    // — the same block PtyManager gives a terminal — so `tc api` from a chat
    // is that chat's, never a claim.
    envFor: (id) => ({
      ...env,
      TC_CONTROL_SOCKET: controlSocketPath,
      TC_PANEL_ID: id,
      TC_PANEL_TOKEN: tokens.of(id),
      PATH: env['PATH'] === undefined || env['PATH'] === '' ? launcherDir : `${launcherDir}:${env['PATH']}`
    })
  })
  state.agents = agents

  // M477. Tonight: one auto run at a time through the night. The Mac stays
  // awake (`prevent-app-suspension`: the display may sleep, the app may not)
  // only while a batch runs; the runner releases the blocker on every exit.
  state.tonight = createTonightRunner({
    startAuto: (id, opts) => agents.startAuto(id, opts),
    stopAuto: (id) => agents.stopAuto(id),
    hasSession: (id) => agents.get(id) !== undefined,
    subscribe: (cb) => agents.subscribe(cb),
    rateLimit: () => agents.rateLimit(),
    spentOf: (id) => { const snap = agents.get(id); return snap?.meter?.spentUsd ?? snap?.costUsd ?? 0 },
    blocker: { start: () => powerSaveBlocker.start('prevent-app-suspension'), stop: (id) => { if (powerSaveBlocker.isStarted(id)) powerSaveBlocker.stop(id) } },
    now: Date.now,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
    // M553. A finished batch releases the sandboxed lanes it held.
    onStatus: (status) => state.vmDoors?.tonightStatus(status)
  })

  // M553 (lane J). The doors into a sandboxed lane. `prepare` re-probes and
  // starts the proxy where the chosen runtime's VMs reach the Mac.
  state.vmDoors = createVmDoors({
    lanes: vmLanes,
    agents,
    enabled: () => layoutStore.getSetting('vm.lanes') === true,
    prepare: async () => {
      state.vmProbe = await probeVmRuntimesLive((name) => whichFromEnv(name, env), env)
      const runtime = state.vmProbe.chosen
      if (runtime === null) return { kind: 'refused', reason: 'no VM runtime is usable on this Mac; see Environment… for why' }
      const place = vmProxyPlace(runtime, networkInterfaces())
      if (place === null) return { kind: 'refused', reason: 'the VM network is not up; run `container system start`, then try again' }
      if (!proxies.has(place.bind)) {
        try {
          // Each bind address gets its own server, so the proxy serves the Apple and docker networks at once.
          const one = proxies.size === 0 ? vmProxy : createVmProxy({ lanes: vmLanes, dial: (host, port) => netConnect(port, host), log: (e) => egress.add(e), now: Date.now })
          const port = await one.listen(place.bind)
          proxies.set(place.bind, { reach: place.reach, port })
        } catch (error) {
          return { kind: 'refused', reason: `the sandbox network proxy could not listen on ${place.bind}: ${error instanceof Error ? error.message : String(error)}` }
        }
      }
      return { kind: 'ok' }
    },
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>)
  })

  // M138. The pool's production caller. The list is read HERE (main's, like
  // every file the app reads for an agent; absolute path only, no Places
  // gate — a pool has no teammate, and the file is the user's own), the mint
  // is the RENDERER's over an ephemeral reply (board:add's shape, with a
  // longer wait: a chat is created over IPC before it has an id), the
  // ceilings are M82's read live, and the spend is the sum of the sessions'
  // own cumulative figures, the same fold the manager's ceiling reads (M82)
  // — one rule, two readers.
  state.pool = createPoolCaller({
    agents,
    mint: (req) => {
      const wc = state.window?.webContents
      if (!wc) return Promise.resolve({ kind: 'refused' as const, reason: 'no window to mint the worker in' })
      return requestFromRendererWith<PoolMintReply, PoolMintRequest>(wc, IPC_EVENTS.POOL_MINT, req, { kind: 'refused', reason: 'the canvas did not answer in time' }, 20000)
    },
    readList: (listPath) => {
      const expanded = expandTilde(listPath)
      if (!expanded.startsWith('/')) return { kind: 'error', why: `${listPath} is not an absolute path` }
      try {
        // One item per non-empty line; a `#` line is a comment, so a list can say what it is.
        const items = readFileSync(expanded, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'))
        return items.length === 0 ? { kind: 'error', why: `${listPath} holds no items` } : { kind: 'ok', items }
      } catch (error) {
        return { kind: 'error', why: error instanceof Error ? error.message : String(error) }
      }
    },
    limits: () => ({
      maxConcurrent: Number(layoutStore.getSetting('agents.maxConcurrent')) || 0,
      budgetUsd: Number(layoutStore.getSetting('agents.budgetUsd')) || 0,
      budgetWindowPercent: Number(layoutStore.getSetting('agents.budgetWindowPercent')) || 0
    }),
    // M350. Each node's spend carried across its processes, as the manager's own budget reads it.
    spend: () => agents.list().reduce((sum, snap) => sum + (snap.meter?.spentUsd ?? snap.costUsd ?? 0), 0),
    windowUtil: () => windowUtilization(agents.rateLimit()),
    emit: (event) => { state.window?.webContents.send(IPC_EVENTS.POOL_EVENT, event) },
    // M316. Every transition written through to userData/jobs.json, so a
    // crash, a quit or a closed window leaves a job a person can recover.
    journal: {
      get: (id) => stores.jobs.get(id),
      put: (job) => stores.jobs.put(job),
      update: (id, f) => stores.jobs.update(id, f),
      newId: () => `job-${randomUUID().slice(0, 8)}`,
      now: Date.now,
      repoMark: (cwd) => repoMarkOf(stores, cwd)
    }
  })

  // M76. A pending permission is `needs you` on the terminal's own channel,
  // decided here in main — the renderer's store is a cache of this, never a
  // second author. The label is the chat's directory name.
  const approvals = createApprovalTracker({
    sink: attention.forAgents,
    emitState: (panelId, agentState) => {
      const owner = state.currentUserId()
      state.window?.webContents.send(IPC_EVENTS.AGENT_STATE, { panelId, state: agentState, ...(owner === null ? {} : { owner }) })
    },
    label: (id) => { const cwd = agents.get(id)?.cwd ?? id; return cwd.replace(/\/+$/, '').split('/').pop() || cwd }
  })
  state.approvals = approvals

  // M848 (AG5). A codex chat's tokens per model, read from codex's own session
  // file after each turn and sent on the channel a terminal's usage rides, so
  // the Sessions table's cost and token columns fill for codex too (priced by
  // shared/pricing.ts). The stream's figure is not used: 0.175.0 reports a
  // resumed turn as the thread's total (shared/codex-session-file.ts).
  // CODEX_HOME is read at use from the login env (context.ts's rule).
  const codexSessions = createCodexSessionReader(() => codexHomeOf(state.loginEnv))
  const sendCodexUsage = (panelId: string, threadId: string): void => {
    void codexSessions.read(threadId).then((read) => {
      if (read !== undefined) state.window?.webContents.send(IPC_EVENTS.USAGE_PANEL, { panelId, usage: read.usage })
    }, () => { /* never throws; a read that fails sends nothing, which reads as not known */ })
  }

  // M73. The durable transcript, written from the manager's own events so
  // the renderer never has to echo a turn back; and every event forwarded
  // to the renderer on ONE channel, already batched at the manager.
  agents.subscribe((raw) => {
    // Every event carries its owner — read at the moment of the event, so a
    // sign-in mid-session owns what runs from then on. Stamped HERE, the one
    // fan-out, so presence, the renderer and anything later read one answer.
    const owner = state.currentUserId()
    const event: AgentSessionEvent = owner === null ? raw : { ...raw, owner }
    approvals.apply(event)
    state.browsers?.heard(event)
    if (event.type === 'turn') agentTranscripts.appendTurn(event.id, event.turn)
    if (event.type === 'turn-removed') agentTranscripts.removeTurn(event.id, event.turnId)
    if (event.type === 'result') {
      const snap = agents.get(event.id)
      if (snap) agentTranscripts.appendMeta(event.id, { usage: snap.usage, costUsd: snap.costUsd, ...(snap.meter?.spentUsd === undefined ? {} : { spentUsd: snap.meter.spentUsd }), turns: snap.turns })
      if (snap && BACKENDS[snap.backend ?? 'claude'].sessionFile === 'codex-rollout' && snap.sessionId) sendCodexUsage(event.id, snap.sessionId)
      // M556 (lane K). The tree after this turn, as a hidden ref — named by
      // the prompts the durable transcript holds, never by snap.turns, which
      // restarts with the process. Fire and forget: it never throws.
      if (snap && layoutStore.getSetting('agents.turnSnapshots') === true) {
        void stores.turnForks.capture(event.id, expandTilde(snap.cwd), promptCount(agentTranscripts.read(event.id).turns))
      }
    }
    // Presence folds each workspace's agents into its awareness payload's
    // agentStatus/statusLine. Read at use: the hub may be off (not configured,
    // not signed in), and then this is a no-op.
    state.presence?.agentEvent(event)
    // M376. A permission request may also go to the team (off by default).
    state.teamAsks?.agentEvent(event)
    state.window?.webContents.send(IPC_EVENTS.AGENT_EVENT, event)
    // The agent store's feed. AFTER every send above, so nothing the runtime
    // does waits on it; it never throws (bootstrap/world-feed-wiring.ts).
    state.worldFeed?.session(event)
    // M701. The opt-in local log, last for the same reason; a no-op while off.
    state.eventLog?.session(event)
  })
}

/** M316. The repository under `cwd` as the job account compares it: HEAD and a count of uncommitted paths. */
async function repoMarkOf(stores: Stores, cwd: string): Promise<RepoMark | null> {
  const dir = expandTilde(cwd)
  const head = await stores.gitRunner(['-C', dir, 'rev-parse', 'HEAD'])
  if (!head.ok) return null
  const status = await stores.gitRunner(['-C', dir, 'status', '--porcelain'])
  if (!status.ok) return null
  return { head: head.stdout.trim(), dirty: status.stdout.split('\n').filter((l) => l.trim() !== '').length }
}

/**
 * M316. The recovery doors over the journal. `state.pool` is read at the point
 * of USE (bootstrap/context.ts's rule): these are built before the agent
 * runtime starts, and a captured null would refuse every recovery for ever.
 */
export function createJobDoors(state: MainState, stores: Stores): JobHandlers {
  return createJobHandlers({
    store: stores.jobs,
    pool: () => state.pool,
    transcript: (workerId) => {
      const meta = stores.agentTranscripts.read(workerId).meta
      return meta === undefined ? null : { turns: meta.turns, ...(meta.costUsd === undefined ? {} : { costUsd: meta.costUsd }) }
    },
    repoNow: (cwd) => repoMarkOf(stores, cwd)
  })
}
