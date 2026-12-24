import { brokerCardTool, createBroker } from '../broker'
import { createHttpsBrokerFetcher } from '../credential-verify'
import { createControlHandler } from '../control-handler'
import { requestFromRenderer, requestFromRendererWith } from '../ipc'
import { allPresets, templateOf } from '../presets'
import { IPC_EVENTS, type ControlCanvasModel, type BoardControlReply, type BoardControlRequest } from '../../shared/ipc-contract'
import type { AgentPlanReply, AgentPlanRequest } from '../../shared/plan'
import { sendToRenderer } from './window'
import { windowCommand } from './one-window'
import { TEAMMATE_ROOT, teammateSlug, type Places } from './places'
import type { Stores } from './stores'
import type { MainState, PanelTokens } from './context'
import type { AccountService } from '../account-session'
import type { ShareControl } from '../share-control'
import { createToolboxDoor } from '../toolbox-door'
import { resolveToolboxHome } from '../toolbox-read'
import type { PluginListResult } from '../plugin-list'
import { recordDecision } from '../decision-audit'
import type { LaneMergeRequest, LaneMergeResult } from '../../shared/lane-merge'
import { KIT_NO_ANSWER, KIT_VERB_TIMEOUT_MS, type KitAddReply, type KitAddRequest, type KitVerbReply, type KitVerbRequest } from '../../shared/panel-kits'
import type { PanelKits } from '../panel-kits'
import type { WireAnswer, WireAsk } from '../../shared/wire-ask'
import { denyMessageFor, type PermissionAnswer } from '../../shared/transcript'

/**
 * M87. The broker over the credential store — the store's LAST reader — with
 * the real HTTPS fetcher and an audit file beside the run ledger. Wired to
 * the control handler and the board's GitHub verbs only: NO IPC CHANNEL
 * REACHES IT, so the renderer can neither spend a credential nor see what an
 * agent spent.
 */
export interface ControlWiring {
  broker: ReturnType<typeof createBroker>
  handler: ReturnType<typeof createControlHandler>
  /** M102. A panel's teammate is MAIN's own record, never the CLI's claim. */
  teammateOfPanel(panelId: string): string | undefined
}

export function createControlWiring(state: MainState, stores: Stores, places: Places, tokens: PanelTokens, account?: AccountService, sharing?: ShareControl, listPlugins?: () => Promise<PluginListResult>,
  // M488. Appended last (no positional caller shifts). Called at USE, since
  // the kit is built after this wiring in index.ts.
  laneMerge?: (req: LaneMergeRequest) => Promise<LaneMergeResult>,
  // M702. Appended last (no positional caller shifts): the kit panels' rows.
  panelKits?: PanelKits): ControlWiring {
  const { layoutStore, credentialStore, brokerAudit, ptyManager, memoryStore, teammateMemory } = stores

  // M102. A panel's teammate is MAIN's own record (the chat's `teammateId`),
  // never the CLI's claim; the grant is the roster's; a write asks on the
  // teammate's chat through the manager's external question — the one door.
  const teammateOfPanel = (panelId: string): string | undefined => {
    for (const ws of layoutStore.mergedWorkspaces()) for (const p of ws.panels) if (p.id === panelId && p.kind === 'chat') return p.chat.teammateId
    return undefined
  }
  const chatOfTeammate = (teammateId: string, preferred?: string): string | undefined => {
    const live = state.agents?.list().map((s) => s.id) ?? []
    if (preferred !== undefined && live.includes(preferred)) return preferred
    for (const ws of layoutStore.mergedWorkspaces()) for (const p of ws.panels) if (p.kind === 'chat' && p.chat.teammateId === teammateId && live.includes(p.id)) return p.id
    return undefined
  }

  const broker = createBroker({
    store: credentialStore, fetcher: createHttpsBrokerFetcher(), audit: brokerAudit,
    services: (teammateId) => layoutStore.teammates().find((t) => t.id === teammateId)?.services,
    account: (service) => credentialStore.list().find((c) => c.service === service)?.label,
    approve: async (ask) => {
      const chatId = chatOfTeammate(ask.teammateId, ask.panelId)
      if (chatId === undefined || state.agents === null) return false
      // M255. Asked under a per-request name, so "Allow for session" answers
      // THIS write only — never every later github write from the chat.
      return state.agents.askExternal(chatId, brokerCardTool(ask), { command: `${ask.method} ${ask.path}`, account: ask.account, cost: ask.cost }, `${ask.method} ${ask.path} as ${ask.account} · cost: ${ask.cost} (as stated by the caller)`)
    }
  })

  const handler = createControlHandler({
    // M87. The one verb that can spend a credential.
    broker,
    // The account verbs; login and join confirm with a person (account-session.ts).
    ...(account === undefined ? {} : { account }),
    // M336–M337. The picker and sharing verbs; every change asks a person (share-control.ts).
    ...(sharing === undefined ? {} : { sharing }),
    teammateOf: teammateOfPanel,
    panelOfToken: (token) => tokens.panelOf(token),
    presets: () => allPresets(layoutStore.presets()),
    defaultId: () => layoutStore.defaultPresetId() || null,
    spawn: (preset, cwd) => {
      const template = templateOf(preset)
      if (cwd !== undefined) template.cwd = cwd
      sendToRenderer(state, stores, IPC_EVENTS.PRESET_SPAWN, template)
    },
    list: () => ptyManager.list().map((r) => ({ panelId: r.panelId, pid: r.pid, command: r.command, cwd: r.cwd })),
    // M81. `tc status`: the RENDERER's own model — it is the only side that
    // knows a panel's state word, its edges and its runs. Asked over the
    // ephemeral reply channel canvas:counts already uses; a window that does
    // not answer yields null, which the handler turns into an empty model
    // WITH a note.
    // M83. The project memory: one store for the app, keyed per repository.
    // The control door resolves the root through the SAME scope resolver the
    // IPC door uses. An agent runs `tc memory add` wherever its shell is
    // standing, which is usually a subdirectory: without this its memories
    // land in a file the node and the chat never read, and every door still
    // shows a plausible non-empty list (M83's verifier).
    memory: {
      // M100. The teammate prefix routes here as it does at the IPC door.
      list: async (root, limit) => {
        if (root.startsWith(TEAMMATE_ROOT)) return teammateMemory.list(teammateSlug(stores, root), limit)
        const resolved = await places.memoryScope(root)
        // M196. A read that could not be scoped answers EMPTY with its reason on
        // the row rather than a confident empty list against a stray key.
        if (!resolved.ok) return { root, entries: [], skipped: 0, unresolved: resolved.reason }
        return { ...memoryStore.list(resolved.root, limit), ...(resolved.scope === undefined ? {} : { scope: resolved.scope }) }
      },
      add: async (req) => {
        if (req.root.startsWith(TEAMMATE_ROOT)) return teammateMemory.add({ ...req, root: teammateSlug(stores, req.root) })
        const resolved = await places.memoryScope(req.root)
        if (!resolved.ok) return { ok: false as const, reason: resolved.reason }
        return memoryStore.add({ ...req, root: resolved.root })
      }
    },
    // M488. The MCP writes and the one setting that allows them, read at use.
    // The answer takes the PERSON's path (agent-handlers.ts `answer`): the team
    // router first, which past the spend line counts it as one vote, then the
    // process — with the canvas's own deny words, so a plan sent back reads
    // "keep planning" whoever sent it back. No session grant: that is a
    // person's choice at the card. The broker's credential asks (`tc-ext-`)
    // are never listed or answered here, as the team router never routes them.
    ...(laneMerge === undefined ? {} : {
      remote: {
        writesAllowed: () => layoutStore.getSetting('remote.mcpWrites' as never) === true,
        approvals: () => (state.agents?.list() ?? []).flatMap((s) => s.pending.filter((p) => !p.requestId.startsWith('tc-ext-')).map((p) => ({ panelId: s.id, requestId: p.requestId, toolName: p.toolName, ...(p.description === undefined ? {} : { description: p.description }) }))),
        answer: (panelId, requestId, allow, toolName) => {
          const answer: PermissionAnswer = allow ? { allow: true } : { allow: false, message: denyMessageFor(toolName) }
          const routed = state.teamAsks?.localAnswer(panelId, requestId, answer) ?? 'not-routed'
          if (routed === 'waiting') return 'waiting'
          if (routed === 'decided') return 'answered'
          return state.agents?.answerPermission(panelId, requestId, answer) === true ? 'answered' : 'gone'
        },
        knownLane: (lane) => layoutStore.worktrees().some((w) => w.path === lane),
        laneMerge,
        record: (row) => recordDecision(stores.runLedger, stores.decisionAudit, row)
      }
    }),
    // M489. The phone's test push, past the idle rule: a person asked for it.
    // M702. Kit panels: main's rows, the renderer's panels. No switch: on
    // only opens the review sheet, and only in a window that is already open.
    ...(panelKits === undefined ? {} : {
      kits: {
        list: () => panelKits.list(),
        add: async (name: string) => {
          const wc = state.window?.webContents
          if (!wc) return null
          return requestFromRendererWith<KitAddReply | null, KitAddRequest>(wc, IPC_EVENTS.KIT_ADD, { name }, null, 2000)
        },
        verb: async (req: KitVerbRequest) => {
          const wc = state.window?.webContents
          if (!wc) return null
          // The host answers "no answer in 2 s" itself; this wait is only for a renderer that never answers at all.
          return requestFromRendererWith<KitVerbReply | null, KitVerbRequest>(wc, IPC_EVENTS.KIT_VERB, req, { kind: 'refused', reason: KIT_NO_ANSWER }, KIT_VERB_TIMEOUT_MS + 800)
        },
        review: (name: string) => {
          const wc = state.window?.webContents
          if (!wc) return false
          wc.send(IPC_EVENTS.KIT_REVIEW, { name })
          return true
        }
      }
    }),
    // M703. Wires live on the renderer's panels; main only parsed the line
    // and named the caller from its token.
    wires: {
      ask: async (req: WireAsk) => {
        const wc = state.window?.webContents
        if (!wc) return null
        return requestFromRendererWith<WireAnswer | null, WireAsk>(wc, IPC_EVENTS.WIRE_ASK, req, null, 2000)
      }
    },
    // M1201. An agent's own browser, by its token.
    browser: async (panelId, ask) => state.browsers?.run(panelId, ask) ?? { ok: false, why: 'there is no browser for agents in this window' },
    phoneTest: () => stores.phoneAlerts.test(),
    webhookTest: () => stores.webhookAlerts.test(),
    hook: (panel, secret, state) => ptyManager.hook(panel, secret, state),
    // M369. The decision audit, read from main's own file.
    audit: (limit) => stores.decisionAudit.list(limit),
    // M366. The toolbox door `toolbox:read` uses, over main's ONE cache, so a
    // directory the palette read is a cache hit here and the reverse.
    ...(listPlugins === undefined ? {} : {
      toolbox: createToolboxDoor({
        cache: stores.toolboxCache,
        home: resolveToolboxHome,
        stampsFor: (panelId) => ptyManager.configStampsFor(panelId),
        listPlugins
      })
    }),
    canvas: async () => {
      const wc = state.window?.webContents
      if (!wc) return null
      return requestFromRenderer<ControlCanvasModel | null>(wc, IPC_EVENTS.CANVAS_MODEL, null, 1500)
    },
    // M113. The board verb asks the renderer, which owns the workspace it renders.
    // M180. The plan door asks the renderer the same way. No window is the
    // handler's `null`; a plan that outlives the wait is a DIFFERENT answer —
    // its steps are still running on the canvas, and "no canvas answered" would
    // send the caller to relaunch an app that is mid-send (the critic).
    plan: async (line, caller) => {
      const wc = state.window?.webContents
      if (!wc) return null
      return requestFromRendererWith<AgentPlanReply, AgentPlanRequest>(wc, IPC_EVENTS.CANVAS_PLAN, { line, ...(caller === undefined ? {} : { caller }) },
        { kind: 'refused', reason: 'the plan is still running on the canvas; it did not finish within 30 s; check the canvas before repeating it' }, 30000)
    },
    board: async (req) => {
      const wc = state.window?.webContents
      if (!wc) return null
      return requestFromRendererWith<BoardControlReply | null, BoardControlRequest>(wc, IPC_EVENTS.BOARD_ADD, req, null, 2000)
    },
    // Running sessions only: a dormant card has no session here, and `list`
    // says so in its note.
    focus: (id) => {
      if (!ptyManager.list().some((r) => r.panelId === id)) return false
      const [channel, payload] = windowCommand(layoutStore, { kind: 'show', panelId: id }, IPC_EVENTS.ATTENTION_JUMP, id)
      sendToRenderer(state, stores, channel, payload)
      return true
    }
  })

  return { broker, handler, teammateOfPanel }
}
