/**
 * M54 — ONE handler behind both doors.
 *
 * Every verb is injected as a function, so the same handler runs in
 * index.ts (over the real store, `templateOf` + a PRESET_SPAWN send, the
 * manager's list, an ATTENTION_JUMP send) and in the verify harnesses (over
 * fakes), and the two never diverge on what `open` means. Main does not
 * mint a panel id — `open` answers "reached the canvas", never an id —
 * because the renderer alone mints ids (the duplicate-id defect, whose
 * symptom is two panels rendering as one).
 */
import { existsSync } from 'node:fs'
import type { DecisionRow } from '../shared/decision-audit'
import type { ToolInventoryResult } from '../shared/toolbox'
import { CAPABILITY_ORDER, capabilityAcross, capabilityWords, normalizeCapability } from '../shared/toolbox-query'
import type { Preset } from '../shared/layout-schema'
import type { BoardControlRequest, ControlCanvasModel } from '../shared/ipc-contract'
import type { KitAddReply, KitRow, KitVerbReply, KitVerbRequest } from '../shared/panel-kits'
import type { WireAnswer, WireAsk } from '../shared/wire-ask'
import { resolveOpen, type ControlRequest } from './control-protocol'
import { unreviewedPresetReason } from './presets'
import type { ControlReply } from './control-server'
import type { AgentPlanCaller, AgentPlanReply } from '../shared/plan'
import type { AccountService } from './account-session'
import type { ShareControl } from './share-control'
import type { LaneMergeRequest, LaneMergeResult } from '../shared/lane-merge'
import type { EventRow } from '../shared/run-ledger'
import type { BrowserAnswer, BrowserCommand } from '../shared/browser-agent'

/** M488. Said by every refused MCP write, so the fix is in the refusal. */
export const REMOTE_WRITES_OFF = 'MCP writes are off; a person turns on "Let MCP clients answer approvals and accept work" in Settings ▸ Privacy & export first'

export interface ControlSessionRow {
  panelId: string
  pid: number
  cwd: string
  command: string
}

/** M81. The canvas as `tc status` reports it — declared in the contract, beside every other shape both sides read. */
export type { ControlCanvasModel } from '../shared/ipc-contract'

export interface ControlHandlerDeps {
  /** M180. The renderer's plan executor; the caller is the panel main resolved from the token, and its teammate. */
  plan?: (line: string, caller?: AgentPlanCaller) => Promise<AgentPlanReply | null>
  presets: () => readonly Preset[]
  defaultId: () => string | null
  /** Injected for the plain-node tier; index.ts passes existsSync. */
  exists?: (path: string) => boolean
  spawn: (preset: Preset, cwd: string | undefined) => void
  list: () => ControlSessionRow[]
  /** True when the id named a panel the renderer can fly to. */
  focus: (panelId: string) => boolean
  /**
   * M81. The canvas model, asked of the RENDERER (it is the only side that
   * knows a panel's word, its edges and its runs). `null` is "it did not
   * answer in time" — a third state, never an empty model with no note.
   */
  canvas?: () => Promise<ControlCanvasModel | null>
  /** M369. The decision audit, newest first. Absent: this window keeps none. */
  audit?: (limit: number) => { rows: DecisionRow[]; skipped: number }
  /** M366. Main's one toolbox read (`toolbox-door.ts`). Absent: this window cannot read toolboxes. */
  toolbox?: (req: { panelId: string; cwd: string }) => Promise<ToolInventoryResult>
  /** M102. The teammate a panel speaks as, from main's own records — never the CLI's claim. */
  teammateOf?: (panelId: string) => string | undefined
  /** M102. The panel a session token was minted for; undefined for a token this window never minted. */
  panelOfToken?: (token: string) => string | undefined
  /** M87. The broker: the one verb that can spend a credential. Absent means refused by name. */
  broker?: { call(req: { service: string; method: string; path: string; body?: string; panelId?: string }): Promise<{ ok: true; status: number; body: string; truncated: boolean } | { ok: false; reason: string }> }
  /**
   * M113. The board, asked of the RENDERER (it owns the workspace it renders;
   * a main-side write would be overwritten by its next coalesced save).
   * `null` is "no window answered" — a named refusal, never a silent ok.
   */
  board?: (req: BoardControlRequest) => Promise<{ kind: 'ok'; id: string } | { kind: 'refused'; reason: string } | null>
  /**
   * The Terminal Canvas account. Absent means every account verb is refused by
   * name. `login`/`join` are called with `askFirst`, so a person confirms.
   */
  account?: Pick<AccountService, 'login' | 'logout' | 'invite' | 'join'>
  /** M336–M337. The account picker and sharing verbs (share-control.ts). Absent means refused by name. */
  sharing?: ShareControl
  /**
   * M488. The writes an MCP client may make — answer a chat's permission
   * request, accept a lane — and the setting that allows them. Absent means
   * every one is refused by name. `record` puts each on the decision audit.
   */
  remote?: {
    writesAllowed(): boolean
    /** Waiting requests, minus the broker's credential asks (a credential write is its owner's, never a remote client's). */
    approvals(): Array<{ panelId: string; requestId: string; toolName: string; description?: string }>
    /** Through the person's own path: the team router first (it may say `waiting`), then the process. */
    answer(panelId: string, requestId: string, allow: boolean, toolName: string): 'answered' | 'waiting' | 'gone'
    /** Only a lane this canvas made: never an arbitrary worktree on the machine. */
    knownLane(lane: string): boolean
    laneMerge(req: LaneMergeRequest): Promise<LaneMergeResult>
    /** False when the row did not reach the record (recordDecision's answer). */
    record(row: EventRow): Promise<boolean>
  }
  /** M489. The phone's test push. Absent: refused by name. */
  phoneTest?: () => Promise<{ ok: true } | { ok: false; reason: string }>
  /** M857 (WF7). The webhook's test alert. Absent: refused by name. */
  webhookTest?: () => Promise<{ ok: true } | { ok: false; reason: string }>
  /** M534 (G4). A claude panel's hook; false when the panel or its secret does not match. */
  hook?: (panel: string, secret: string, state: 'waiting' | 'done' | 'busy') => boolean
  /**
   * M702. Kit panels. `list` reads main's own rows; `add` and `verb` ask the
   * renderer (null: no canvas answered). There is NO switch here: `review`
   * only opens a kit's review sheet in the app, where the person decides.
   */
  kits?: {
    list(): KitRow[]
    add(name: string): Promise<KitAddReply | null>
    verb(req: KitVerbRequest): Promise<KitVerbReply | null>
    review(name: string): boolean
  }
  /**
   * M703. Wires, asked of the RENDERER, which owns the panels a wire lives
   * on (board's reason). null: no canvas answered.
   */
  wires?: { ask(req: WireAsk): Promise<WireAnswer | null> }
  /** M1201. The browser of the agent in this panel. Absent: refused by name. */
  browser?: (panelId: string, ask: BrowserCommand) => Promise<BrowserAnswer>
  /** M83. The project memory store: the only thing a control verb may write. */
  memory?: {
    list(root: string, limit: number): Promise<{ root: string; entries: unknown[]; skipped: number }>
    add(req: { root: string; kind: string; text: string; panelId?: string }): Promise<{ ok: true; entry: unknown } | { ok: false; reason: string }>
  }
}

export function createControlHandler(deps: ControlHandlerDeps): (req: ControlRequest) => Promise<ControlReply> {
  const exists = deps.exists ?? existsSync
  return async (req: ControlRequest): Promise<ControlReply> => {
    switch (req.verb) {
      case 'plan': {
        if (deps.plan === undefined) return { ok: false, error: 'the plan bridge is not available here' }
        // M180. A token names the panel that REALLY asked (the `api` arm's
        // rule): one this window never minted is refused, never trusted, and
        // the panel's teammate rides to the renderer so a bounded chat stays bounded.
        let caller: AgentPlanCaller | undefined
        if (req.token !== undefined) {
          const owner = deps.panelOfToken?.(req.token)
          if (owner === undefined) return { ok: false, error: 'the panel token is not one this window minted; run tc from inside a panel this app opened' }
          const teammateId = deps.teammateOf?.(owner)
          caller = { panelId: owner, ...(teammateId === undefined ? {} : { teammateId }) }
        }
        const reply = await deps.plan(req.line, caller).catch(() => null)
        if (reply === null) return { ok: false, error: 'no canvas answered the plan; open the app first' }
        return reply.kind === 'ran' ? { ok: true, summary: reply.summary } : { ok: false, error: reply.reason }
      }
      case 'ping':
        return { ok: true }
      case 'open': {
        const resolved = resolveOpen({ req, presets: deps.presets(), defaultId: deps.defaultId(), exists })
        if (resolved.kind === 'refused') return { ok: false, error: resolved.error }
        // M253. `tc spawn` is a door too; an unread pack preset is refused here as at the palette.
        const unread = unreviewedPresetReason(resolved.preset)
        if (unread !== null) return { ok: false, error: unread }
        deps.spawn(resolved.preset, resolved.cwd)
        return { ok: true, preset: resolved.preset.id }
      }
      case 'list':
        return {
          ok: true,
          sessions: deps.list(),
          note: 'running sessions only; a dormant card has no session and is not listed'
        }
      case 'focus':
        return deps.focus(req.id) ? { ok: true } : { ok: false, error: `no panel ${req.id}` }
      case 'memory': {
        if (deps.memory === undefined) return { ok: false, error: 'this window has no memory store' }
        if (req.op === 'list') {
          const root = req.root ?? ''
          if (root === '') return { ok: false, error: 'memory list needs a root; the repository whose memory to read' }
          // A non-positive or absurd limit is refused BY NAME rather than
          // clamped quietly: `--limit 0` answers an empty list that reads
          // exactly like a repository nobody has written about, which is the
          // one wrong answer this store must never give (M83's verifier).
          const limit = req.limit ?? 50
          if (!Number.isInteger(limit) || limit < 1) return { ok: false, error: `${JSON.stringify(req.limit)} is not a usable limit; ask for at least one memory` }
          return { ok: true, memory: await deps.memory.list(root, limit) }
        }
        const written = await deps.memory.add({ root: req.root, kind: req.kind, text: req.text, ...(req.panelId === undefined ? {} : { panelId: req.panelId }) })
        return written.ok ? { ok: true, entry: written.entry } : { ok: false, error: written.reason }
      }
      case 'api': {
        if (deps.broker === undefined) return { ok: false, error: 'this window has no broker' }
        // M102. A token names the panel that REALLY asked — main minted it into
        // that session's environment — and overrides any claimed panelId; a
        // token this window never minted is refused, never trusted.
        let panelId = req.panelId
        if (req.token !== undefined) {
          const owner = deps.panelOfToken?.(req.token)
          if (owner === undefined) return { ok: false, error: 'the panel token is not one this window minted; run tc from inside a panel this app opened' }
          panelId = owner
        }
        const teammateId = panelId === undefined ? undefined : deps.teammateOf?.(panelId)
        const answer = await deps.broker.call({ service: req.service, method: req.method, path: req.path, ...(req.body === undefined ? {} : { body: req.body }), ...(panelId === undefined ? {} : { panelId }), ...(teammateId === undefined ? {} : { teammateId }), ...(req.cost === undefined ? {} : { cost: req.cost }) })
        return answer.ok ? { ok: true, status: answer.status, body: answer.body, truncated: answer.truncated } : { ok: false, error: answer.reason }
      }
      case 'task': {
        // M313. A PROPOSAL: the renderer opens Start work filled in and says
        // so; a person presses Start. The cwd is checked here so a typo'd
        // directory is refused at the door instead of pre-filling a sheet
        // that then fails to find its repository.
        if (deps.board === undefined) return { ok: false, error: 'the board is not available here' }
        if (req.cwd !== undefined && !exists(req.cwd)) return { ok: false, error: `cwd ${req.cwd} does not exist` }
        const { verb: _verb, ...fields } = req
        const answer = await deps.board({ op: 'propose', ...fields }).catch(() => null)
        if (answer === null) return { ok: false, error: 'no canvas is open to bring the task into; open the app first' }
        return answer.kind === 'ok' ? { ok: true, id: answer.id } : { ok: false, error: answer.reason }
      }
      case 'board': {
        // Writes NOTHING here: the renderer upserts through its ordinary
        // path and answers with the surviving id. No spawn, focus or kill.
        if (deps.board === undefined) return { ok: false, error: 'the board is not available here' }
        const answer = await deps.board(req.op === 'add' ? { op: 'add', title: req.title } : { op: 'done', id: req.id }).catch(() => null)
        if (answer === null) return { ok: false, error: 'no canvas is open to add to; open the app first' }
        return answer.kind === 'ok' ? { ok: true, id: answer.id } : { ok: false, error: answer.reason }
      }
      case 'browser': {
        const owner = deps.panelOfToken?.(req.token)
        if (owner === undefined) return { ok: false, error: 'the panel token is not one this window minted; run tc from inside a panel this app opened' }
        if (deps.browser === undefined) return { ok: false, error: 'there is no browser for agents in this window' }
        const answer = await deps.browser(owner, req.ask)
        return answer.ok ? { ...answer } : { ok: false, error: answer.why, ...(answer.waiting === undefined ? {} : { waiting: true }) }
      }
      case 'wire': {
        if (deps.wires === undefined) return { ok: false, error: 'wires are not available here' }
        // The plan arm's rule: a token names the panel that REALLY asked, and
        // one this window never minted is refused, never trusted. No token:
        // no panel asked, and the wire reads "A script wired …".
        let caller: string | undefined
        if (req.op !== 'list' && req.token !== undefined) {
          caller = deps.panelOfToken?.(req.token)
          if (caller === undefined) return { ok: false, error: 'the panel token is not one this window minted; run tc from inside a panel this app opened' }
        }
        const ask: WireAsk = req.op === 'list'
          ? { op: 'list', ...(req.panel === undefined ? {} : { panel: req.panel }) }
          : req.op === 'add'
            ? { op: 'add', from: req.from, to: req.to, ...(req.replace === true ? { replace: true } : {}), ...(caller === undefined ? {} : { caller }) }
            : { op: 'rm', id: req.id, ...(caller === undefined ? {} : { caller }) }
        const answer = await deps.wires.ask(ask).catch(() => null)
        if (answer === null) return { ok: false, error: 'no canvas answered; open the app first' }
        if (answer.kind === 'refused') return { ok: false, error: answer.reason }
        return { ok: true, ...(answer.id === undefined ? {} : { id: answer.id }), ...(answer.wires === undefined ? {} : { wires: answer.wires }), ...(answer.said === undefined ? {} : { said: answer.said }) }
      }
      case 'kit': {
        if (deps.kits === undefined) return { ok: false, error: 'kits are not available here' }
        const kits = deps.kits
        const k = req
        if (k.op === 'list') {
          return {
            ok: true,
            kits: kits.list().map((r) => ({
              name: r.name, title: r.kit?.title ?? r.name, on: r.on,
              ...(r.errors.length > 0 ? { problems: r.errors } : {}),
              verbs: (r.kit?.verbs ?? []).map((v) => `tc ${v.replace('.', ' ')}`)
            }))
          }
        }
        // A kit switch is the person's yes, pressed in its review sheet.
        // `on` opens that sheet so the next step is one press away.
        if (k.op === 'on' || k.op === 'off') {
          const row = kits.list().find((r) => r.name === k.name)
          if (row === undefined) return { ok: false, error: `no kit named ${k.name}` }
          const opened = k.op === 'on' && kits.review(k.name)
          return {
            ok: false,
            error: k.op === 'on'
              ? `turning a kit on is yours to press: ${opened ? 'its review is open in the app' : 'open Kits in the app (⌘K, Kits)'}; press Turn on there`
              : 'turning a kit off is yours to press: open Kits in the app (⌘K, Kits) and press Keep off'
          }
        }
        if (k.op === 'add') {
          const row = kits.list().find((r) => r.name === k.name)
          if (row === undefined) return { ok: false, error: `no kit named ${k.name}` }
          if (!row.on) return { ok: false, error: `${k.name} is off; turning it on is yours: tc kit on ${k.name} opens its review` }
          const answer = await kits.add(k.name).catch(() => null)
          if (answer === null) return { ok: false, error: 'no canvas is open to add to; open the app first' }
          return answer.kind === 'ok' ? { ok: true, id: answer.id } : { ok: false, error: answer.reason }
        }
        // A command's space is the part before the dot in the kit's own
        // `verbs` (crash-test declares crash.throw), not always its name.
        const full = `${k.space}.${k.name}`
        const rows = kits.list()
        const row = rows.find((r) => (r.kit?.verbs ?? []).includes(full))
        if (row === undefined) {
          const inSpace = rows.find((r) => (r.kit?.verbs ?? []).some((v) => v.startsWith(`${k.space}.`)))
          return inSpace === undefined ? { ok: false, error: `no kit space ${k.space}` }
            : { ok: false, error: `${k.space} has no command ${k.name}; it has ${(inSpace.kit?.verbs ?? []).filter((v) => v.startsWith(`${k.space}.`)).map((v) => v.slice(k.space.length + 1)).join(', ')}` }
        }
        if (!row.on) return { ok: false, error: `${row.name} is off; turning it on is yours: tc kit on ${row.name} opens its review` }
        const answer = await kits.verb({ kit: row.name, space: k.space, verb: k.name, args: k.args, ...(k.panel === undefined ? {} : { panel: k.panel }) }).catch(() => null)
        if (answer === null) return { ok: false, error: 'no canvas answered; open the app first' }
        return answer.kind === 'ok' ? { ok: true, panel: answer.panel, reply: answer.reply } : { ok: false, error: answer.reason }
      }
      case 'login':
      case 'logout':
      case 'invite':
      case 'join': {
        if (deps.account === undefined) return { ok: false, error: 'accounts are not available here' }
        // Each arm's result is metadata by construction (shared/account.ts):
        // an invite's code is the one plaintext, and it is the person's to share.
        const r = req.verb === 'login' ? await deps.account.login({ askFirst: true })
          : req.verb === 'logout' ? await deps.account.logout(req.githubId)
          : req.verb === 'invite' ? await deps.account.invite({ role: req.role, ...(req.orgId === undefined ? {} : { orgId: req.orgId }) })
          : await deps.account.join({ code: req.code, askFirst: true })
        if ('reason' in r) return { ok: false, error: r.reason, kind: r.kind }
        return { ok: true, ...r }
      }
      case 'accounts':
      case 'use':
      case 'shares':
      case 'share':
      case 'open-share':
      case 'share-role': {
        if (deps.sharing === undefined) return { ok: false, error: 'accounts are not available here' }
        const sh = deps.sharing
        return req.verb === 'accounts' ? sh.accounts()
          : req.verb === 'use' ? sh.use(req.who)
          : req.verb === 'shares' ? sh.shares()
          : req.verb === 'share' ? sh.share(req.orgId)
          : req.verb === 'open-share' ? sh.openShare(req.shareId)
          : sh.shareRole({ shareId: req.shareId, who: req.who, role: req.role })
      }
      case 'hook': {
        // One answer for every refusal: a wrong secret and an unknown panel
        // look the same, so the verb cannot be used to probe panel ids.
        if (deps.hook === undefined || !deps.hook(req.panel, req.secret, req.state)) return { ok: false, error: 'no such panel hook' }
        return { ok: true }
      }
      case 'phone-test': {
        if (deps.phoneTest === undefined) return { ok: false, error: 'phone alerts are not available here' }
        const r = await deps.phoneTest()
        return r.ok ? { ok: true, sent: 'a test push; your phone should show it within a few seconds' } : { ok: false, error: r.reason }
      }
      case 'webhook-test': {
        if (deps.webhookTest === undefined) return { ok: false, error: 'webhook alerts are not available here' }
        const r = await deps.webhookTest()
        return r.ok ? { ok: true, sent: 'a test alert; it should show where your webhook posts within a few seconds' } : { ok: false, error: r.reason }
      }
      case 'approvals': {
        // READ-ONLY: what each chat is waiting on, in the request's own words
        // (the MCP door scrubs them on the way out, like every answer it gives).
        if (deps.remote === undefined) return { ok: false, error: 'approvals are not available here' }
        return { ok: true, approvals: deps.remote.approvals() }
      }
      case 'answer': {
        const remote = deps.remote
        if (remote === undefined) return { ok: false, error: 'approvals are not available here' }
        // An agent in a panel never answers a permission request, its own or
        // another's, whatever the setting says: the setting lets a person's
        // OTHER tools answer for them, not the agents those requests are about.
        // A guard against ACCIDENT, not a boundary: any process this user runs
        // can reach the socket without a token. The setting's description says so.
        if (req.token !== undefined) return { ok: false, error: 'an agent inside a panel cannot answer a permission request' }
        if (!remote.writesAllowed()) return { ok: false, error: REMOTE_WRITES_OFF }
        const pending = remote.approvals().find((a) => a.panelId === req.panelId && a.requestId === req.requestId)
        if (pending === undefined) return { ok: false, error: `no permission request ${req.requestId} is waiting on ${req.panelId} that an MCP client may answer; approvals lists them` }
        const outcome = remote.answer(req.panelId, req.requestId, req.allow, pending.toolName)
        if (outcome === 'gone') return { ok: false, error: `${req.requestId} was answered before this reached it` }
        // Past the team's spend line one answer is one vote: nothing is
        // decided, so nothing is recorded as decided either.
        if (outcome === 'waiting') return { ok: true, answered: 'counted', note: 'this request needs a second person on the team; it is still waiting' }
        const recorded = await remote.record({
          kind: 'event', runId: `mcp-${req.requestId}`, at: Date.now(), event: 'permission', source: 'person', panelId: req.panelId,
          title: `${req.allow ? 'Allowed' : 'Denied'} ${pending.toolName}, through an MCP client`,
          detail: `request ${req.requestId} · Settings allowed MCP writes`
        })
        return { ok: true, answered: req.allow ? 'allowed' : 'denied', tool: pending.toolName, ...(recorded ? {} : { note: 'answered, but the decision record could not be written' }) }
      }
      case 'accept': {
        const remote = deps.remote
        if (remote === undefined) return { ok: false, error: 'accepting is not available here' }
        if (!remote.knownLane(req.lane)) return { ok: false, error: `${req.lane} is not a lane this canvas made; accept works on a task's own worktree` }
        const title = req.title ?? 'accepted through an MCP client'
        // No expected head: the dry run, which only reads — what WOULD merge,
        // and the head a real accept must name, so nothing unread is merged.
        if (req.expectHead === undefined) {
          const plan = await remote.laneMerge({ lane: req.lane, title, dryRun: true })
          return plan.kind === 'ready' ? { ok: true, plan } : { ok: false, error: plan.kind === 'refused' ? plan.reason : plan.kind === 'failed' ? plan.detail : plan.kind }
        }
        if (req.token !== undefined) return { ok: false, error: 'an agent inside a panel cannot accept work' }
        if (!remote.writesAllowed()) return { ok: false, error: REMOTE_WRITES_OFF }
        const done = await remote.laneMerge({ lane: req.lane, title, expectHead: req.expectHead })
        if (done.kind !== 'merged') {
          return { ok: false, error: done.kind === 'refused' ? done.reason : done.kind === 'failed' ? done.detail : done.kind === 'moved' ? 'the lane moved since the dry run; run it again and read what changed' : done.kind === 'conflict' ? `the merge stopped on conflicts in ${done.files.length} file(s) and was aborted; ${done.into} is as it was` : done.kind }
        }
        const recorded = await remote.record({
          kind: 'event', runId: `mcp-accept-${done.sha || req.expectHead}`, at: Date.now(), event: 'check', source: 'person',
          title: `Accepted ${done.branch} into ${done.into}, through an MCP client`,
          detail: `${done.commits} commit${done.commits === 1 ? '' : 's'} · ${done.sha} · Settings allowed MCP writes`,
          paths: [req.lane]
        })
        return { ok: true, merged: done, ...(recorded ? {} : { note: 'merged, but the decision record could not be written' }) }
      }
      case 'audit': {
        // READ-ONLY by construction, like `status`: one read of main's own file.
        if (deps.audit === undefined) return { ok: false, error: 'this window keeps no decision audit' }
        return { ok: true, audit: deps.audit(req.limit ?? 50) }
      }
      case 'toolbox': {
        // M366. READ-ONLY, like `status`: the renderer names each panel's
        // tools directory (the inspector's rule, `toolsCwd`), and main reads
        // each distinct one through the same door `toolbox:read` uses. The
        // answer is names, scopes and states — never an entry's contents.
        if (deps.toolbox === undefined) return { ok: false, error: 'this window cannot read toolboxes' }
        const model = deps.canvas === undefined ? null : await deps.canvas().catch(() => null)
        if (model === null) return { ok: false, error: 'the canvas did not answer; no toolboxes were read' }
        const asked = model.panels.flatMap((p) => p.toolsCwd === undefined ? [] : [{ panelId: p.id, label: p.title ?? p.id, cwd: p.toolsCwd }])
        const read = deps.toolbox
        const rows = await capabilityAcross(req.name, asked, (panelId, cwd) => read({ panelId, cwd }))
        rows.sort((a, b) => CAPABILITY_ORDER[a.answer.kind] - CAPABILITY_ORDER[b.answer.kind])
        return {
          ok: true,
          name: normalizeCapability(req.name),
          panels: rows.map((r) => ({ id: r.panelId, label: r.label, answer: r.answer.kind, words: capabilityWords(req.name, r.answer) })),
          ...(rows.length === 0 ? { note: 'no panel on the canvas has a toolbox directory' } : {})
        }
      }
      case 'status': {
        // READ-ONLY by construction: this arm has no spawn, focus, write or
        // kill in it, and the whole verb is one call into a renderer that
        // only reports. A canvas nobody answered for is EMPTY WITH A NOTE.
        // A rejection is the same third state as a timeout: the canvas did
        // not answer. It must not escape into the socket's reply path.
        const model = deps.canvas === undefined ? null : await deps.canvas().catch(() => null)
        if (model === null) {
          return { ok: true, canvas: { panels: [], edges: [], runs: [] }, note: 'the canvas did not answer in time; it may be starting, or no window is open' }
        }
        return { ok: true, canvas: model }
      }
    }
  }
}
