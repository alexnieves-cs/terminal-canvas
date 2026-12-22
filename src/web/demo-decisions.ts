import type { CanvasBridge, WorktreeListRow } from '@shared/ipc-contract'
import type { CanvasState } from '@shared/layout-schema'
import type { LaneMergeRequest, LaneMergeResult } from '@shared/lane-merge'
import type { ReviewDiff, ReviewFile, ReviewResult, ReviewSection } from '@shared/review'
import type { ReviewIdentity } from '@shared/review-identity'
import type { RunRow } from '@shared/run-ledger'
import type { PersistedWorkItem } from '@shared/work-items'
import { demoReview, numbered } from './demo-review'

/**
 * M911. The demo's finished work: three of the cast's tasks have a branch, a
 * change and checks, so the Decisions page opens on real receipts rather than
 * on five tasks nobody started. One is ready, one has a failed check, one is
 * missing a criterion. Invented, like everything the cast says.
 *
 * Laid over the parsed canvas and never into `sampleLayout`, which
 * `verify:demo demo.layout.1` holds equal to the fixture's own loader.
 *
 * Accept works here: the merge doors answer the way main does, so a visitor
 * can take the whole step. Nothing is written anywhere.
 */
interface DemoLane {
  itemId: string
  panelId: string
  folder: string
  branch: string
  brief: string
  criteria: string[]
  met: string[]
  files: ReviewFile[]
  diffs: Record<string, string[]>
  checks: { command: string; exitCode: number; minutesAgo: number }[]
}

const BASE = 'd3a0000000000000000000000000000000000000'
const file = (path: string, added: number, removed: number, untracked = false): ReviewFile => ({ path, added, removed, binary: false, untracked })

const LANES: DemoLane[] = [
  {
    itemId: 'recipe-csv', panelId: 'claude-recipe', folder: 'recipe-export', branch: 'feature/csv-export',
    brief: 'Let people download all their recipes as a CSV file. It has to work for someone with thousands of recipes.',
    criteria: ['The export includes every recipe', 'Names with commas and quotes survive a round trip', 'The file name includes the date'],
    met: ['The export includes every recipe', 'Names with commas and quotes survive a round trip'],
    files: [], diffs: {},
    checks: [{ command: 'npm run typecheck', exitCode: 0, minutesAgo: 6 }, { command: 'npm test', exitCode: 0, minutesAgo: 5 }]
  },
  {
    itemId: 'mobile', panelId: 'codex-mobile', folder: 'fernhill-mobile', branch: 'fix/onboarding-crash',
    brief: 'The app closes on the second onboarding screen when notifications are turned off. Find out why and fix it.',
    criteria: ['Onboarding finishes with notifications off'],
    met: ['Onboarding finishes with notifications off'],
    files: [file('screens/onboarding/notifications.tsx', 7, 3), file('tests/onboarding.test.tsx', 19, 0, true)],
    diffs: {
      'screens/onboarding/notifications.tsx': [
        '@@ -21,9 +21,13 @@ export function NotificationsStep({ onDone }: Props) {',
        '   const ask = async () => {',
        '-    const { token } = await requestPermission()',
        '-    await saveToken(token)',
        '-    onDone()',
        '+    const answer = await requestPermission()',
        '+    // Refusing is an answer too: there is no token to save, and nothing to wait for.',
        '+    if (answer.status === "granted") await saveToken(answer.token)',
        '+    onDone()',
        '   }'
      ],
      'tests/onboarding.test.tsx': [
        '@@ -0,0 +1,6 @@',
        '+test("finishes when notifications are refused", async () => {',
        '+  permission.resolves({ status: "denied" })',
        '+  render(<Onboarding />)',
        '+  await press("Not now")',
        '+  expect(screen.getByText("You are all set")).toBeVisible()',
        '+})'
      ]
    },
    checks: [{ command: 'npm test -- onboarding', exitCode: 0, minutesAgo: 11 }]
  },
  {
    itemId: 'search', panelId: 'codex-search', folder: 'fernhill-web', branch: 'search',
    brief: 'Search should find a recipe by any of its ingredients, not only by its name.',
    criteria: ['Searching for "basil" finds recipes that use it', 'Results appear as you type'],
    met: [],
    files: [file('src/search/query.ts', 31, 9), file('src/search/index.ts', 12, 2)],
    diffs: {
      'src/search/query.ts': [
        '@@ -4,7 +4,11 @@ export function search(text: string, recipes: Recipe[]) {',
        '-  return recipes.filter((r) => r.name.toLowerCase().includes(q))',
        '+  return recipes.filter((r) =>',
        '+    r.name.toLowerCase().includes(q) ||',
        '+    r.ingredients.some((i) => i.name.toLowerCase().includes(q))',
        '+  )'
      ],
      'src/search/index.ts': ['@@ -1,3 +1,4 @@', '+export { search } from "./query"', '+export { useSearch } from "./use-search"']
    },
    checks: [{ command: 'npm run build', exitCode: 1, minutesAgo: 3 }]
  }
]

const contentOf = (lane: DemoLane): string => lane.folder.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(16).padStart(8, '0').repeat(4)

/** The tasks that have a lane carry its brief, its criteria and the branch it is on. */
export function withDecisions(canvas: CanvasState): CanvasState {
  return {
    ...canvas,
    workItems: (canvas.workItems ?? []).map((item): PersistedWorkItem => {
      const lane = LANES.find((l) => l.itemId === item.id)
      return lane === undefined ? item : { ...item, state: 'working', panelId: lane.panelId, worktreeId: `demo-${lane.itemId}`, brief: lane.brief, criteria: lane.criteria, criteriaMet: lane.met }
    })
  }
}

type Doors = {
  worktree: Partial<CanvasBridge['worktree']>
  review: Partial<CanvasBridge['review']>
  ledger: Partial<CanvasBridge['ledger']>
  lane: Partial<CanvasBridge['lane']>
}

export function decisionDoors(cwd: string, now: () => number): Doors {
  const older = demoReview((panelId) => (panelId === 'claude-recipe' || panelId === 'changes-recipe' ? `${cwd}/recipe-export` : cwd))
  const pathOf = (lane: DemoLane): string => `${cwd}/${lane.folder}`
  const at = (path: string): DemoLane | undefined => LANES.find((l) => pathOf(l) === path)
  const identity = (lane: DemoLane): ReviewIdentity => ({ base: BASE, content: contentOf(lane) })
  const merged = new Set<string>()
  const started = now()

  const changes = async (lane: DemoLane): Promise<ReviewResult> => {
    if (lane.files.length === 0) {
      const r = await older.at({ subjectId: lane.panelId, repoRoot: pathOf(lane), baselineSha: BASE, label: lane.itemId })
      return r.kind === 'changes' ? { ...r, identity: identity(lane) } : r
    }
    const sum = (k: 'added' | 'removed'): number => lane.files.reduce((n, f) => n + f[k], 0)
    return { kind: 'changes', root: pathOf(lane), files: lane.files, added: sum('added'), removed: sum('removed'), identity: identity(lane) }
  }

  return {
    worktree: {
      async list() {
        return LANES.map((l): WorktreeListRow => ({ id: `demo-${l.itemId}`, branch: l.branch, path: pathOf(l), root: cwd, createdAt: started, panelId: l.panelId, attached: true }))
      }
    },
    review: {
      ...older,
      async across(root) {
        const sections = await Promise.all(LANES.map(async (l): Promise<ReviewSection> => ({ path: pathOf(l), branch: l.branch, label: l.branch, panelId: l.panelId, base: BASE, result: merged.has(l.itemId) ? { kind: 'clean', root: pathOf(l) } : await changes(l) })))
        return { kind: 'across', root, sections }
      },
      async at(subject) {
        const lane = at(subject.repoRoot)
        return lane === undefined ? older.at(subject) : changes(lane)
      },
      async identity(req) {
        const lane = at(req.root)
        return lane === undefined ? null : identity(lane)
      },
      async diff(req): Promise<ReviewDiff> {
        const lines = at(req.repoRoot)?.diffs[req.path]
        return lines === undefined ? older.diff(req) : { kind: 'diff', lines: numbered(lines), truncated: 0 }
      }
    },
    ledger: {
      async list(panelId) {
        return LANES.filter((l) => l.panelId === panelId).flatMap((l) => l.checks.map((c): RunRow => {
          const endedAt = started - c.minutesAgo * 60_000
          return { panelId, command: c.command, cwd: pathOf(l), startedAt: endedAt - 8_000, endedAt, exitCode: c.exitCode, tested: identity(l) }
        }))
      }
    },
    lane: {
      async merge(req: LaneMergeRequest): Promise<LaneMergeResult> {
        const lane = at(req.lane)
        if (lane === undefined || merged.has(lane.itemId)) return { kind: 'refused', reason: 'There is nothing here to merge.' }
        const plan = { branch: lane.branch, into: 'main', commits: 2 }
        if (req.dryRun === true) return { kind: 'ready', ...plan, head: contentOf(lane), root: cwd }
        merged.add(lane.itemId)
        return { kind: 'merged', ...plan, sha: `${contentOf(lane)}00000000` }
      }
    }
  }
}
