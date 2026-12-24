import type { ReplayGitRequest, ReplayGitResult } from '../shared/replay'
import type { LaneClashes, LaneMergeRequest, LaneMergeResult, LaneUpdateResult } from '../shared/lane-merge'
import type { LanePublishRequest, LanePublishResult } from '../shared/lane-publish'
import type { RadarLane, RadarReport } from '../shared/collision-radar'
import type { CombineRunResult } from '../shared/combine'
import type { CombineInputsResult, IntegrateRequest, IntegrateResult, IntegrationReceipt } from '../shared/integration'
import type { PrepareResult } from '../shared/repo-setup'
import type { Recipe } from '../shared/recipes'
import { planEditorOpen, isEditorPref, type EditorId, type EditorOpenResult, type EditorPref, type EditorTarget } from '../shared/editor-open'
import type { SetupPreflight, SetupRead } from './repo-setup-store'
import type { LearnDoors } from './learn'
import type { AcceptRuleDoors } from './accept-rules'

/**
 * M311–M314. THE WORKFLOW KIT'S DOORS — combine, repository setup, the
 * editor, recipes — as ONE collaborator of `registerIpcHandlers`, appended
 * last (that function's positional rule) so eight channels cost one
 * parameter and one harness mirror, not eight of each.
 *
 * Electron-free: the harness constructs it with real stores over temp dirs
 * and a fake opener, so the doors it proves are the ones main registers.
 */
export interface KitHandlers {
  combine: (req: { root: string; lanes: string[] }) => Promise<CombineRunResult>
  setupRead: (cwd: string) => Promise<SetupRead>
  setupSave: (raw: unknown) => Promise<{ ok: true; setup: unknown } | { ok: false; reason: string }>
  setupPrepare: (req: { lane: string }) => Promise<PrepareResult>
  editorOpen: (target: EditorTarget) => Promise<EditorOpenResult>
  recipeList: () => Promise<Recipe[]>
  recipeSave: (raw: unknown) => Promise<{ ok: true; recipe: Recipe } | { ok: false; reason: string }>
  recipeDelete: (id: string) => Promise<boolean>
  /** M315. Accept a task by merging its lane (shared/lane-merge.ts). */
  laneMerge: (req: LaneMergeRequest) => Promise<LaneMergeResult>
  /** M317. Each lane's content fingerprint now — the combined result's staleness read. */
  combineInputs: (req: { root: string; lanes: string[] }) => Promise<CombineInputsResult>
  /** M317. Land the checked lanes, in order, and keep the receipt (main/integrator.ts). */
  combineIntegrate: (req: IntegrateRequest) => Promise<IntegrateResult>
  /** M317. The receipts kept for a repository, newest first. */
  combineReceipts: (root: string) => Promise<IntegrationReceipt[]>
  /** M321. Probe what a start would meet — tools on PATH, the next lane's ports — running nothing. Optional: a harness mirror without it answers nothing probed. */
  setupPreflight?: (req: { root: string; tools: readonly string[] }) => Promise<SetupPreflight>
  /** M321. Every stored version of a recipe, newest first. */
  recipeHistory?: (id: string) => Promise<Recipe[]>
  /** M479. Sibling lanes that touch the same files, and git's trial merge of each pair (main/collision-radar.ts). Optional, like the M321 doors. */
  laneRadar?: (lanes: RadarLane[]) => Promise<RadarReport>
  /** M570 (lane O). The lessons the review taught (main/learn.ts). Optional, like the M321 doors. */
  learn?: LearnDoors
  /** M1111. Bring the main tree's branch into a lane (main/lane-merge.ts). Optional, like the M321 doors. */
  laneUpdate?: (lane: string) => Promise<LaneUpdateResult>
  /** M1211. Every file of a change at each commit it was made in (main/replay-git.ts). Optional, like the M321 doors. */
  replayHistory?: (req: ReplayGitRequest) => Promise<ReplayGitResult>
  /** M1210. The window says that what waits for you is not what it was. */
  decideChanged?: () => void
  /** M1111. What a merge has left unsettled in a lane. Optional, like the M321 doors. */
  laneClashes?: (lane: string) => Promise<LaneClashes | null>
  /** M858 (WF2). Commit, push and open the pull request (main/lane-publish.ts). Optional, like the M321 doors. */
  lanePublish?: (req: LanePublishRequest) => Promise<LanePublishResult>
  /** M960. The rules a person writes, and the step that accepts by one (main/accept-rules.ts). Optional, like the M321 doors: absent, no rule exists. */
  acceptRules?: AcceptRuleDoors
}

const off = 'not wired in this process'
/** The honest inert answers: refusals and `unreadable`s with a reason, never an empty success. */
export const INERT_KIT: KitHandlers = {
  combine: async () => ({ kind: 'unreadable', detail: `combining is ${off}` }),
  setupRead: async () => ({ kind: 'not-a-repo' }),
  setupSave: async () => ({ ok: false, reason: `repository setup is ${off}` }),
  setupPrepare: async () => ({ kind: 'unreadable', detail: `preparation is ${off}` }),
  editorOpen: async () => ({ kind: 'refused', reason: `the editor is ${off}` }),
  recipeList: async () => [],
  recipeSave: async () => ({ ok: false, reason: `recipes are ${off}` }),
  recipeDelete: async () => false,
  laneMerge: async () => ({ kind: 'refused', reason: `accepting is ${off}` }),
  laneUpdate: async () => ({ kind: 'refused', reason: `bringing a lane up to date is ${off}` }),
  lanePublish: async () => ({ kind: 'refused', reason: `opening a pull request is ${off}` }),
  combineInputs: async () => ({ kind: 'unreadable', detail: `reading lanes is ${off}` }),
  combineIntegrate: async () => ({ kind: 'refused', reason: `integrating is ${off}` }),
  combineReceipts: async () => [],
  setupPreflight: async () => ({ tools: {}, ports: null, files: null }),
  recipeHistory: async () => [],
  laneRadar: async (lanes) => ({ at: 0, collisions: [], unread: lanes.map((l) => ({ id: l.id, reason: `the radar is ${off}` })) }),
  learn: {
    read: async () => ({ repos: [], agents: false }),
    record: async () => ({ ok: false, reason: `lessons are ${off}` }),
    propose: async () => ({ ok: false, reason: `drafting a rule is ${off}` }),
    decide: async () => ({ ok: false, reason: `lessons are ${off}` }),
    prove: async () => ({ ok: false, reason: `proving a rule is ${off}` }),
    idle: async () => undefined,
    stop: () => undefined
  }
}

/** What the editor opener needs from the OS — injected, so the harness never launches an editor. */
export interface EditorOpenerDeps {
  pref: () => EditorPref | string
  which: (bin: string) => string | null
  hasApp: (id: EditorId) => boolean
  exists: (path: string) => boolean
  launch: (bin: string, args: string[]) => Promise<string | null>
  openUrl: (url: string) => Promise<void>
  openPath: (path: string) => Promise<string>
}

export function createEditorOpener(deps: EditorOpenerDeps): (t: EditorTarget) => Promise<EditorOpenResult> {
  return async (raw) => {
    if (typeof raw?.path !== 'string' || !raw.path.startsWith('/')) return { kind: 'refused', reason: 'open in editor needs an absolute path' }
    if (!deps.exists(raw.path)) return { kind: 'refused', reason: `${raw.path} does not exist` }
    const int = (v: unknown): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined)
    const line = int(raw.line), col = int(raw.col)
    const t: EditorTarget = { path: raw.path, ...(line === undefined ? {} : { line }), ...(col === undefined ? {} : { col }), ...(raw.dir === true ? { dir: true } : {}) }
    const pref = deps.pref()
    const plan = planEditorOpen(t, isEditorPref(pref) ? pref : 'auto', deps.which, deps.hasApp)
    if (plan.kind === 'refused') return plan
    if (plan.kind === 'cli') {
      const err = await deps.launch(plan.bin, plan.args)
      return err === null ? { kind: 'opened', editor: plan.label } : { kind: 'refused', reason: `${plan.label} did not start; ${err}` }
    }
    if (plan.kind === 'url') { await deps.openUrl(plan.url); return { kind: 'opened', editor: plan.label } }
    const err = await deps.openPath(plan.path)
    return err !== '' ? { kind: 'refused', reason: err } : { kind: 'opened', editor: 'its default app', ...(plan.note === undefined ? {} : { note: plan.note }) }
  }
}
