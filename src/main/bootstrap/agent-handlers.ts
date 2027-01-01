import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { statSync, readFileSync } from 'node:fs'
import { app, clipboard } from 'electron'
import { optionsWhere } from '../../shared/agent-engine'
import { expandTilde, resolveCwd } from '../pty-manager'
import { resolveSandboxCwd, disposeSandbox, realSandboxFs } from '../sandbox'
import { fsRealpath, sandboxTeammateRefusal } from '../places'
import { skillsForBrief, skillsBriefLine, repoRootForBrief } from '../skill-assign'
import { resolveAttachment, ATTACHMENT_MAX_BYTES } from '../attachments'
import { writeClipboardImage } from '../clipboard-file'
import { readClipboardPng } from '../clipboard-read'
import { importClaudeTranscript } from '../claude-transcript-import'
import { resolveTranscript } from '../transcript-reader'
import { RATE_LIMIT_NONE, windowUtilization } from '../../shared/rate-limit'
import { AUTO_CHECK_TIMEOUT_MS, autoCheckPassed, parseAutoCheck } from '../../shared/auto'
import { runAutoCheck } from '../auto-check-runner'
import { parseTonightBatch } from '../../shared/tonight'
import { parseTournament } from '../../shared/tournament'
import { createTournamentRunner, readEntrantDiff } from '../tournament-runner'
import { BACKENDS, backendOf, type AgentBackend } from '../../shared/agent-backends'
import { customAcpCommand } from '../backend-adapters'
import { roomPromptFor } from '../../shared/rooms'
import { capSentence, type AgentCreateResult, type AutoStartResult, type AgentSessionSpec, type ChatAttachment, type SendAnswer, type SendResult } from '../../shared/agent-session'
import type { AgentHandlers } from '../ipc'
import type { Places } from './places'
import type { Stores } from './stores'
import type { MainState } from './context'

/** M322. What a relaunch says about a message that was still waiting when the app closed. */
const NOT_DELIVERED_CLOSED = 'not delivered: the app closed before this message was sent'

/** The program behind each row of the registry, as the probe found it. */
export function cliPathOf(state: MainState, backend: AgentBackend): string | null {
  const paths: Record<AgentBackend, string | null> = { claude: state.claudePath, codex: state.codexPath, copilot: state.copilotPath, acp: state.copilotPath, 'codex-app': state.codexPath, gemini: state.geminiPath, opencode: state.opencodePath, 'acp-custom': customAcpCommand()?.command ?? null }
  return paths[backend]
}

/**
 * M73. The chat panel's verbs over the runtime and the transcript log.
 *
 * `create` refuses BY NAME before any process exists: a directory that is not
 * there (a file is refused too, spawn-request.ts's rule) and a CLI the probe
 * did not find — the two facts a first send would otherwise discover as an
 * `exited` session with an ENOENT in its stderr.
 *
 * Every arm reads `state.agents` at CALL time rather than closing over the
 * manager: these handlers are built before `app.whenReady()` has constructed
 * it, and "the agent runtime has not started yet" is the refusal for the
 * window in between — not a permanent state to be captured.
 */
export function createAgentHandlers(state: MainState, stores: Stores, places: Places): AgentHandlers {
  const { layoutStore, agentTranscripts, ptyManager, captureBaseline, dropBaseline } = stores

  const resolveAll = (attachments: readonly ChatAttachment[]): { list: { mediaType: string; base64: string; name: string }[] } | { refused: string } => {
    const list: { mediaType: string; base64: string; name: string }[] = []
    for (const attachment of attachments) {
      const resolved = resolveAttachment(attachment)
      if (resolved.kind === 'refused') return { refused: resolved.reason }
      list.push({ mediaType: resolved.mediaType, base64: resolved.base64, name: resolved.name })
    }
    return { list }
  }
  // M118. Every refusal in the SESSION's row's words — the first cut answered codex's for every backend.
  const answerIn = (id: string, answer: SendResult): SendAnswer => {
    const row = BACKENDS[state.agents?.get(id)?.backend ?? 'claude']
    if (answer === 'refused-backend') return { refused: row.reasons.noCli }
    if (answer === 'refused-sandbox') return { refused: row.reasons.noSandbox }
    if (answer === 'refused-images') return { refused: row.reasons.noImages }
    // M82. The ceiling refuses BY NAME with the fix, in dollars the user set.
    if (answer === 'refused-budget') {
      const windowPct = Number(layoutStore.getSetting('agents.budgetWindowPercent')) || 0
      const util = windowUtilization(state.agents?.rateLimit() ?? RATE_LIMIT_NONE)
      if (windowPct > 0 && util !== undefined && util >= windowPct / 100) {
        return { refused: `over the ${windowPct}% usage-window budget for this canvas; raise “Stop at this % of the usage window” in Settings, or wait for a window to reset` }
      }
      const limit = Number(layoutStore.getSetting('agents.budgetUsd')) || 0
      return { refused: `over the $${limit.toFixed(2)} budget for this canvas; raise “Budget for this canvas” in Settings, then send again` }
    }
    // M350. This agent's own cap, in the figures that crossed it.
    if (answer === 'refused-cap') {
      const held = state.agents?.get(id)?.meter?.held
      return held === undefined ? answer : { refused: capSentence(held) }
    }
    return answer
  }

  const handlers: AgentHandlers = {
    create: (spec: AgentSessionSpec): AgentCreateResult => {
      const manager = state.agents
      if (manager === null) return { kind: 'refused', reason: 'the agent runtime has not started yet' }
      // M99. Refused by the backend's ROW: the probe's path for that binary,
      // and the row's own `noCli` sentence. A lookup, never a switch.
      const backend = backendOf(spec)
      if (cliPathOf(state, backend) === null) return { kind: 'refused', reason: BACKENDS[backend].reasons.noCli }
      // M120. A chat with NO place: the app's own folder, made here; the Places
      // gate is bypassed BY CONSTRUCTION (the folder is the app's), and a
      // teammate beside it is refused first — a teammate has places.
      const sandboxRefusal = sandboxTeammateRefusal(spec)
      if (sandboxRefusal !== null) return { kind: 'refused', reason: sandboxRefusal }
      let cwd: string
      if (spec.sandbox === true) {
        const made = resolveSandboxCwd(app.getPath('userData'), spec.id, realSandboxFs)
        if (made.kind === 'refused') return { kind: 'refused', reason: made.reason }
        cwd = made.path
      } else {
        // M100. Places first — on the EXPANDED path, before resolveCwd's fallback
        // to home could turn a refused folder into an allowed one silently.
        const place = places.gate.check(spec.teammateId, expandTilde(spec.cwd))
        if (!place.ok) return { kind: 'refused', reason: place.reason }
        cwd = resolveCwd(spec.cwd)
      }
      // M100. The brief rides EVERY spawn from the roster main holds — the
      // renderer never carries it, and a relaunch's re-create gets it again
      // (the M81 supervisor rule, reached for an identity).
      const mate = spec.teammateId === undefined ? undefined : layoutStore.teammates().find((t) => t.id === spec.teammateId)
      // M131. THE ONE APPEND SITE (M100's rule: never a second path, never a
      // renderer-side copy). A project-scoped skill outside this teammate's
      // places is dropped here — never named to the agent — because "You
      // can use X" for a skill it cannot read would be worse than silence.
      // M131 fix round 1. A teammate chat's cwd is often a worktree LANE
      // (M113's board dispatch), never the repository — the SAME
      // translation `placesGate` already applies via `worktreeRootOf`, so a
      // project skill whose repository IS in this teammate's places is not
      // silently dropped just because the chat runs in a lane of it.
      const skillsRepoRoot = repoRootForBrief(cwd, places.laneRootOf)
      const skillsLine = mate === undefined ? '' : skillsBriefLine(skillsForBrief(mate, skillsRepoRoot, fsRealpath).named)
      const mateText = mate !== undefined && (mate.brief.trim() !== '' || skillsLine !== '')
        ? `You are ${mate.name}.${mate.brief.trim() !== '' ? ` ${mate.brief.trim()}` : ''}${skillsLine}`
        : undefined
      // M1110. An agent that works in a room, opened again after a relaunch: the window has no mark for it, the room does.
      const { teammateId } = spec
      const order = spec.appendSystemPrompt ?? (teammateId === undefined || places.laneRootOf(cwd) === undefined ? undefined : layoutStore.workspaces().map((w) => roomPromptFor(layoutStore.rooms(w.id), spec.id, teammateId)).find((x) => x !== undefined))
      const brief = mateText !== undefined || order !== undefined ? { appendSystemPrompt: [order, mateText].filter((x): x is string => x !== undefined && x !== '').join('\n\n') } : {}
      let isDir = false
      try { isDir = statSync(cwd).isDirectory() } catch { isDir = false }
      if (!isDir) return { kind: 'refused', reason: `no such directory: ${spec.cwd}` }
      const snapshot = manager.create({ ...optionsWhere(spec, spec.sandbox === true || cwd === expandTilde(spec.cwd)), cwd, ...brief })
      // M77. The SAME capture PtyManager fires, keyed by the chat's panel id,
      // so review:panel / review:baseline / review:at answer for a chat with
      // no change to the engine. The store's once-only guard makes a
      // relaunch's re-create a no-op.
      captureBaseline(spec.id, cwd)
      // M76. A reloaded renderer re-creates every chat by id; a question
      // still pending must light its attention surfaces again.
      state.approvals?.resync(spec.id)
      return { kind: 'created', snapshot }
    },
    // M75. Attachments are resolved HERE (the renderer has no fs): every one
    // must decode or the send is refused whole, naming the one that could not.
    send: (id, text, attachments) => {
      const images = resolveAll(attachments)
      if ('refused' in images) return images
      return answerIn(id, state.agents?.send(id, text, images.list) ?? 'no-session')
    },
    // M322. Stop and send: the same attachment rule and the same refusals.
    sendCorrection: (id, text, attachments) => {
      const images = resolveAll(attachments)
      if ('refused' in images) return { answer: images, interrupted: false }
      const sent = state.agents?.sendCorrection(id, text, images.list) ?? { result: 'no-session' as const, interrupted: false }
      return { answer: answerIn(id, sent.result), interrupted: sent.interrupted }
    },
    // M322. A turn only the durable log holds (yesterday's undelivered
    // message, after a relaunch) is dropped from the log here — the session
    // does not hold it, and the manager rightly answers false for it.
    queueEdit: (req) => {
      const manager = state.agents
      if (manager === null) return false
      if (req.op === 'edit') return manager.editQueued(req.id, req.turnId, req.text)
      if (req.op === 'remove') return manager.removeQueued(req.id, req.turnId)
      if (manager.discardUndelivered(req.id, req.turnId)) return true
      const logged = agentTranscripts.read(req.id).turns.find((t) => t.id === req.turnId)
      if (logged === undefined || logged.role !== 'user' || logged.delivery === undefined) return false
      if (manager.get(req.id)?.queue?.some((q) => q.turnId === req.turnId) === true) return false
      agentTranscripts.removeTurn(req.id, req.turnId)
      return true
    },
    // M802: Electron 44+ reads the clipboard asynchronously (clipboard-read.ts).
    clipboardImage: async () => {
      const png = await readClipboardPng(clipboard)
      if (png === null) return null
      // Capped BEFORE it crosses the bridge, with the cap the send would apply.
      if (png.length > ATTACHMENT_MAX_BYTES) return { refused: `the clipboard image is larger than the ${Math.round(ATTACHMENT_MAX_BYTES / (1024 * 1024))} MB attachment cap` }
      return { mediaType: 'image/png', base64: png.toString('base64'), size: png.length }
    },
    // M145. The clipboard image as a FILE, for a terminal: the read is here
    // (Electron's clipboard), the write and the cap are the module's.
    clipboardFile: async () => {
      const png = await readClipboardPng(clipboard)
      return writeClipboardImage({ dir: join(app.getPath('userData'), 'attachments'), now: () => Date.now(), image: () => png })
    },
    interrupt: (id) => state.agents?.interrupt(id) ?? false,
    cancelQueued: (id) => state.agents?.cancelQueued(id) ?? 0,
    terminate: (id) => state.agents?.terminate(id) ?? false,
    takeOver: (id, now) => state.agents?.takeOver(id, now) ?? null,
    handBack: (id) => state.agents?.handBack(id) ?? Promise.resolve(null),
    capsChanged: () => { state.agents?.capsChanged() },
    dispose: ({ id, drop }) => {
      // M560 (lane K). A closed chat's turn snapshots go with it; the cwd is
      // read BEFORE the dispose, which forgets it.
      const cwd = state.agents?.get(id)?.cwd
      if (drop && cwd !== undefined) void stores.turnForks.drop(id, expandTilde(cwd))
      state.agents?.dispose(id)
      // M120. The sandbox folder goes with the chat — on dispose, never on exit.
      if (drop) { agentTranscripts.drop(id); dropBaseline(id); disposeSandbox(app.getPath('userData'), id, realSandboxFs) }
    },
    // M98. `scope: 'session'` GRANTS the pending request's tool first, then
    // answers through the one `answerPermission` — the grant is keyed by the
    // tool name main holds in its own pending record, never by a name the
    // renderer sent. A deny never grants, whatever the scope says.
    answer: ({ id, requestId, answer, scope }) => {
      const asked = scope === 'session' && answer.allow ? state.agents?.get(id)?.pending.find((p) => p.requestId === requestId) : undefined
      const toolName = asked?.toolName
      // M119. The grant goes FIRST so the answer itself can carry the vendor's
      // word for it (ACP's allow_always — the manager reads preAnswer when it
      // writes). `toolName` is defined only when the request is really PENDING
      // in main's own record, so a grant for a question the process never heard
      // cannot be minted here (the pending lookup above is the guard).
      // M376. A request routed to the team: this answer is ONE person's.
      // Past the spend line it may leave the request pending ('waiting' —
      // accepted, and no grant yet); when it decides, the router has already
      // answered the process, and a session grant is kept for next time.
      const routed = state.teamAsks?.localAnswer(id, requestId, answer) ?? 'not-routed'
      if (routed === 'waiting') return true
      // M670. The request's own input goes with it: a high-risk one is answered once and grants nothing.
      if (toolName !== undefined) state.approvals?.grant(id, toolName, asked?.input)
      if (routed === 'decided') return true
      return state.agents?.answerPermission(id, requestId, answer) ?? false
    },
    grants: (id) => state.approvals?.grantsOf(id) ?? [],
    revokeGrants: (id) => { state.approvals?.revoke(id) },
    // M138. The pool: refused by the runtime's own sentence before it exists.
    poolStart: (req) => state.pool?.start(req) ?? { kind: 'refused', reason: 'the agent runtime has not started yet' },
    poolStop: (req) => state.pool?.stop(req.templateId, req.key) ?? false,
    list: () => state.agents?.list() ?? [],
    transcript: (id) => {
      const read = agentTranscripts.read(id)
      const snapshot = state.agents?.get(id) ?? null
      // M322. A turn the log still calls `queued` that no live queue holds was
      // waiting when the app closed: the agent never received it, and the
      // panel must say so rather than show it as sent or as still waiting.
      const waiting = new Set((snapshot?.queue ?? []).map((q) => q.turnId))
      const turns = read.turns.map((t) => (t.delivery === 'queued' && !waiting.has(t.id) ? { ...t, delivery: 'not-delivered' as const, deliveryNote: NOT_DELIVERED_CLOSED } : t))
      return { turns, snapshot, ...(read.meta === undefined ? {} : { meta: read.meta }) }
    },
    // M74. Open a terminal's session as a chat. Three refusals, each named
    // for its fix; the live check is the one-front-end-at-a-time rule.
    // M97. Main counts, main stops: the request carries a mode and an optional
    // task; the limit is the mode's unless the caller lowers it.
    // M475. A check is parsed by name: a malformed one is refused, never read as "no check".
    autoStart: (req) => {
      const check = parseAutoCheck(req.check)
      if (check.kind === 'refused') return check
      const start = (): AutoStartResult => state.agents?.startAuto(req.id, { mode: req.mode, task: req.task, limit: req.limit, ...(check.check === undefined ? {} : { check: check.check }), ...(req.sandboxed === true ? { sandboxed: true as const } : {}) }) ?? { kind: 'refused', reason: 'the agent runtime is not available' }
      if (req.sandboxed !== true) return start()
      // M553. Sandboxed: into its VM first (the Mac process stopped, the lane
      // entered), then the ordinary start. A refusal names why; the run never
      // falls back to the Mac with prompts on.
      const doors = state.vmDoors
      if (doors === null) return { kind: 'refused', reason: 'sandboxed lanes are not available in this process' }
      return doors.enterForAuto(req.id).then((r) => r.kind === 'refused' ? r : start())
    },
    autoStop: (id) => state.agents?.stopAuto(id) ?? false,
    // M480. Parsed by name here, like autoStart's check; the runner refuses a
    // second batch while one is live and a task whose chat has no session.
    tonightStart: async (raw) => {
      if (state.tonight === null) return { kind: 'refused', reason: 'the agent runtime is not available' }
      const parsed = parseTonightBatch(raw)
      if (parsed.kind === 'refused') return parsed
      // M553. Every sandboxed task's chat goes into its VM before the batch
      // starts, all or none, and stays there until the batch ends.
      const boxed = parsed.batch.tasks.filter((t) => t.sandboxed === true).map((t) => t.panelId)
      if (boxed.length > 0) {
        if (state.vmDoors === null) return { kind: 'refused', reason: 'sandboxed lanes are not available in this process' }
        const entered = await state.vmDoors.enterForTonight([...new Set(boxed)])
        if (entered.kind === 'refused') return entered
      }
      const r = state.tonight.start(parsed.batch)
      const status = state.tonight.status()
      if (r.kind === 'refused' && boxed.length > 0) state.vmDoors?.releaseTonight()
      return r.kind === 'refused' ? r : status === null ? { kind: 'refused', reason: 'the batch ended before it began' } : { kind: 'started', status }
    },
    vmLanes: () => ({ lanes: state.vmLanes?.list() ?? [], egress: state.vmEgress?.list() ?? [] }),
    tonightStop: () => state.tonight?.stop() ?? false,
    tonightStatus: () => state.tonight?.status() ?? null,
    // M556–M558 (lane K). The panel's cwd is main's own record of it, never
    // one the renderer sends: a fork is built in the repository the agent ran in.
    forkTurns: async (panelId) => {
      const cwd = state.agents?.get(panelId)?.cwd
      return cwd === undefined ? [] : stores.turnForks.list(panelId, expandTilde(cwd))
    },
    forkBranch: (req) => stores.turnForks.fork(req),
    importSession: ({ fromPanelId, toPanelId }) => {
      const sessionId = layoutStore.session(fromPanelId)
      if (sessionId === undefined) return { kind: 'refused', reason: 'that terminal was not started as a claude session; start one from the Claude preset' }
      if (ptyManager.list().some((s) => s.panelId === fromPanelId)) return { kind: 'refused', reason: 'stop the terminal first; one front-end at a time' }
      const path = resolveTranscript(sessionId)
      if (path === undefined) return { kind: 'refused', reason: 'claude has not written a transcript for that session yet' }
      let text: string
      try { text = readFileSync(path, 'utf8') } catch { return { kind: 'refused', reason: 'that session\'s transcript could not be read' } }
      const imported = importClaudeTranscript(text)
      agentTranscripts.drop(toPanelId)
      for (const turn of imported.turns) agentTranscripts.appendTurn(toPanelId, turn)
      agentTranscripts.appendMeta(toPanelId, imported.meta)
      return { kind: 'imported', sessionId, turns: imported.meta.turns }
    }
  }

  // M547. The tournament runner, built HERE because its entrants are created
  // through the `create` arm above — the same door the renderer's
  // `agent:create` takes, so the Places gate, the CLI probe, the brief and the
  // baseline capture hold for an entrant exactly as for a chat a person made.
  // Every manager call reads `state.agents` at use (this file's rule).
  const { worktreeManager, gitRunner } = stores
  state.tournament = createTournamentRunner({
    lane: async (panelId, root) => {
      // A fresh lane or none: ensureForPanel hands a known panel id its OLD
      // worktree back, and an entrant must not start on earlier work.
      if (layoutStore.worktreeForPanel(panelId, root) !== undefined) return { kind: 'refused', reason: `${panelId} already has a lane from earlier work` }
      const outcome = await worktreeManager.ensureForPanel(panelId, root)
      if (outcome.kind !== 'active') return { kind: 'refused', reason: outcome.reason }
      const record = layoutStore.worktreeForPanel(panelId, outcome.root)
      // The fork point, so the diff is measured from where this lane began.
      const head = await gitRunner(['-C', outcome.path, 'rev-parse', 'HEAD'])
      return { kind: 'lane', path: outcome.path, branch: outcome.branch, ...(record === undefined ? {} : { worktreeId: record.id }), ...(head.ok ? { head: head.stdout.trim() } : {}) }
    },
    create: (spec) => handlers.create(spec),
    startAuto: (id, opts) => state.agents?.startAuto(id, opts) ?? { kind: 'refused', reason: 'the agent runtime is not available' },
    stopAuto: (id) => state.agents?.stopAuto(id) ?? false,
    subscribe: (cb) => state.agents?.subscribe(cb) ?? (() => {}),
    spentOf: (id) => { const snap = state.agents?.get(id); return snap?.meter?.spentUsd ?? snap?.costUsd ?? 0 },
    diffOf: (path, base) => readEntrantDiff(gitRunner, path, readTextOrNull, base),
    // The same runner a gated auto run uses (M475), in the lane, with the app's environment.
    recheck: async (path, check) => autoCheckPassed(await runAutoCheck({
      command: check.command, cwd: path, env: state.loginEnv, timeoutMs: check.timeoutMs ?? AUTO_CHECK_TIMEOUT_MS, signal: new AbortController().signal
    })),
    // Every recorded lane of the same repository that is not an entrant: the
    // collision radar's population, read the same read-only way.
    otherLaneFiles: async (root, exclude, homeLane) => {
      // The task's own lane is excluded too: an entrant touching the files
      // the task's earlier attempt touched is doing the task, not colliding.
      const lanes = layoutStore.worktrees().filter((w) => w.root === root && !exclude.includes(w.path) && w.id !== homeLane)
      const reads = await Promise.all(lanes.map((w) => readEntrantDiff(gitRunner, w.path, () => null).catch(() => null)))
      return [...new Set(reads.flatMap((r) => r?.files ?? []))]
    },
    mintSessionId: () => randomUUID(),
    mintId: () => `tn-${randomUUID().slice(0, 8)}`,
    now: Date.now,
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>)
  })
  // M547. Parsed by name here, like Tonight's batch; the runner refuses a second tournament while one is live.
  handlers.tournamentStart = async (raw) => {
    const runner = state.tournament
    if (runner === null) return { kind: 'refused', reason: 'tournaments are not available in this process' }
    const parsed = parseTournament(raw)
    if (parsed.kind === 'refused') return parsed
    // The MAIN tree, whatever folder inside the repository was named: a
    // lane's folder would fork every entrant from that lane's branch, and its
    // diff would then count the lane's own commits as the entrant's.
    const root = await stores.reviewEngine.commonRootOf(parsed.spec.root)
    return runner.start({ ...parsed.spec, root })
  }
  handlers.tournamentStop = () => state.tournament?.stop() ?? false
  handlers.tournamentStatus = () => state.tournament?.status() ?? null
  return handlers
}

/** An untracked file's text for a line count; a file too big or unreadable counts no lines. */
function readTextOrNull(path: string): string | null {
  try {
    return statSync(path).size > 2 * 1024 * 1024 ? null : readFileSync(path, 'utf8')
  } catch {
    return null
  }
}
