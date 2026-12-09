import type { DiffLine, ReviewBaseline, ReviewDiff, ReviewDiffRequest, ReviewFile, ReviewResult, ReviewSubject } from '@shared/review'

/**
 * M827 (ST2). The demo's one reviewable change: what "Claude — recipe-export"
 * did, so a visitor (and the tour) can open a review and read a real diff
 * instead of "this panel has no session yet". Invented, like the agents'
 * scripts, and the same size the cast's Changes panel already prints
 * (4 files, +128 −34), so the canvas and the review agree.
 *
 * Answered through the fake bridge's review doors (panel, baseline, at,
 * diff), the same shapes main answers, so the renderer draws it with the
 * app's own review code. Every other panel stays `never-started`.
 */

/** The panels whose session has this change: the Claude agent that made it, and the review terminal that prints its stat. */
const CHANGED_PANELS = new Set(['claude-recipe', 'changes-recipe'])
const BASELINE_SHA = 'd3m0000000000000000000000000000000000000'

interface DemoFile extends ReviewFile { lines: string[] }

const FILES: DemoFile[] = [
  {
    path: 'src/csv.ts', added: 72, removed: 18, binary: false, untracked: false,
    lines: [
      '@@ -1,14 +1,24 @@',
      ' import type { Recipe } from "./types"',
      '-',
      '-export function toCsv(recipes: Recipe[]): string {',
      '-  return recipes.map((r) => [r.name, r.servings].join(",")).join("\\n")',
      '-}',
      '+import { Readable } from "node:stream"',
      '+',
      '+const HEADER = ["name", "servings", "minutes", "tags"]',
      '+',
      '+/** One row per recipe, quoted where a field holds a comma, a quote or a newline. */',
      '+export function streamCsv(recipes: Iterable<Recipe>): Readable {',
      '+  return Readable.from(rows(recipes))',
      '+}',
      '+',
      '+function* rows(recipes: Iterable<Recipe>): Generator<string> {',
      '+  yield HEADER.join(",") + "\\n"',
      '+  for (const r of recipes) {',
      '+    yield [r.name, r.servings, r.minutes, r.tags.join(" ")].map(quote).join(",") + "\\n"',
      '+  }',
      '+}',
      '+',
      '+function quote(value: unknown): string {',
      '+  const s = String(value ?? "")',
      '+  return /[",\\n]/.test(s) ? `"${s.replace(/"/g, \'""\')}"` : s',
      '+}',
    ],
  },
  {
    path: 'src/index.ts', added: 18, removed: 4, binary: false, untracked: false,
    lines: [
      '@@ -8,9 +8,12 @@ router.get("/recipes", list)',
      '-router.get("/recipes.csv", (req, res) => {',
      '-  res.type("text/csv").send(toCsv(db.all()))',
      '-})',
      '+// Streamed, so a large export never sits in memory whole.',
      '+router.get("/recipes.csv", (req, res) => {',
      '+  res.type("text/csv")',
      '+  res.setHeader("Content-Disposition", "attachment; filename=recipes.csv")',
      '+  streamCsv(db.iterate()).pipe(res)',
      '+})',
    ],
  },
  {
    path: 'test/csv.test.ts', added: 34, removed: 0, binary: false, untracked: true,
    lines: [
      '@@ -0,0 +1,12 @@',
      '+import { streamCsv } from "../src/csv"',
      '+',
      '+test("quotes a name with a comma", async () => {',
      '+  const out = await text(streamCsv([{ name: "Salt, pepper", servings: 2, minutes: 5, tags: [] }]))',
      '+  expect(out.split("\\n")[1]).toBe(\'"Salt, pepper",2,5,\')',
      '+})',
      '+',
      '+test("starts with the header", async () => {',
      '+  const out = await text(streamCsv([]))',
      '+  expect(out).toBe("name,servings,minutes,tags\\n")',
      '+})',
    ],
  },
  {
    path: 'README.md', added: 4, removed: 12, binary: false, untracked: false,
    lines: [
      '@@ -40,14 +40,6 @@ ## Export',
      '-Export is limited to 1,000 recipes because the whole',
      '-file is built in memory before it is sent.',
      '+`GET /recipes.csv` streams every recipe as CSV.',
      '+Fields with commas or quotes are quoted.',
    ],
  },
]

export function isDemoChangedPanel(panelId: string): boolean {
  return CHANGED_PANELS.has(panelId)
}

function changes(root: string): ReviewResult {
  const files: ReviewFile[] = FILES.map(({ lines: _lines, ...f }) => f)
  return { kind: 'changes', root, files, added: files.reduce((n, f) => n + f.added, 0), removed: files.reduce((n, f) => n + f.removed, 0) }
}

/** The answers for the fake bridge's `review` namespace. `rootOf` is the panel's folder, as the bridge already resolves it for `pty`. */
export function demoReview(rootOf: (panelId: string) => string): {
  panel(panelId: string): Promise<ReviewResult>
  baseline(panelId: string): Promise<ReviewBaseline | null>
  at(subject: ReviewSubject): Promise<ReviewResult>
  diff(req: ReviewDiffRequest): Promise<ReviewDiff>
} {
  const changedRoot = (): string => rootOf('claude-recipe')
  return {
    async panel(panelId) {
      return isDemoChangedPanel(panelId) ? changes(rootOf(panelId)) : { kind: 'never-started' }
    },
    async baseline(panelId) {
      return isDemoChangedPanel(panelId) ? { root: rootOf(panelId), sha: BASELINE_SHA } : null
    },
    async at(subject) {
      return subject.repoRoot === changedRoot() ? changes(subject.repoRoot) : { kind: 'clean', root: subject.repoRoot }
    },
    async diff(req) {
      const file = req.repoRoot === changedRoot() ? FILES.find((f) => f.path === req.path) : undefined
      if (file === undefined) return { kind: 'unavailable' }
      return { kind: 'diff', lines: numbered(file.lines), truncated: 0 }
    },
  }
}

/** Unified-diff lines with the old and new line numbers the review's comments are written against, counted from each hunk header. */
export function numbered(raw: string[]): DiffLine[] {
  let oldNo = 0
  let newNo = 0
  return raw.map((text): DiffLine => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(text)
    if (hunk !== null) {
      oldNo = Number(hunk[1])
      newNo = Number(hunk[2])
      return { kind: 'hunk', text }
    }
    if (text.startsWith('+')) return { kind: 'add', text, newNo: newNo++ }
    if (text.startsWith('-')) return { kind: 'del', text, oldNo: oldNo++ }
    return { kind: 'context', text, oldNo: oldNo++, newNo: newNo++ }
  })
}
