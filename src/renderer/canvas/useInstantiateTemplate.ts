import { flushSync } from 'react-dom'
import { useCallback, type RefObject, type Dispatch, type SetStateAction } from 'react'
import type { PersistedTemplate, TemplateEdge } from '@shared/templates'
import type { AgentPlanCaller } from '@shared/plan'
import type { SpawnResult } from '@shared/ipc-contract'
import { workflowBlockRefusal, fillTemplate, templatePanels } from '@renderer/palette/template-model'
import { viewCentre } from './safe-area'
import { type Panel, makeChatPanel, makePanel, nextZ, addLink, setLinkAutomation } from '@renderer/panels/panels'
import type { PanelSpecTemplate } from '@renderer/session/panel-session'
import { getDraft } from '@renderer/workflow/template-draft-store'
import { applyPoolEvent } from '@renderer/workflow/pool-store'
import { deliverToComposer } from '@renderer/chat/chat-store'
import { ANOTHER_WORKSPACE, sameWorkspace } from './same-workspace'
import type { RunNode } from './useLateRefs'
import type { RunsApi } from './useRuns'
import type { Viewport } from './viewport'

/** The steps that open another workspace themselves: what follows one is meant for there. */
const GOES = /(?:^|;)\s*(?:workspace|import-canvas)(?:\s|$)/
/** And the one that only opens its sheet: the workspace comes later, at a moment nobody here is told. */
const GOES_LATER = /(?:^|;)\s*workspace-from-template(?:\s|$)/

/**
 * A workflow template made into panels, links and a run.
 *
 * Lifted out of Canvas VERBATIM as one contiguous run and called at exactly the
 * position it occupied (M1020), with one destructured Deps object so every
 * dependency array names the same values.
 */
export interface UseInstantiateTemplateDeps {
  addToSelection: (id: string) => void
  commitHistory: (next: Panel[]) => void
  hostRef: RefObject<HTMLDivElement | null>
  instantiateCountRef: RefObject<number>
  instantiateTemplateRef: RefObject<(template: PersistedTemplate, values: Record<string, string>, caller?: AgentPlanCaller | undefined) => Promise<SpawnResult>>
  mergedRef: RefObject<boolean>
  nextIdRef: RefObject<number>
  poolTargetsRef: RefObject<Map<string, { edges: TemplateEdge[]; minted: Map<string, string>; }>>
  runNodeRef: RefObject<RunNode>
  runsApi: RunsApi
  sayRef: RefObject<(sentence: string) => void>
  selectOnly: (id: string | null) => void
  setPanels: Dispatch<SetStateAction<Panel[]>>
  switchesRef: RefObject<number>
  viewportRef: RefObject<Viewport>
}

export function useInstantiateTemplate(deps: UseInstantiateTemplateDeps) {
  const {
    addToSelection, commitHistory, hostRef, instantiateCountRef, instantiateTemplateRef, mergedRef, nextIdRef, poolTargetsRef, runNodeRef, runsApi, sayRef, selectOnly, setPanels, switchesRef, viewportRef
  } = deps
  /**
   * M80. INSTANTIATE a template: each node through the ordinary create path
   * (a terminal through the same `makePanel` a spawn uses, a chat through
   * `beginNewChat`, which is what asks main for the session), then the edges
   * through `setLinkAutomation` — which is also what refuses a cycle. ONE
   * history entry for the whole shape: undoing a template is one press.
   *
   * A chat node's `message` is INSERTED into its composer, never sent: a
   * template must not start work the user has not read.
   */
  // M246. `caller` is who started the run, handed to every action node (the critic's finding 1).
  const instantiateTemplate = useCallback(async (template: PersistedTemplate, values: Record<string, string>, caller?: AgentPlanCaller): Promise<SpawnResult> => {
    instantiateCountRef.current += 1
    if (mergedRef.current) return { kind: 'refused', reason: 'the merged view is read-only' }
    // Fix round 2. The blocks have no runtime yet and the loop below skips
    // them by name, so a template carrying one would mint a PARTIAL shape and
    // commit a history entry for it while still reporting `spawned`. Every
    // Run door is disabled with this same sentence (`templateRefusal`); this
    // is the last gate, for a caller that asked anyway.
    const blocked = workflowBlockRefusal(template)
    if (blocked !== undefined) return { kind: 'refused', reason: blocked }
    const filled = fillTemplate(template, values)
    const centre = viewCentre(hostRef.current, viewportRef.current)
    const places = templatePanels(filled, centre)
    const minted = new Map<string, string>()
    const madePanels: Panel[] = []
    const messages: Array<{ id: string; text: string }> = []
    // Every chat session main has already created, so a refusal half way
    // through disposes them rather than leaving an agent with no panel
    // (M80's verifier).
    const createdChats: string[] = []
    const undoCreated = (): void => { for (const id of createdChats) void window.canvas.agentSession.dispose({ id, drop: true }) }
    const poolNodes: Array<Extract<typeof filled.nodes[number], { kind: 'pool' }>> = []
    const runNodes: Array<Extract<typeof filled.nodes[number], { kind: 'action' | 'http' }>> = []
    // M1408. A template asks main for each chat in turn, and lands where it was started or nowhere.
    const same = sameWorkspace(switchesRef)
    const moved = (): SpawnResult => { undoCreated(); return { kind: 'refused', reason: ANOTHER_WORKSPACE } }
    for (const place of places) {
      const node = place.node
      if (node.kind === 'chat') {
        const id = `c${nextIdRef.current++}`
        const sessionId = crypto.randomUUID()
        const result = await window.canvas.agentSession.create({ id, cwd: node.cwd, sessionId })
        if (result.kind === 'refused') { undoCreated(); return { kind: 'refused', reason: result.reason } }
        createdChats.push(id)
        if (!same()) return moved()
        const panel = makeChatPanel(id, place.centre, 1, { cwd: node.cwd, sessionId })
        // M182. The canvas binding: this panel is the template's node `key`; `Save selection as template` reads it to UPDATE the same record.
        madePanels.push({ ...(node.title === undefined ? panel : { ...panel, title: node.title }), templateBinding: { templateId: template.id, key: node.key } })
        minted.set(node.key, id)
        // The message goes in AFTER the panel is committed: the insert bus only
        // reaches a chat the store has seeded, and the store is seeded by the
        // panel's own hook — which cannot run before the panel exists.
        if (node.message !== undefined && node.message !== '') messages.push({ id, text: node.message })
        continue
      }
      // M132: the three workflow kinds land in TemplateNode's union but have
      // no runtime here yet — this task lands the schema, not the runtime,
      // so they are skipped BY NAME rather than instantiated as panels.
      // M138. The three block kinds have a runtime. A POOL starts AFTER the
      // shape is committed (its workers are minted on main's request, one per
      // item, beside this template's workflow panel). An ORCHESTRATOR is a
      // chat whose prompt rides every spawn through --append-system-prompt,
      // carried on its record (M81's rule). A COLLECT is a chat the pool's
      // workers hand off into through M78's join, its first message naming
      // the target.
      if (node.kind === 'pool') { poolNodes.push(node); continue }
      // M188. The two EXECUTABLE kinds mint no panel: they are the workflow's
      // own hands. They are collected here and run AFTER the shape is
      // committed, in template order, so an action that names a panel this
      // instantiation is minting can bind to it.
      if (node.kind === 'action' || node.kind === 'http') { runNodes.push(node); continue }
      if (node.kind === 'orchestrator' || node.kind === 'collect') {
        const id = `c${nextIdRef.current++}`
        const sessionId = crypto.randomUUID()
        const create = node.kind === 'orchestrator'
          ? { id, cwd: node.cwd, sessionId, appendSystemPrompt: node.prompt }
          : { id, cwd: node.cwd, sessionId }
        const result = await window.canvas.agentSession.create(create)
        if (result.kind === 'refused') { undoCreated(); return { kind: 'refused', reason: result.reason } }
        createdChats.push(id)
        if (!same()) return moved()
        const chat = node.kind === 'orchestrator' ? { cwd: node.cwd, sessionId, orchestrator: node.prompt } : { cwd: node.cwd, sessionId }
        madePanels.push({ ...makeChatPanel(id, place.centre, 1, chat), title: `${node.key} · ${node.kind}`, templateBinding: { templateId: template.id, key: node.key } })
        minted.set(node.key, id)
        if (node.kind === 'collect') messages.push({ id, text: `Results are handed off into this chat as the workers finish. Join them in the order they arrive and write the joined text to ${node.target}.` })
        continue
      }
      // A preset node is RESOLVED by main (only main turns an absent command
      // into the login shell, M5b) and minted here — never spawned through the
      // event path, which would place it itself and commit its own history
      // entry, and leave the renderer guessing which panel had arrived.
      let spec: PanelSpecTemplate | null = null
      if (node.presetId !== undefined) {
        const resolved = await window.canvas.preset.template(node.presetId)
        if (!same()) return moved()
        if (resolved === null) { undoCreated(); return { kind: 'refused', reason: `${node.key} names a preset that no longer exists` } }
        // M253. Main's own sentence for an unread pack preset — never the
        // "no longer exists" arm, which would tell the person the wrong fix.
        if ('refused' in resolved) { undoCreated(); return { kind: 'refused', reason: `${node.key}: ${resolved.refused}` } }
        spec = {
          panelId: '', cwd: node.cwd, args: [...resolved.args],
          ...(resolved.command === undefined ? {} : { command: resolved.command }),
          ...(resolved.agent === undefined ? {} : { agent: resolved.agent }),
          ...(resolved.agentOptions === undefined ? {} : { agentOptions: resolved.agentOptions }),
          ...(resolved.env === undefined ? {} : { env: { ...resolved.env } })
        }
      } else if ((node.command ?? '') !== '') {
        spec = { panelId: '', cwd: node.cwd, command: node.command as string, args: [...(node.args ?? [])] }
      }
      if (spec === null) { undoCreated(); return { kind: 'refused', reason: `${node.key} names neither a preset nor a command` } }
      const id = `n${nextIdRef.current++}`
      const panel = makePanel(id, place.centre, 1, { ...spec, panelId: id })
      madePanels.push({ ...(node.title === undefined ? panel : { ...panel, title: node.title }), templateBinding: { templateId: template.id, key: node.key } })
      minted.set(node.key, id)
    }
    // M1409. Drawn before the first step: one that opens another workspace saved this one without them, and their chats were lost.
    // From inside an effect or an updater React would not draw here, so no door calls this from one.
    flushSync(() => setPanels((current) => {
      let next: Panel[] = [...current]
      let z = nextZ(current)
      for (const panel of madePanels) next = [...next, { ...panel, z: z++ }]
      for (const edge of filled.edges) {
        const from = minted.get(edge.from)
        const to = minted.get(edge.to)
        if (from === undefined || to === undefined) continue
        next = addLink(next, from, to)
        next = setLinkAutomation(next, from, to, { kind: 'handoff', enabled: true, trigger: edge.trigger })
      }
      commitHistory(next)
      return next
    }))
    // M133. THE ONE PLACE a run learns its template. The recorder opens runs
    // from the handoff hook's events and knows nothing about templates, so
    // the origin is handed to it here, at the only moment anything knows that
    // these panel ids came from this shape of work.
    // (`noteTemplate` is a stable useCallback, so the captured `runsApi` object being
    // one render old cannot matter — the member is the same function.)
    // M184. The run learns its template AND the shape it ran: the definition as
    // it was at this instant and the node key → panel id mapping the
    // instantiation just made.
    runsApi.noteTemplate(madePanels.map((p) => p.rect.id), template.id, {
      // M184 (the critic, finding 5). A DIRTY draft's run is not the record's
      // revision: two runs of two different shapes both printing `revision 3`
      // is a wrong answer about which shape ran. `-1` is the mark the Runs tab
      // renders as `unsaved`.
      definition: { templateId: template.id, revision: getDraft(template.id)?.dirty === true ? -1 : (template.revision ?? 0), nodes: filled.nodes.map((n) => ({ ...n })), edges: filled.edges.map((e) => ({ ...e })) },
      mapping: Object.fromEntries(minted)
    })
    // M138. The pools start last, once every target they could hand off into
    // exists; a refusal (no list, a list main cannot read, a block already
    // running) lands in the block's own rows through the same reducer main's
    // events use, so the Runs tab says why in main's words.
    poolTargetsRef.current.set(template.id, { edges: filled.edges.map((e) => ({ ...e })), minted })
    // M1409. What is left are steps, and a step makes its note or its workers in whichever workspace is open.
    let stopped = false, later = false, here = same
    for (const node of poolNodes) {
      if (!same()) { stopped = true; break }
      const joined = filled.edges.some((e) => e.from === node.key)
      const started = await window.canvas.agentSession.poolStart({ templateId: template.id, key: node.key, node, ...(joined ? { joined: true as const } : {}) })
      if (started.kind === 'refused') applyPoolEvent({ templateId: template.id, key: node.key, event: { kind: 'refused', why: started.reason } })
    }
    // M188. The executable nodes, in template order, after every panel exists.
    // Each answers through the SAME `runNodeNow` the inspector's Test control
    // and the `node-test` verb take — one executor, so a node cannot behave
    // one way when a person tests it and another when the workflow runs it.
    for (const node of runNodes) {
      if (!later && !here()) { stopped = true; break }
      // The run's caller, never a hard-coded `undefined`: an agent-started run's
      // nodes must be refused and routed exactly as that agent's own line would be.
      const outcome = await runNodeRef.current?.(node, caller, template.reviewed !== false)
      // Asked anew also when it failed: a switch that is turned down counts as one.
      if (node.kind === 'action' && GOES.test(node.line)) here = sameWorkspace(switchesRef)
      if (node.kind === 'action' && outcome?.kind !== 'failed' && GOES_LATER.test(node.line)) later = true
      if (outcome !== undefined && outcome.kind === 'failed') sayRef.current(`${node.key}: ${outcome.reason}`)
    }
    for (const { id, text } of messages) void deliverToComposer(id, text)
    if (stopped) { sayRef.current('Another workspace was opened, so the rest of the workflow was not run'); return { kind: 'spawned' } }
    if (!same()) return { kind: 'spawned' }
    // The whole shape is the selection: a template is one thing.
    const ids = madePanels.map((p) => p.rect.id)
    if (ids.length > 0) {
      selectOnly(ids[0] as string)
      for (const id of ids.slice(1)) addToSelection(id)
    }
    return { kind: 'spawned' }
  }, [commitHistory, selectOnly, addToSelection])
  instantiateTemplateRef.current = instantiateTemplate
}
