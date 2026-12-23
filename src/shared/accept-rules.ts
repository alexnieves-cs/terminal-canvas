import type { Receipt } from './receipt'
import { parseReviewIdentity, sameReviewIdentity, type ReviewIdentity } from './review-identity'
import { isRecord } from './guards'
import { ROOM_RULE_WORDS, type RoomRule, type WorkRisk } from './rooms/types'

/**
 * M960. RULES A PERSON WRITES — "Documentation changes may merge into main
 * when `npm test` passes." — and the judge that reads one.
 *
 * This is the only place in the app where a change can land with nobody
 * looking at it, so every arm fails towards the person: a fact that is
 * missing, unread, stale or odd is a reason to stop, never a reason to go on.
 *
 * What a rule is, and is not:
 *
 * - THE WORDS ARE THE RULE. `ruleWords` writes the sentence from the fields
 *   the judge reads. There is no free text beside them, because a sentence
 *   that says less than the rule does is how somebody agrees to more than
 *   they read.
 * - A rule names ONE repository and ONE branch, on this machine.
 * - IT NAMES ITS CHECKS. "A check passed" is not enough: `true` passes. Only a
 *   run this app started itself counts (`RuleRun`); a line in a terminal may
 *   have been typed by the agent being judged.
 * - THE PATHS ARE KEPT AS WRITTEN. The "Documentation" choice stores its
 *   patterns in the rule, so a later version of this app that thinks more
 *   files are documentation does not widen a rule somebody already wrote.
 * - A wildcard never reaches the files that steer agents or decide what a
 *   check does (`namedOnly`). `*.md` is documentation; `CLAUDE.md` is an
 *   instruction the next agent will follow.
 *
 * What it does not defend against, said here so nobody reads more into it: a
 * program running as the person can already run `git merge` itself. A rule
 * guards against work that is unfinished, unproven or bigger than was agreed.
 *
 * Pure: no DOM, no React, no electron. `verify:accept-rules`.
 */

export const RULES_MAX = 50
export const RULE_PATHS_MAX = 20
export const RULE_CHECKS_MAX = 5
export const RULE_TEXT_MAX = 200
export const RULE_USES_MAX = 200

export interface AcceptRule {
  id: string
  /** The repository's main tree on this machine. */
  root: string
  /** The one branch it may merge into. */
  into: string
  /** Present when the patterns are the app's own "Documentation" list, unedited. Only the words use it. */
  label?: 'documentation'
  paths: string[]
  checks: string[]
  /** The person paused it. */
  paused?: true
  createdAt: number
}

/** What the editor sends. The id, the root and the times are main's. */
export type AcceptRuleDraft = Pick<AcceptRule, 'root' | 'into' | 'paths' | 'checks'>

/** One time a rule accepted something: what it said then, and what it was judged on. */
export interface RuleUse {
  id: string
  ruleId: string
  /** The rule's sentence AS IT READ, so editing or deleting the rule rewrites no history. */
  words: string
  itemId: string
  title: string
  root: string
  into: string
  at: number
  files: string[]
  receipt: Receipt
  /** What was merged into what, written before the merge, so one that was cut short can be found again. */
  tip?: string
  head?: string
  /** M1140. A room's own rule did it, not one from the rules page: the rule and the risk as they stood. */
  room?: RoomGrant
  /** The merge commit. Absent when the app stopped between starting the merge and writing this down. */
  sha?: string
}

/** M1140. What a room's rule was when it accepted: which room, what it was set to, how risky the work was, and the exact change its handover ended on. */
export interface RoomGrant { id: string; name: string; rule: RoomRule; risk: WorkRisk; change: ReviewIdentity }

/** The room's rule as one sentence, the same job `ruleWords` does for a written one. */
export const roomWords = (g: Pick<RoomGrant, 'name' | 'rule'>): string => `${g.name} is set to "${ROOM_RULE_WORDS[g.rule]}", so work that was built, tried and read here lands by itself.`

export interface AcceptRules {
  /** The one switch. False stops every rule, whatever each says. */
  on: boolean
  rules: AcceptRule[]
  /** Newest first. */
  uses: RuleUse[]
}

/** `problem`: the stored rules could not be read, so none is in force. */
export type AcceptRulesRead = AcceptRules & { problem?: string }

export type RuleSaveResult = { ok: true; rule: AcceptRule } | { ok: false; reason: string }

export type RuleConsiderResult =
  | { kind: 'accepted'; use: RuleUse; into: string; sha: string }
  /** No rule is about this change. */
  | { kind: 'none' }
  /** A rule is about it and something is missing; the sentence says what. */
  | { kind: 'waiting'; ruleId: string; reason: string; /** M1140. Its branch no longer starts from the tip of yours, so it has to be brought up to date and checked again. */ behind?: true; /** M1140. A check is still running, which can take longer than anything else here. */ running?: true; /** M1140. The room leaves this one to the person. Nothing is stuck and no block follows, so the room has to show it. */ yours?: true }

/* ── Paths ───────────────────────────────────────────────────────────────── */

/** Not `*.mdx`: it is a page that may also be a program. */
export const DOCUMENTATION_PATHS: readonly string[] = ['*.md', '*.rst', '*.adoc']

/**
 * Names a wildcard never matches: a rule must spell them out. Files agents
 * take instructions from, and files that decide what a check runs. Every name
 * that starts with a dot is in the same group (`.github`, `.claude`,
 * `.npmrc`), which is also what a shell's `*` does.
 *
 * The list is the well-known ones and cannot be all of them: a repository can
 * tell an agent to read any file it likes. The page says "like", not "every".
 */
const NAMED_ONLY = new Set([
  'claude.md', 'claude.local.md', 'agents.md', 'agents.override.md', 'agent.md', 'gemini.md', 'qwen.md', 'warp.md', 'crush.md', 'conventions.md', 'skill.md', 'copilot-instructions.md',
  'package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock', 'bun.lock', 'deno.json', 'tsconfig.json',
  'makefile', 'gnumakefile', 'justfile', 'rakefile', 'gemfile', 'gemfile.lock', 'dockerfile', 'cargo.toml', 'cargo.lock', 'build.rs', 'go.mod', 'go.sum',
  'pyproject.toml', 'setup.py', 'setup.cfg', 'tox.ini', 'pytest.ini', 'conftest.py', 'noxfile.py', 'conf.py', 'requirements.txt'
])
const CONFIG = /\.config\.[cm]?[jt]s$/i
export const namedOnly = (segment: string): boolean => segment.startsWith('.') || CONFIG.test(segment) || NAMED_ONLY.has(segment.toLowerCase())

/** Why a pattern is refused, or null. A refused pattern refuses the rule: dropping one quietly would change what was agreed. */
export function patternRefusal(pattern: string): string | null {
  const p = pattern.trim()
  if (p === '') return 'Name the files this rule is about'
  if (p.length > RULE_TEXT_MAX) return `That is longer than ${RULE_TEXT_MAX} characters`
  if (/[\u0000-\u001f\u007f]/.test(p)) return 'A path holds no control characters'
  if (p.startsWith('/') || p.startsWith('~') || /^[A-Za-z]:/.test(p)) return `${p} is outside the repository. Write it from the repository's own folder, like docs/`
  if (/[\\{}[\]!]/.test(p)) return `${p} uses a mark this rule does not read. Only * and ? stand for other letters`
  const segs = p.replace(/\/$/, '').split('/')
  if (segs.some((s) => s === '' || s === '.' || s === '..')) return `${p} is not a path inside the repository`
  if (segs.every((s) => /^[*?.]+$/.test(s))) return `${p} is every file. A rule names which files it is about`
  return null
}

/** One segment against one pattern segment: `*` any run, `?` one character. The two-pointer walk, so no pattern is slow. */
function segmentMatches(pattern: string, text: string): boolean {
  if (namedOnly(text)) return pattern === text
  let p = 0, t = 0, star = -1, mark = 0
  while (t < text.length) {
    if (pattern[p] === '*') { star = p; p += 1; mark = t }
    else if (p < pattern.length && (pattern[p] === '?' || pattern[p] === text[t])) { p += 1; t += 1 }
    else if (star !== -1) { p = star + 1; mark += 1; t = mark }
    else return false
  }
  while (pattern[p] === '*') p += 1
  return p === pattern.length
}

/**
 * `docs/` is everything under that folder, `*.md` is that name in any folder,
 * and anything else with a slash is read from the repository's top. `**`
 * stands for any number of folders.
 */
export function pathMatches(pattern: string, path: string): boolean {
  const p = pattern.trim()
  let segs = p.replace(/\/$/, '').split('/')
  if (p.endsWith('/')) segs = [...segs, '**', '*']
  else if (segs.length === 1) segs = ['**', ...segs]
  const parts = path.split('/')
  if (parts.some((s) => s === '' || s === '.' || s === '..')) return false
  // reach[j]: the pattern so far can stand at part j.
  let reach = new Array<boolean>(parts.length + 1).fill(false)
  reach[0] = true
  for (const seg of segs) {
    const next = new Array<boolean>(parts.length + 1).fill(false)
    for (let j = 0; j <= parts.length; j += 1) {
      if (seg === '**') next[j] = reach[j] === true || (j > 0 && next[j - 1] === true && !namedOnly(parts[j - 1] as string))
      else next[j] = j > 0 && reach[j - 1] === true && segmentMatches(seg, parts[j - 1] as string)
    }
    reach = next
  }
  return reach[parts.length] === true
}

/* ── The words ───────────────────────────────────────────────────────────── */

const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)

/** The rule, as one sentence. The only author of it: the editor, the list, a use and the page all show this. */
export function ruleWords(r: Pick<AcceptRule, 'label' | 'paths' | 'checks' | 'into'>): string {
  const what = r.label === 'documentation' ? 'Documentation changes' : `Changes to ${listed(r.paths)}`
  return `${what} may merge into ${r.into} when ${listed(r.checks)} ${r.checks.length === 1 ? 'passes' : 'pass'}.`
}

/* ── Reading one ─────────────────────────────────────────────────────────── */

const words = (raw: unknown, max: number): string[] | null => {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > max) return null
  const out: string[] = []
  for (const x of raw) {
    if (typeof x !== 'string' || x.trim() === '' || x.trim().length > RULE_TEXT_MAX || /[\u0000-\u001f\u007f]/.test(x)) return null
    if (!out.includes(x.trim())) out.push(x.trim())
  }
  return out
}

/** Why this draft is not a rule, or the fields of one. */
export function readDraft(raw: unknown): { ok: true; draft: AcceptRuleDraft; label?: 'documentation' } | { ok: false; reason: string } {
  if (!isRecord(raw)) return { ok: false, reason: 'That is not a rule' }
  if (typeof raw.root !== 'string' || !raw.root.startsWith('/')) return { ok: false, reason: 'Choose the repository this rule is for' }
  if (typeof raw.into !== 'string' || raw.into.trim() === '' || raw.into.trim() === 'HEAD' || /[\s\u0000-\u001f\u007f]/.test(raw.into.trim())) return { ok: false, reason: 'Name the branch it may merge into' }
  if (!Array.isArray(raw.paths) || raw.paths.length === 0) return { ok: false, reason: 'Name the files this rule is about' }
  for (const p of raw.paths) {
    const why = typeof p === 'string' ? patternRefusal(p) : 'A path is text'
    if (why !== null) return { ok: false, reason: why }
  }
  const paths = words(raw.paths, RULE_PATHS_MAX)
  if (paths === null) return { ok: false, reason: `A rule names at most ${RULE_PATHS_MAX} paths` }
  if (!Array.isArray(raw.checks) || raw.checks.length === 0) return { ok: false, reason: 'Name the check that has to pass, like npm test' }
  const checks = words(raw.checks, RULE_CHECKS_MAX)
  if (checks === null) return { ok: false, reason: `A rule names one to ${RULE_CHECKS_MAX} checks, each one line` }
  const docs = paths.length === DOCUMENTATION_PATHS.length && DOCUMENTATION_PATHS.every((p) => paths.includes(p))
  return { ok: true, draft: { root: raw.root, into: raw.into.trim(), paths, checks }, ...(docs ? { label: 'documentation' as const } : {}) }
}

/**
 * One stored rule, or null. Never field by field: dropping a malformed path
 * or check would leave a different rule from the one the person wrote. The
 * label is worked out again from the paths, so a stored one cannot say
 * "Documentation" over other files.
 */
export function parseRule(raw: unknown): AcceptRule | null {
  if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id === '' || typeof raw.createdAt !== 'number') return null
  const read = readDraft(raw)
  if (!read.ok) return null
  // Anything but absent is a pause: a mangled flag must not start a rule.
  return { id: raw.id, ...read.draft, ...(read.label === undefined ? {} : { label: read.label }), ...(raw.paused === undefined || raw.paused === false ? {} : { paused: true as const }), createdAt: raw.createdAt }
}

export function parseUse(raw: unknown): RuleUse | null {
  if (!isRecord(raw) || !isRecord(raw.receipt) || !Array.isArray(raw.files)) return null
  for (const k of ['id', 'ruleId', 'words', 'itemId', 'title', 'root', 'into'] as const) if (typeof raw[k] !== 'string') return null
  if (typeof raw.at !== 'number' || (raw.sha !== undefined && typeof raw.sha !== 'string')) return null
  const { room, ...use } = raw
  const grant = parseGrant(room)
  return { ...use, ...(grant === undefined ? {} : { room: grant }) } as unknown as RuleUse
}

/** A grant that cannot be read costs the use its room, never the record of the merge. */
function parseGrant(raw: unknown): RoomGrant | undefined {
  if (!isRecord(raw) || typeof raw.id !== 'string' || typeof raw.name !== 'string') return undefined
  const change = parseReviewIdentity(raw.change)
  if (change === undefined || !(raw.rule === 'ask-risky' || raw.rule === 'go') || !['low', 'medium', 'high', 'unknown'].includes(raw.risk as string)) return undefined
  return { id: raw.id, name: raw.name, rule: raw.rule, risk: raw.risk as WorkRisk, change }
}

export const NO_RULES: AcceptRules = { on: true, rules: [], uses: [] }

/** The stored file, or null when it is not one this version reads. Null means no rule is in force. */
export function parseAcceptRules(raw: unknown): AcceptRules | null {
  if (!isRecord(raw) || raw.v !== 1 || typeof raw.on !== 'boolean' || !Array.isArray(raw.rules) || !Array.isArray(raw.uses)) return null
  return {
    on: raw.on,
    rules: raw.rules.map(parseRule).filter((r): r is AcceptRule => r !== null).slice(0, RULES_MAX),
    uses: raw.uses.map(parseUse).filter((u): u is RuleUse => u !== null).slice(0, RULE_USES_MAX)
  }
}

/** The rule behind an accepted task, when a rule accepted it. Matched on the merge itself, not only the task. */
export function useOf(uses: readonly RuleUse[], item: { id: string; merged?: { sha: string } }): RuleUse | undefined {
  return item.merged === undefined ? undefined : uses.find((u) => u.itemId === item.id && u.sha !== undefined && u.sha === item.merged?.sha)
}

/**
 * Whether a run of `ran` is a run of the rule's `check`. Run checks joins a
 * repository's checks with `&&` into one command; when the whole passed each
 * part did. Only plain parts are taken apart: with any other mark of the
 * shell's in the line, a line break included, a part may be a word in a quote or a failure ignored.
 */
export function runCovers(ran: string, check: string): boolean {
  const line = ran.trim()
  if (line === check) return true
  const parts = line.split(' && ').map((p) => p.trim())
  return parts.length > 1 && !/[&|;<>$`(){}"'\\#!~\n\r]/.test(parts.join(' ')) && parts.includes(check)
}

/* ── The judge ───────────────────────────────────────────────────────────── */

/** One path the change touches, with git's file modes on each side (`000000` for a side that is not there). */
export interface ChangedPath { path: string; from: string; to: string; /** M1140. The content it ends with, by git's name. Absent for a file git does not track yet. */ blob?: string }

/** A run THIS APP started, in the lane's own folder, and what it says about the content there now. */
export interface RuleRun {
  command: string
  at: number
  state: 'passed' | 'failed' | 'running' | 'stale' | 'unknown'
  /** No file of the change was touched after it started. */
  steady: boolean
}

export interface RuleFacts {
  on: boolean
  receipt: Receipt
  /** The content of the lane as main reads it now. Undefined when it could not be read. */
  now: ReviewIdentity | undefined
  root: string
  /** The branch the main tree has checked out; null when it is on none. */
  into: string | null
  /** The task's branch starts from the tip of `into`, so what was checked is what the merge will be. */
  onTip: boolean
  /** Every path on both sides of the change. Null when it could not be listed. */
  files: readonly ChangedPath[] | null
  runs: readonly RuleRun[]
  /** Anything else that stops every rule, as a sentence: an agent at work, a shared folder, an open request. */
  stop: string | null
}

export type RuleVerdict =
  | { kind: 'accept' }
  /** Not about this change, or not in force. Nothing to tell the person. */
  | { kind: 'not-this' }
  | { kind: 'stop'; reason: string; /** M1140. The branch moved on, and that is the reason. */ behind?: true; /** M1140. A check has not ended yet, and that is the reason. */ running?: true }

const REGULAR = new Set(['000000', '100644', '100755'])
const stop = (reason: string): RuleVerdict => ({ kind: 'stop', reason })

/** Whether `rule` accepts this change. Every reason is a sentence the page can show. */
export function judgeRule(rule: AcceptRule, f: RuleFacts): RuleVerdict {
  if (!f.on || rule.paused === true) return { kind: 'not-this' }
  if (rule.root !== f.root || rule.paths.length === 0 || rule.checks.length === 0) return { kind: 'not-this' }
  if (f.files === null) return stop('the list of changed files could not be read')
  if (f.files.length === 0) return { kind: 'not-this' }
  const covered = (p: string): boolean => rule.paths.some((pattern) => pathMatches(pattern, p))
  const outside = f.files.filter((c) => !covered(c.path))
  if (outside.length === f.files.length) return { kind: 'not-this' }
  if (outside.length > 0) return stop(`it also changes ${outside[0]?.path}${outside.length > 1 ? ` and ${outside.length - 1} more` : ''}, which the rule does not name`)
  return judgeChange(rule, f, f.files)
}

/**
 * M1140. Whether a room's rule may land this change. The room has no paths and
 * names no branch: what it may take is decided by its handover
 * (`ruleAccepts`), and it lands where Accept would, on the branch that is
 * checked out. Everything else a written rule has to hold, it has to hold too.
 */
export function judgeRoom(room: { checks: readonly string[]; into: string; change: ReviewIdentity }, f: RuleFacts): RuleVerdict {
  if (!f.on) return { kind: 'not-this' }
  if (f.files === null) return stop('the list of changed files could not be read')
  if (f.files.length === 0) return stop('there is no change in its folder')
  if (room.checks.length === 0) return stop('the task names no check, so nothing can show it holds')
  // The one its handover ended on: what was tried and read, not what the receipt says was.
  if (!sameReviewIdentity(f.now, room.change)) return stop('it changed after it was read')
  return judgeChange(room, f, f.files)
}

/** The half of the judging that is about the change itself, whoever wrote the rule. */
function judgeChange(rule: { into: string; checks: readonly string[] }, f: RuleFacts, files: readonly ChangedPath[]): RuleVerdict {
  if (f.into === null) return stop('your repository is not on a branch')
  if (f.into !== rule.into) return stop(`your repository has ${f.into} checked out, and the rule is for ${rule.into}`)
  const r = f.receipt
  if (r.v !== 1) return stop('the receipt is not one this version reads')
  if (r.verdict === 'accepted') return { kind: 'not-this' }
  if (r.verdict === 'working') return stop('an agent is still changing it')
  if (f.stop !== null) return stop(f.stop)
  if (r.changed === null || r.change === undefined) return stop('git could not say exactly what the change is')
  if (r.changed.shared === true) return stop('another agent worked in the same folder')
  if (!sameReviewIdentity(f.now, r.change)) return stop('the files changed after the receipt was made')
  if (!f.onTip) return { kind: 'stop', reason: `${rule.into} has moved on since this task started, so nothing has checked the two together`, behind: true }

  // A link or a nested repository is not the text file its name says it is,
  // and a file that becomes a program is a different kind of change.
  const odd = files.find((c) => !REGULAR.has(c.from) || !REGULAR.has(c.to) || (c.to === '100755' && c.from !== '100755'))
  if (odd !== undefined) return stop(`${odd.path} is a link, a nested repository or a new program, which a rule never accepts`)

  const unmet = r.asked.criteria.filter((c) => c.met !== true)
  if (unmet.length > 0) return stop(`"${unmet[0]?.text}" is not confirmed yet`)
  const failed = r.checks.find((c) => c.outcome === 'failed')
  if (failed !== undefined) return stop(`${failed.command} failed`)
  const inFlight = r.checks.find((c) => c.outcome === 'running')
  if (inFlight !== undefined) return { kind: 'stop', reason: `${inFlight.command} is still running`, running: true }
  const brokeBefore = r.checks.find((c) => c.outcome === 'stale' && c.exitCode !== 0)
  if (brokeBefore !== undefined) return stop(`${brokeBefore.command} failed on an earlier version and has not run again`)
  // The receipt's own word last, so a reason above it is the clearer one. Only
  // the person's reading may be missing: that is what the rule stands in for.
  const open = r.unproven.filter((u) => u !== 'not reviewed')
  if (open.length > 0) return stop(open[0] as string)
  if (r.verdict !== 'ready' && r.verdict !== 'proven') return stop('it is not proven yet')

  for (const command of rule.checks) {
    // The newest run decides, whatever an earlier one said.
    const run = f.runs.filter((x) => x.command === command).sort((a, b) => b.at - a.at)[0]
    if (run === undefined) return stop(`${command} has not been run on it with Run checks since the app opened. A run in a terminal does not count`)
    if (run.state === 'running') return { kind: 'stop', reason: `${command} is still running`, running: true }
    if (run.state === 'failed') return stop(`${command} failed`)
    if (run.state === 'stale') return stop(`${command} ran on an earlier version`)
    if (run.state !== 'passed') return stop(`${command} ended with no clear result`)
    if (!run.steady) return stop(`files changed while ${command} was running. Run it again`)
  }
  return { kind: 'accept' }
}
