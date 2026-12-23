import { randomUUID } from 'node:crypto'
import { lstat } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { judgeRoom, judgeRule, roomWords, ruleWords, runCovers, type AcceptRulesRead, type ChangedPath, type RuleConsiderResult, type RuleFacts, type RuleRun, type RuleSaveResult, type RuleUse, type RuleVerdict } from '../shared/accept-rules'
import { openComments, proposedComments, unmetCriteria } from '../shared/review-comments'
import { sameReviewIdentity, type ReviewIdentity } from '../shared/review-identity'
import type { LaneMergeRequest, LaneMergeResult } from '../shared/lane-merge'
import type { Receipt } from '../shared/receipt'
import { ROOM_TEXT_MAX, answerWork, ruleAccepts, type AgentRequest, type Room } from '../shared/rooms'
import { roomText } from '../shared/rooms/text'
import { deciding, roomCompany, roomRequests } from './room-work'
import type { ReviewCommitRequest, ReviewCommitResult } from '../shared/review'
import type { TranscriptTurn } from '../shared/transcript'
import type { PersistedWorkItem } from '../shared/work-items'
import { buildUntrackedArgs, parseNulList } from './git-args'
import type { AcceptRulesStore } from './accept-rules-store'
import type { GitRunner } from './review-engine'
import type { WatchRecord, WatchState } from './watch-runner'
import { contentTree } from './proof-git'

/**
 * M961. A RULE ACCEPTS — the main-process half. The judge (`shared/accept-rules.ts`)
 * decides; this reads the facts, and lands through the doors Decisions uses
 * (`useDecisionAccept.ts`): the identity asked again, `review:commit` with
 * `expect`, `lane:merge` with `expectHead`. It has no push and no pull request.
 *
 * The renderer says which task looks ready and hands over its receipt. Main
 * takes its word for nothing it can read itself:
 *
 * - the change is read again, from git, on both sides of a rename;
 * - only runs MAIN started count as the rule's checks, each is compared with the
 *   content there now, and no file of the change may be newer than its start;
 * - the task as last saved must have no open comment and no unmet criterion,
 *   whatever the receipt said when it was made;
 * - no agent in the lane is working, and no other panel ran there.
 *
 * Then it is all asked AGAIN after the commit, over the commit itself, because
 * a commit hook can take half a minute and may rewrite files: the tree that
 * was judged must be the tree of the commit. The last look, at the rule and at
 * the branch, happens inside the merge queue, right before git runs.
 *
 * M1140. A ROOM'S RULE lands through here too, asked for by name (`room`).
 * What main proves here for itself: the change, the runs it watched on it, the
 * tip of the branch, and what the panels named in the record ran, from its own
 * transcripts. What it does NOT prove: the room, its rule and the handover are
 * the WINDOW's word, kept in the layout the window saves, so "it was tried and
 * read" and who belongs in the lane are only as good as the window. That gives
 * the window nothing new, since Accept merges at its word too. Two things differ
 * from a written rule: the room's own agents may have been in the lane (one
 * built it, one tried to break it, one read it), and a merge commit in the lane
 * is no reason to stop, because bringing the branch up to date is how the
 * second of two pieces gets checked against the first.
 */
export interface AcceptRulesDeps {
  book: AcceptRulesStore
  run: GitRunner
  commonRootOf: (path: string) => Promise<string>
  identityOf: (root: string, base: string) => Promise<ReviewIdentity | undefined>
  commit: (req: ReviewCommitRequest) => Promise<ReviewCommitResult>
  /** Accept's own merger, in its queue. `guard` runs when its turn comes; a sentence from it stops the merge. */
  merge: (req: LaneMergeRequest, guard?: () => Promise<string | null>) => Promise<LaneMergeResult>
  /** The task as last saved, and its lane from the worktree record. */
  taskOf: (itemId: string) => { item: PersistedWorkItem; lane: string } | undefined
  /** The runs main itself started. */
  watchers: () => { record: WatchRecord; state: WatchState }[]
  /** A sentence when an agent in this folder is mid-turn, waiting, or not alone there. `also`: panels that belong there beside the task's own. */
  occupied: (lane: string, item: PersistedWorkItem, also: readonly string[]) => string | null
  /** M1140. The room whose plan holds this task, as last saved. Undefined when there is none, or the One zoom window is off. */
  roomOf?: (itemId: string) => Room | undefined
  /** What a panel's agent said and did, as main recorded it. Null when some of it cannot be read. */
  turnsOf?: (panelId: string) => readonly TranscriptTurn[] | null
  now?: () => number
}

export interface AcceptRuleDoors {
  read(): AcceptRulesRead
  save(raw: unknown): Promise<RuleSaveResult>
  remove(id: string): boolean
  pause(id: string, paused: boolean): boolean
  setOn(on: boolean): void
  /** `room`: ask the room's own rule, and no written one. */
  consider(req: RuleConsiderRequest): Promise<RuleConsiderResult>
}

export interface RuleConsiderRequest { itemId: string; receipt: Receipt; room?: true }

/** What may land this change: a rule somebody wrote, or a room's. One shape, so there is one way in. */
interface Grant {
  id: string
  words: string
  into: string
  checks: readonly string[]
  room?: RuleUse['room']
  /** Panels that belong in the lane beside the task's own. */
  also: readonly string[]
  judge: (f: RuleFacts) => RuleVerdict
  /** Read again: a sentence when it no longer stands exactly as it was judged. */
  gone: () => string | null
}

/** A file's time comes from a coarser clock than `Date.now()`, a few milliseconds behind it. */
const CLOCK_SLACK_MS = 50
/** Past this a lane is not the small change a rule is about. */
const COMMITS_MAX = 200

const real = (p: string): string => { try { return realpathSync.native(p) } catch { return p } }

/**
 * Every path of the change, with both modes. `--no-renames` is what covers a
 * rename on BOTH sides: it reads as one file gone and another arrived, so
 * neither name can hide behind the other. `to` absent compares the files on
 * disk, untracked ones included.
 */
export async function changedPaths(run: GitRunner, root: string, base: string, to?: string): Promise<ChangedPath[] | null> {
  const diff = await run(['-C', root, 'diff', '--raw', '-z', '--no-renames', '--no-abbrev', '--no-ext-diff', '--ignore-submodules=none', base, ...(to === undefined ? [] : [to]), '--'])
  if (!diff.ok) return null
  const out: ChangedPath[] = []
  const parts = diff.stdout.split('\0')
  for (let i = 0; i + 1 < parts.length; i += 2) {
    const m = /^:(\d{6}) (\d{6}) [0-9a-f]+ ([0-9a-f]+) [A-Z]\d*$/.exec(parts[i] as string)
    const path = parts[i + 1] as string
    if (m === null || path === '') return null
    out.push({ path, from: m[1] as string, to: m[2] as string, blob: m[3] as string })
  }
  if (to === undefined) {
    const untracked = await run(buildUntrackedArgs(root))
    if (!untracked.ok) return null
    for (const path of parseNulList(untracked.stdout)) {
      const st = await lstat(join(root, path)).catch(() => null)
      if (st === null) return null
      out.push({ path, from: '000000', to: st.isSymbolicLink() ? '120000' : !st.isFile() ? '160000' : (st.mode & 0o111) !== 0 ? '100755' : '100644' })
    }
  }
  // A name git could not hand over as text is a name no rule can be about.
  return out.some((c) => c.path.includes('\ufffd')) ? null : out
}

/** The branch checked out, by its full name: the short one changes when a tag is called the same. Null on none. */
async function branchOf(run: GitRunner, root: string): Promise<string | null> {
  const r = await run(['-C', root, 'symbolic-ref', '-q', 'HEAD'])
  const m = /^refs\/heads\/(.+)$/.exec(r.ok ? r.stdout.trim() : '')
  return m === null ? null : (m[1] as string)
}

export function createAcceptRules(deps: AcceptRulesDeps): AcceptRuleDoors {
  const now = deps.now ?? Date.now
  const line = async (root: string, ...args: string[]): Promise<string | null> => {
    const r = await deps.run(['-C', root, ...args])
    return r.ok && r.stdout.trim() !== '' ? r.stdout.trim() : null
  }

  /** What the saved task itself says, read as late as each call. */
  const taskStop = (itemId: string, lane: string, also: readonly string[]): string | null => {
    const t = deps.taskOf(itemId)
    if (t === undefined || real(t.lane) !== lane) return 'the task or its lane is not saved yet'
    const { item } = t
    if (item.merged !== undefined) return 'it is already accepted'
    if (item.state === 'done') return 'you already marked it done'
    if (item.pr !== undefined) return 'a pull request is open for it'
    if (item.plan?.run !== undefined && item.plan.run.doneAt === undefined) return 'its team has not finished'
    if (openComments(item.comments).length > 0) return 'a comment is still open'
    if (proposedComments(item.comments).length > 0) return 'a reviewer\'s comment has not been read'
    const unmet = unmetCriteria(item.criteria, item.criteriaMet)
    if (unmet.length > 0) return `"${unmet[0]}" is not confirmed yet`
    return deps.occupied(lane, item, also)
  }

  /**
   * When the lane's files were last touched. A check that writes a file, or an
   * agent that saves one while it runs, would otherwise pass over content that
   * is not what merges. EVERY tracked file, not only the changed ones: a file
   * edited for the check and put back before it ends is not in the change at
   * all. The change time, because reading the content at the start takes as
   * long as the first write does. That read (`began`) is what covers a file
   * that is gone, together with the time of the
   * nearest folder still there: a file has none of its own once it is deleted.
   */
  const touchedAt = async (lane: string, files: readonly ChangedPath[]): Promise<number> => {
    const tracked = await deps.run(['-C', lane, 'ls-files', '-z'])
    if (!tracked.ok) return Number.MAX_SAFE_INTEGER
    const paths = [...new Set([...parseNulList(tracked.stdout), ...files.map((f) => f.path)])]
    const timeOf = async (p: string): Promise<number> => {
      for (let at = join(lane, p); at.length >= lane.length; at = dirname(at)) {
        const st = await lstat(at).catch(() => null)
        if (st !== null) return st.ctimeMs
      }
      return Number.MAX_SAFE_INTEGER
    }
    let last = 0
    for (let i = 0; i < paths.length; i += 256) {
      const times = await Promise.all(paths.slice(i, i + 256).map(timeOf))
      for (const t of times) last = Math.max(last, t)
    }
    return last
  }

  const runsFor = (lane: string, checks: readonly string[]): { commands: string[]; id: string; state: WatchState }[] =>
    deps.watchers().flatMap(({ record, state }) => {
      // What it RAN. The record may name a command it has not run yet.
      const ran = state.ran
      if (ran === undefined || real(ran.cwd) !== lane) return []
      const line = ran.command === '/bin/sh' && ran.args.length === 2 && ran.args[0] === '-c' ? (ran.args[1] as string) : [ran.command, ...ran.args].join(' ')
      const commands = checks.filter((c) => runCovers(line, c.trim().split(/\s+/).join(' ')) || line === c.trim())
      return commands.length === 0 ? [] : [{ commands, id: record.id, state }]
    })
  /** Changes when any of the rule's checks starts, ends or is asked for again. */
  const runsMark = (lane: string, checks: readonly string[]): string =>
    JSON.stringify(runsFor(lane, checks).map((r) => [r.id, r.state.startedAt, r.state.endedAt, r.state.pending, r.state.status]))

  const runsOf = async (lane: string, checks: readonly string[], touched: number): Promise<RuleRun[]> => {
    const out: RuleRun[] = []
    const seen = new Map<string, Promise<ReviewIdentity | undefined>>()
    for (const { commands, state } of runsFor(lane, checks)) {
      const at = state.startedAt ?? 0
      const steady = state.startedAt !== undefined && touched + CLOCK_SLACK_MS < state.startedAt && sameReviewIdentity(state.began, state.tested)
      const add = (s: RuleRun['state'], when = at): void => { for (const command of commands) out.push({ command, at: when, state: s, steady }) }
      if (state.status === 'running' || state.pending) { add('running', Number.MAX_SAFE_INTEGER); continue }
      const tested = state.tested
      if (tested === undefined) { add('unknown'); continue }
      if (!seen.has(tested.base)) seen.set(tested.base, deps.identityOf(lane, tested.base))
      const here = await seen.get(tested.base)
      add(here === undefined ? 'unknown' : !sameReviewIdentity(here, tested) ? 'stale' : state.status === 'passed' && state.exitCode === 0 ? 'passed' : 'failed')
    }
    return out
  }

  /**
   * Every path the lane's own commits touch, on the way as well as at the end:
   * a file added in one commit and removed in the next is not in the change,
   * and still lands in the branch's history. Null when that cannot be said,
   * which for a written rule a merge commit in the lane is. With `merges`, one
   * counts for what it holds that neither side had.
   */
  const pathsOnTheWay = async (lane: string, from: string, to: string, merges: boolean): Promise<ChangedPath[] | null> => {
    const log = await deps.run(['-C', lane, 'rev-list', '--parents', `${from}..${to}`])
    if (!log.ok) return null
    const commits = log.stdout.split('\n').filter((l) => l !== '').map((l) => l.split(' '))
    if (commits.length > COMMITS_MAX || commits.some((c) => c.length < 2 || (c.length > 2 && !merges))) return null
    const out: ChangedPath[] = []
    for (const [sha, ...parents] of commits as [string, ...string[]][]) {
      const sides: ChangedPath[][] = []
      for (const parent of parents) {
        const files = await changedPaths(deps.run, lane, parent, sha)
        if (files === null) return null
        sides.push(files)
      }
      out.push(...(sides[0] ?? []).filter((f) => sides.every((s) => s.some((o) => o.path === f.path))))
    }
    return out
  }

  /** The merge of `head` into `into` at `tip`, if git made it. Its parents say so, whatever git's exit did: a slow hook after the merge reads as a failure. */
  const landing = async (root: string, into: string, tip: string, head: string): Promise<string | undefined> => {
    const log = await deps.run(['-C', root, 'rev-list', '--merges', '--parents', `${tip}..refs/heads/${into}`])
    return !log.ok ? undefined : log.stdout.split('\n').map((l) => l.split(' ')).find((l) => l.length === 3 && l[1] === tip && l[2] === head)?.[0]
  }

  /** Uses that were cut short: the app quit, or git was stopped, between the record and its commit. */
  const settle = async (): Promise<void> => {
    for (const u of deps.book.read().uses) {
      if (u.sha !== undefined || u.tip === undefined || u.head === undefined) continue
      const sha = await landing(u.root, u.into, u.tip, u.head)
      if (sha !== undefined) deps.book.finish(u.id, sha)
    }
  }

  /** A commit git refused, by what was refused. The same files are not offered to the same hook every minute. */
  const refusals = new Map<string, { key: string; reason: string }>()

  /** The written rules in force for this repository. */
  const writtenGrants = (root: string): Grant[] => {
    const book = deps.book.read()
    return (book.on ? book.rules : []).filter((r) => r.paused !== true && r.root === root).map((rule) => ({
      id: rule.id, words: ruleWords(rule), into: rule.into, checks: rule.checks, also: [], judge: (f) => judgeRule(rule, f),
      gone: () => {
        const now = deps.book.read()
        const same = now.on ? now.rules.find((r) => r.id === rule.id) : undefined
        return same !== undefined && JSON.stringify(same) === JSON.stringify(rule) ? null : 'the rule was changed or turned off'
      }
    }))
  }

  /**
   * This app's own commit, made on the way to a merge that then did not happen.
   * A new file counts as another change once git tracks it, though no byte of it
   * moved, so without this the next try would say an agent had edited it. Kept
   * only when the commit held exactly the tree that was judged.
   */
  const committed = new Map<string, { from: ReviewIdentity; to: ReviewIdentity }>()

  /** The room's rule about this task, a sentence when it leaves the task to the person, or null when it is not its turn. */
  const roomGrant = (itemId: string, into: string | null): Grant | { id: string; reason: string; yours?: true } | null => {
    const room = deps.roomOf?.(itemId)
    if (room === undefined || room.rule === 'ask') return null
    const id = `room:${room.id}`
    // The one switch stops this too, and so does a book nobody can read or write. Said, because the room does not know of either.
    const book = deps.book.read()
    const item = deps.taskOf(itemId)?.item
    const never = book.problem !== undefined ? 'the file with your rules could not be read' : !book.on ? 'rules are switched off in Settings' : item === undefined ? 'it has no folder of its own' : null
    if (never !== null || item === undefined) return deciding(room, itemId) ? { id, reason: never ?? '' } : null
    const events = room.handovers.find((h) => h.itemId === itemId)?.events ?? []
    const also = roomCompany(events)
    const requests: AgentRequest[] | null = roomRequests(events, item, deps.turnsOf ?? (() => null))
    const answer = ruleAccepts(room, itemId, requests)
    // Before the last step there is nothing to say: the room itself shows where the work is.
    if (!answer.ok) return deciding(room, itemId) ? { id, reason: answer.reason, ...(answerWork(room.rule, requests).who === 'you' ? { yours: true as const } : {}) } : null
    if (into === null) return { id, reason: 'your repository is not on a branch' }
    // The record keeps a check with anything like a secret in it scrubbed, and nobody can run that: the task has it whole.
    const own = item.checks ?? [], scrubbed = new Set(own.map((c) => roomText(c, ROOM_TEXT_MAX)))
    const checks = [...new Set([...own, ...events.flatMap((e) => (e.kind === 'held' ? e.required.filter((r) => !scrubbed.has(r)) : []))].map((c) => c.trim()).filter((c) => c !== ''))]
    const grant = { id: room.id, name: room.name, ...answer.value }
    const stands = JSON.stringify([grant, checks])
    return {
      id, words: roomWords(grant), into, checks, also, room: grant,
      judge: (f) => {
        const ours = committed.get(itemId)
        return judgeRoom({ checks, into, change: ours !== undefined && sameReviewIdentity(ours.from, grant.change) && sameReviewIdentity(ours.to, f.now) ? ours.to : grant.change }, f)
      },
      gone: () => {
        const now = roomGrant(itemId, into)
        return now !== null && 'judge' in now && JSON.stringify([now.room, now.checks]) === stands ? null : 'the room or its rule changed'
      }
    }
  }

  const consider = async ({ itemId, receipt, room: byRoom }: RuleConsiderRequest): Promise<RuleConsiderResult> => {
    if (receipt.itemId !== itemId) return { kind: 'none' }
    const book = deps.book.read()
    if (byRoom !== true && (!book.on || !book.rules.some((r) => r.paused !== true))) return { kind: 'none' }
    const task = deps.taskOf(itemId)
    if (task?.item.merged !== undefined) return { kind: 'none' }
    // A room does not ask about work its rule answers for, so for a room every way out of here is said.
    const leave = (own: ReturnType<typeof roomGrant>, reason: string): RuleConsiderResult => (own === null ? { kind: 'none' } : { kind: 'waiting', ruleId: own.id, reason })
    if (task === undefined) return leave(byRoom === true ? roomGrant(itemId, null) : null, 'it has no folder of its own')
    const lane = real(task.lane)
    const root = real(await deps.commonRootOf(lane))
    const branch = root === lane ? null : await branchOf(deps.run, root)
    const own = byRoom === true ? roomGrant(itemId, branch) : null
    if (root === lane) return leave(own, 'it has no folder of its own')
    if (own !== null && !('judge' in own)) return { kind: 'waiting', ruleId: own.id, reason: own.reason, ...(own.yours === true ? { yours: true as const } : {}) }
    const mine = byRoom !== true ? writtenGrants(root) : own === null ? [] : [own]
    if (mine.length === 0) return { kind: 'none' }

    const tip = await line(root, 'rev-parse', 'HEAD')
    const fork = tip === null ? null : await line(lane, 'merge-base', 'HEAD', tip)
    if (tip === null || fork === null) return leave(own, 'git could not compare it with your branch')
    // THE TREE FIRST, the identity after it: if the files move in between, the
    // identity is the one that no longer matches the receipt.
    const ends = await changedPaths(deps.run, lane, fork)
    const files = await about(ends, lane, fork, 'HEAD', byRoom === true)
    const midway = (await line(lane, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) !== null
    const tree = await contentTree(deps.run, lane)
    const stray = byRoom === true ? await strayOf(ends, files, lane, 'HEAD', tip) : null
    const touched = files === null ? Number.MAX_SAFE_INTEGER : await touchedAt(lane, files)
    const facts = async (grant: Grant): Promise<RuleFacts> => ({
      on: true, receipt, root, files, into: branch,
      onTip: fork === tip && receipt.change?.base === tip,
      runs: await runsOf(lane, grant.checks, touched),
      now: receipt.change === undefined ? undefined : await deps.identityOf(lane, receipt.change.base),
      stop: tree.kind === 'failed' ? 'the lane could not be read' : midway ? 'a merge is half done in its folder' : stray ?? taskStop(itemId, lane, grant.also)
    })
    let waiting: RuleConsiderResult = { kind: 'none' }
    for (const grant of mine) {
      const mark = runsMark(lane, grant.checks)
      const judged = await facts(grant)
      const v = grant.judge(judged)
      if (v.kind === 'stop' && waiting.kind === 'none') waiting = { kind: 'waiting', ruleId: grant.id, reason: v.reason, ...(v.behind === true && fork !== tip ? { behind: true as const } : {}), ...(v.running === true ? { running: true as const } : {}) }
      if (v.kind === 'accept' && tree.kind === 'ok') return land(grant, judged, { itemId, lane, root, tip, mark, tree: tree.tree, title: task.item.title })
    }
    return waiting
  }

  /** The paths a grant is judged on: where the change ends, and everything its own commits touched on the way. */
  const about = async (ends: ChangedPath[] | null, lane: string, from: string, to: string, merges: boolean): Promise<ChangedPath[] | null> => {
    // No change at the end is no change, whatever happened on the way.
    if (ends === null || ends.length === 0) return ends
    const way = await pathsOnTheWay(lane, from, to, merges)
    return way === null ? null : [...ends, ...way]
  }

  const listingOf = async (lane: string, commit: string): Promise<string | undefined> => {
    const r = await deps.run(['-C', lane, 'ls-tree', '-r', '-z', '--full-tree', commit])
    return r.ok ? r.stdout : undefined
  }

  /**
   * A NEW file that came and went on the way, or null. A room's rule names no
   * files, so nobody was asked about it, and it is in the branch's history all
   * the same. Not one that is only called something else now, and not an edit
   * to a file your branch has, put back later: work that goes round does that,
   * and only rewriting history would clear it. What such an edit held is not
   * looked at, and neither is a line that came and went in a file that stayed.
   *
   * `end` is a commit: the tree of a folder with uncommitted work is in no
   * store git can list. What only that work takes away is seen in the second
   * look, once it is committed and before anything is merged.
   */
  const strayOf = async (ends: readonly ChangedPath[] | null, all: readonly ChangedPath[] | null, lane: string, end: string, tip: string): Promise<string | null> => {
    const kept = new Set((ends ?? []).map((f) => f.path))
    const passing = (all ?? []).filter((f) => f.to !== '000000' && !kept.has(f.path))
    if (passing.length === 0) return null
    const [there, here] = await Promise.all([listingOf(lane, tip), listingOf(lane, end)])
    if (there === undefined || here === undefined) return 'what its commits hold could not be read'
    const listed = (out: string): string[] => out.split('\0').filter((l) => l !== '')
    const yours = new Set(listed(there).map((l) => l.slice(l.indexOf('\t') + 1)))
    const contents = new Set(listed(here).map((l) => l.slice(0, l.indexOf('\t')).split(' ')[2] ?? ''))
    const stray = passing.find((f) => !yours.has(f.path) && !contents.has(f.blob ?? ''))
    return stray === undefined ? null : `one of its commits holds ${stray.path}, which is not in the change that was read`
  }

  const land = async (rule: Grant, judged: RuleFacts, at: { itemId: string; lane: string; root: string; tip: string; mark: string; tree: string; title: string }): Promise<RuleConsiderResult> => {
    const { itemId, lane, root, tip, title } = at
    const wait = (reason: string): RuleConsiderResult => ({ kind: 'waiting', ruleId: rule.id, reason })
    const plan = await deps.merge({ lane, title, dryRun: true, planUncommitted: true })
    if (plan.kind !== 'ready') return wait(plan.kind === 'refused' ? plan.reason : 'the merge could not be planned')
    let head = plan.head
    if (plan.uncommitted === true) {
      const key = JSON.stringify([rule.id, rule.words, plan.head, at.tree])
      const before = refusals.get(itemId)
      if (before?.key === key) return wait(before.reason)
      // Asked before the commit too: it is the one thing here that a refusal does not take back.
      const early = rule.gone() ?? taskStop(itemId, lane, rule.also)
      if (early !== null) return wait(early)
      const dirty = await changedPaths(deps.run, lane, plan.head)
      if (dirty === null) return wait('the list of changed files could not be read')
      const done = await deps.commit({ root: lane, message: title, expect: judged.receipt.change as ReviewIdentity, paths: dirty.map((f) => f.path) })
      if (done.kind === 'subject-moved' || done.kind === 'head-moved' || done.kind === 'nothing-to-commit') return wait('the files changed while it was being accepted')
      if (done.kind !== 'committed') {
        const reason = `the commit was refused: ${done.detail.split('\n').find((l) => l.trim() !== '')?.trim() ?? 'git gave no reason'}`
        refusals.set(itemId, { key, reason })
        return wait(reason)
      }
      refusals.delete(itemId)
      if (done.sha === '') return wait('the commit could not be read back')
      head = done.sha
      const from = judged.receipt.change as ReviewIdentity
      const to = (await line(lane, 'rev-parse', '--verify', `${head}^{tree}`)) === at.tree ? await deps.identityOf(lane, from.base) : undefined
      // The folder is looked at AFTER the identity is read: an edit a hook or an editor made in between is in the identity, and must not be remembered as ours.
      const after = await contentTree(deps.run, lane)
      if (rule.room !== undefined && to !== undefined && after.kind === 'ok' && after.tree === at.tree) committed.set(itemId, { from, to })
    }

    // Everything the first judgment rested on, over the commit that would land.
    const again = async (): Promise<string | null> => {
      const gone = rule.gone()
      if (gone !== null) return gone
      if ((await line(lane, 'rev-parse', '--verify', `${head}^{tree}`)) !== at.tree) return 'the commit is not what was checked'
      if ((await line(root, 'rev-parse', 'HEAD')) !== tip) return `${rule.into} moved while it was being accepted`
      if (runsMark(lane, rule.checks) !== at.mark) return 'its check ran again while it was being accepted'
      const ends = await changedPaths(deps.run, lane, tip, head)
      const files = await about(ends, lane, tip, head, rule.room !== undefined)
      const v = rule.judge({ ...judged, into: await branchOf(deps.run, root), files, stop: (rule.room === undefined ? null : await strayOf(ends, files, lane, head, tip)) ?? taskStop(itemId, lane, rule.also) })
      return v.kind === 'accept' ? null : v.kind === 'stop' ? v.reason : 'it is no longer what the rule is about'
    }

    // Set inside the guard, which runs only if its turn in the queue comes.
    const seen: { use?: RuleUse; why?: string } = {}
    const merged = await deps.merge({ lane, title: rule.room === undefined ? `${title.slice(0, 95)} (accepted by a rule)` : `${title.slice(0, 88)} (accepted by the room's rule)`, expectHead: head, expectInto: rule.into, expectIntoHead: tip }, async () => {
      const no = await again()
      if (no !== null) return (seen.why = no)
      const use: RuleUse = { id: randomUUID(), ruleId: rule.id, words: rule.words, itemId, title, root, into: rule.into, at: now(), files: [...new Set((judged.files ?? []).map((f) => f.path))], tip, head, receipt: judged.receipt, ...(rule.room === undefined ? {} : { room: rule.room }) }
      try { deps.book.begin(use) } catch { return (seen.why = 'the record of it could not be written') }
      seen.use = use
      return null
    }).catch((e: unknown): LaneMergeResult => ({ kind: 'failed', detail: String(e) }))
    if (seen.use === undefined) return wait(seen.why ?? (merged.kind === 'refused' ? merged.reason : 'git did not merge it'))
    // The branch says whether it landed, not git's exit: see `landing`.
    const sha = await landing(root, rule.into, tip, head)
    if (sha === undefined) {
      try { deps.book.drop(seen.use.id) } catch { /* it reads as interrupted */ }
      return wait(merged.kind === 'refused' ? merged.reason : merged.kind === 'conflict' ? 'the merge conflicted, so nothing was merged' : merged.kind === 'moved' ? `${merged.into === undefined ? 'the lane' : rule.into} moved while it was being accepted` : 'git did not merge it')
    }
    try { deps.book.finish(seen.use.id, sha) } catch { /* `settle` finds it again */ }
    return { kind: 'accepted', use: { ...seen.use, sha }, into: rule.into, sha }
  }

  // One at a time: two lanes judged against the same tip would both pass, and the second would land unchecked against the first.
  let queue: Promise<unknown> = Promise.resolve()
  return {
    read() {
      const book = deps.book.read()
      // Behind anything in flight, whose use has no commit YET.
      if (book.uses.some((u) => u.sha === undefined)) queue = queue.then(settle, settle).catch(() => undefined)
      return book
    },
    async save(raw) {
      const r = raw as { id?: unknown; root?: unknown; into?: unknown } | null
      if (typeof r?.root !== 'string' || !r.root.startsWith('/')) return { ok: false, reason: 'Choose the repository this rule is for' }
      const top = await line(r.root, 'rev-parse', '--show-toplevel')
      if (top === null) return { ok: false, reason: `${r.root} is not a git repository` }
      const root = real(await deps.commonRootOf(top))
      const into = typeof r.into === 'string' ? r.into.trim() : ''
      if (into !== '' && (await line(root, 'rev-parse', '--verify', '-q', `refs/heads/${into}`)) === null) return { ok: false, reason: `There is no branch called ${into} in that repository` }
      // `docs` is a name; the person who types it for a folder would get a rule that never fires.
      for (const p of Array.isArray((raw as { paths?: unknown }).paths) ? (raw as { paths: unknown[] }).paths : []) {
        if (typeof p !== 'string' || /[*?]|\/$/.test(p.trim()) || p.includes('..')) continue
        const st = await lstat(join(root, p.trim())).catch(() => null)
        if (st?.isDirectory() === true) return { ok: false, reason: `${p.trim()} is a folder. Write ${p.trim()}/ for everything in it` }
      }
      return deps.book.save({ ...r, root }, typeof r.id === 'string' ? r.id : undefined)
    },
    remove: (id) => deps.book.remove(id),
    pause: (id, paused) => deps.book.pause(id, paused),
    setOn: (on) => deps.book.setOn(on),
    consider(req) {
      const next = queue.then(() => consider(req), () => consider(req))
      queue = next.catch(() => undefined)
      return next
    }
  }
}
