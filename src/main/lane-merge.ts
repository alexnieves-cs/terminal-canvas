import { cpSync, existsSync, lstatSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import {
  buildAddedSinceArgs,
  buildBranchArgs,
  buildChangedSinceArgs,
  buildCommitArgs,
  buildCountAheadArgs,
  buildDifferingArgs,
  buildFullStatusArgs,
  buildGitDirArgs,
  buildGoOnToArgs,
  buildHeadArgs,
  buildHooksPathArgs,
  buildLooseAtArgs,
  buildMergeAbortArgs,
  buildMarkedArgs,
  buildMergeArgs,
  buildMergesArgs,
  buildMergingArgs,
  buildRepoRootArgs,
  buildScratchAddArgs,
  buildScratchRemoveArgs,
  buildScratchResetArgs,
  buildStageEverythingArgs,
  buildSymbolicHeadArgs,
  buildTrackedStatusArgs,
  buildTrialMergeArgs,
  buildUnmergedArgs,
  buildWorktreeListArgs,
  parseNulList,
  parseWorktreeList
} from './git-args'
import type { GitResult, GitRunner } from './review-engine'
import type { LaneClashes, LaneMergeRequest, LaneMergeResult, LaneUpdateResult } from '@shared/lane-merge'

// git answers the common root with symlinks resolved (/var is /private/var on a
// Mac); the lane is the path it was given. Compare real folders (M867, as in
// lane-publish.ts).
const sameFolder = (a: string, b: string): boolean => {
  if (a === b) return true
  try { return realpathSync.native(a) === realpathSync.native(b) } catch { return false }
}

const DETAIL_MAX = 2000
const detailOf = (r: GitResult): string => `${r.stderr}${r.stderr && r.stdout ? '\n' : ''}${r.stdout}`.trim().slice(0, DETAIL_MAX)
const firstLine = (s: string): string => s.split('\n').find((l) => l.trim() !== '')?.trim() ?? ''

export interface LaneMergeDeps {
  run: GitRunner
  /** The MAIN tree of the repository a path belongs to (`ReviewEngine.commonRootOf`). */
  commonRootOf: (path: string) => Promise<string>
}

/**
 * M315. Accept a task: merge its lane's branch into the main tree's checked-out
 * branch. See shared/lane-merge.ts for the contract.
 *
 * Every refusal comes BEFORE the one write, and each one is a thing a person
 * can act on: the main tree has edits of its own (a merge on top would mix
 * them into the task), the lane has uncommitted work (it would be left
 * behind, and the person would believe it landed), the main tree is on no
 * branch, or there is nothing to merge. A conflict is not left half-done in
 * the person's checkout: the merge is aborted and the files are named.
 *
 * Injected runner, like review-commit.ts, so the whole sequence is drivable in
 * the plain-node tier against a fake.
 */
export function createLaneMerger(deps: LaneMergeDeps): (req: LaneMergeRequest) => Promise<LaneMergeResult> {
  return async (req) => {
    const lane = req.lane
    const laneBranch = await deps.run(buildBranchArgs(lane))
    if (laneBranch.notFound) return { kind: 'refused', reason: 'git was not found on this Mac' }
    if (!laneBranch.ok) return { kind: 'refused', reason: `the lane could not be read; ${firstLine(laneBranch.stderr) || 'git gave no reason'}` }
    const branch = laneBranch.stdout.trim()
    if (branch === '' || branch === 'HEAD') return { kind: 'refused', reason: 'the lane is not on a branch, so there is nothing to merge by name' }

    const root = await deps.commonRootOf(lane)
    if (sameFolder(root, lane)) return { kind: 'refused', reason: 'this is the main tree, not a lane; there is nothing to merge it into' }

    const mainBranch = await deps.run(buildBranchArgs(root))
    if (!mainBranch.ok) return { kind: 'refused', reason: `the main tree could not be read; ${firstLine(mainBranch.stderr) || 'git gave no reason'}` }
    const into = mainBranch.stdout.trim()
    if (into === '' || into === 'HEAD') return { kind: 'refused', reason: 'the main tree is not on a branch (detached HEAD); check out the branch to merge into, then accept again' }
    if (into === branch) return { kind: 'refused', reason: `the main tree already has ${branch} checked out` }

    const laneDirty = await deps.run(buildFullStatusArgs(lane))
    if (!laneDirty.ok) return { kind: 'refused', reason: `the lane's status could not be read; ${firstLine(laneDirty.stderr)}` }
    // M911. Decisions commits exactly what the receipt showed (review:commit with
    // its identity) and then merges, so its PLAN may see past an uncommitted lane.
    // Only a dry run may: the merge itself never leaves work behind.
    const uncommitted = laneDirty.stdout.trim() !== ''
    if (uncommitted && !(req.dryRun === true && req.planUncommitted === true)) return { kind: 'refused', reason: 'the lane has changes that are not committed; commit them in the review first, or they would be left behind' }

    const mainDirty = await deps.run(buildTrackedStatusArgs(root))
    if (!mainDirty.ok) return { kind: 'refused', reason: `the main tree's status could not be read; ${firstLine(mainDirty.stderr)}` }
    if (mainDirty.stdout.trim() !== '') return { kind: 'refused', reason: `${into} has uncommitted edits in the main tree; commit or stash them first, so the task's changes are not mixed into yours` }

    const head = await deps.run(buildHeadArgs(lane))
    if (!head.ok) return { kind: 'refused', reason: `the lane's head could not be read; ${firstLine(head.stderr)}` }
    const laneHead = head.stdout.trim()
    if (req.expectHead !== undefined && req.expectHead !== laneHead) return { kind: 'moved' }

    // Q-001 (lane D's M488 critic). Everything from here names the COMMIT that
    // was read and checked, never the branch: an agent that lands a commit
    // between this read and the merge would otherwise have it merged unread.
    const ahead = await deps.run(buildCountAheadArgs(root, into, laneHead))
    const commits = ahead.ok ? Number(ahead.stdout.trim()) : NaN
    if (!Number.isInteger(commits)) return { kind: 'refused', reason: `the commits to merge could not be counted; ${firstLine(ahead.stderr)}` }
    if (commits === 0 && !uncommitted) return { kind: 'refused', reason: `nothing to merge; ${into} already has every commit on ${branch}` }

    // The plan names the commit it merges onto, so the real call can ask for the same one.
    const intoHead = req.dryRun === true ? await deps.run(buildHeadArgs(root)) : undefined
    if (req.dryRun === true) return { kind: 'ready', branch, into, commits, head: laneHead, root, ...(intoHead?.ok === true ? { intoHead: intoHead.stdout.trim() } : {}), ...(uncommitted ? { uncommitted: true as const } : {}) }

    // M961. The last thing asked before the one write: a checkout or a commit in
    // the main tree since the plan would land this somewhere nobody agreed to.
    if (req.expectInto !== undefined) {
      const at = await deps.run(buildSymbolicHeadArgs(root))
      if (!at.ok || at.stdout.trim() !== `refs/heads/${req.expectInto}`) return { kind: 'moved', into: req.expectInto }
    }
    if (req.expectIntoHead !== undefined) {
      const at = await deps.run(buildHeadArgs(root))
      if (!at.ok || at.stdout.trim() !== req.expectIntoHead) return { kind: 'moved', into: req.expectInto ?? into }
    }

    const title = req.title.replace(/\s+/g, ' ').trim().slice(0, 120)
    const merged = await deps.run(buildMergeArgs(root, laneHead, title === '' ? `Merge ${branch}` : `Merge ${branch}: ${title}`))
    if (!merged.ok) {
      const unmerged = await deps.run(buildUnmergedArgs(root))
      const files = unmerged.ok ? parseNulList(unmerged.stdout) : []
      // Aborted whether or not the list could be read: a merge git started
      // and stopped leaves MERGE_HEAD in the person's own checkout, and the
      // next thing they typed there would be committed as half a merge.
      const aborted = await deps.run(buildMergeAbortArgs(root))
      if (files.length > 0 || /CONFLICT/.test(merged.stdout)) return { kind: 'conflict', files, into }
      return { kind: 'failed', detail: detailOf(merged) + (aborted.ok ? '' : `\n(the merge could not be aborted: ${firstLine(aborted.stderr)})`) }
    }
    const after = await deps.run(buildHeadArgs(root))
    // The merge LANDED; a failed read-back is a reporting gap, never a failure.
    const now = after.ok ? after.stdout.trim() : ''
    // M1210. A hook may commit on top, even as a second merge of the same work, so the oldest merge of it is the one. And git merges what it worked out
    // before it asks a hook, so whatever is not in that commit was put there afterwards.
    const merges = await deps.run(buildMergesArgs(root, laneHead))
    const own = merges.ok ? merges.stdout.split('\n').map((l) => l.trim().split(' ')).filter((l) => l[2] === laneHead).at(-1)?.[0] : undefined
    const since = own === undefined ? undefined : await deps.run(buildChangedSinceArgs(root, own))
    const hooked = since?.ok === true ? parseNulList(since.stdout) : []
    return { kind: 'merged', branch, into, commits, sha: own ?? now, ...(hooked.length === 0 ? {} : { hooked }) }
  }
}

const LEFT = /[\\/]tc-bring-[A-Za-z0-9]{6}[\\/]work$/

/**
 * M1111. Bring the main tree's branch into a lane. See `LaneUpdateResult`. The main tree is only read.
 *
 * The merge is made in a checkout of its own, with the repository's hooks, and the lane then goes on to it in one
 * step. A merge made in the lane and refused by a hook had to be taken back there, and no way of doing that is safe:
 * the hook, or a person, may have saved a file in it meanwhile. Here a no costs a folder nobody works in.
 */
export function createLaneUpdater(deps: LaneMergeDeps): (lane: string) => Promise<LaneUpdateResult> {
  const no = (reason: string): LaneUpdateResult => ({ kind: 'refused', reason: ended(reason) })
  const ended = (words: string): string => words.replace(/[.\s]+$/, '')

  /** Never in the way of the answer: once the lane has moved, a folder that will not go must not read as a no. */
  async function clear(root: string, at: string): Promise<void> {
    await deps.run(buildScratchRemoveArgs(root, at))
    try { rmSync(dirname(at), { recursive: true, force: true, maxRetries: 3 }) } catch { /* a hook still writes there; it is in the system's own temporary folder, which is cleared */ }
  }

  /**
   * A repository may keep its hooks in a folder git ignores, as Husky does. The checkout has none then, and git would
   * ask nobody without a word. What is missing is copied and not pointed at, links as they are written: a hook finds the
   * files it works on from where it is.
   */
  async function bringHooks(lane: string, at: string): Promise<string | null> {
    const where = await deps.run(buildHooksPathArgs(lane)), top = await deps.run(buildRepoRootArgs(lane))
    if (!where.ok || !top.ok) return `git could not say where the hooks are: ${firstLine(where.stderr || top.stderr)}`
    const from = where.stdout.replace(/\r?\n$/, ''), inside = relative(top.stdout.replace(/\r?\n$/, ''), from)
    if (inside === '' || isAbsolute(inside) || inside.split(sep)[0] === '..' || !existsSync(from)) return null
    try { cpSync(from, join(at, inside), { recursive: true, verbatimSymlinks: true, filter: (_from, to) => { const there = lstatSync(to, { throwIfNoEntry: false }); return there === undefined || there.isDirectory() } }); return null } catch (e) { return `the hooks of this repository could not be copied: ${e instanceof Error ? e.message : String(e)}` }
  }

  /**
   * Where the merge is not what git alone makes of it and has one side's old version instead. A hook may tidy a file.
   * One that works on another folder than the one it was called in puts back what the other branch changed, and once
   * that is merged nothing would ever show it.
   */
  async function undone(at: string, tree: string, sha: string, ours: string, theirs: string): Promise<string[] | null> {
    const [off, fromOurs, fromTheirs] = await Promise.all([buildDifferingArgs(at, tree, sha), buildDifferingArgs(at, ours, sha), buildDifferingArgs(at, theirs, sha)].map((a) => deps.run(a)))
    if (off?.ok !== true || fromOurs?.ok !== true || fromTheirs?.ok !== true) return null
    const a = new Set(parseNulList(fromOurs.stdout)), b = new Set(parseNulList(fromTheirs.stdout))
    return parseNulList(off.stdout).filter((f) => !a.has(f) || !b.has(f))
  }

  /** The merge as a commit, and what clashed in it; or why there is none. */
  async function merge(at: string, into: string, base: string): Promise<{ sha: string; conflicts: string[] } | string> {
    const message = `Bring in ${into}`
    // An answer git remembers would leave nothing to settle and a merge it still calls unfinished.
    const plain = (args: string[]): Promise<GitResult> => deps.run(['-c', 'rerere.enabled=false', ...args])
    // A hook may want something only the lane has, and then no second try here helps.
    const byHand = `. You can merge ${into} yourself in the folder of this work`
    const was = await deps.run(buildHeadArgs(at))
    if (!was.ok) return `git could not read the folder it was tried in: ${firstLine(was.stderr)}`
    const merged = await plain(buildMergeArgs(at, base, message))
    let conflicts: string[] = []
    if (!merged.ok) {
      const unmerged = await deps.run(buildUnmergedArgs(at))
      conflicts = unmerged.ok ? parseNulList(unmerged.stdout) : []
      if (conflicts.length === 0) return `${into} could not be brought in: ${ended(firstLine(detailOf(merged))) || 'git gave no reason, or was not done in the time the app gives it'}${byHand}`
      const staged = await deps.run(buildStageEverythingArgs(at))
      const kept = staged.ok ? await plain(buildCommitArgs(at, message)) : staged
      if (!kept.ok) return `${into} and this work changed the same lines, and git would not keep both versions side by side: ${ended(firstLine(detailOf(kept)))}${byHand}`
    }
    const sha = await deps.run(buildHeadArgs(at))
    if (!sha.ok) return `git could not read the merge: ${firstLine(sha.stderr)}`
    // What it has to give, by git alone: in the same checkout, put back to where the merge began, so that the attributes
    // are the same and the sides have the same names. After the merge, since a driver that writes to a file would be in its way.
    const again = await deps.run(buildScratchResetArgs(at, was.stdout.trim()))
    const trial = again.ok ? await deps.run(buildTrialMergeArgs(at, 'HEAD', base)) : again
    if (!trial.ok && trial.code !== 1) return `git could not work out what bringing in ${into} has to give: ${ended(firstLine(trial.stderr))}${byHand}`
    const back = await undone(at, parseNulList(trial.stdout)[0] ?? '', sha.stdout.trim(), was.stdout.trim(), base)
    if (back === null) return `git could not compare the merge with what it has to be${byHand}`
    if (back.length > 0) return `a hook of this repository undid part of the merge, in ${back.slice(0, 3).join(', ')}${byHand}`
    return { sha: sha.stdout.trim(), conflicts }
  }

  return async (lane) => {
    const branch = await deps.run(buildSymbolicHeadArgs(lane))
    if (!branch.ok) return no('the folder of this work is not on a branch, or git could not read it')
    const root = await deps.commonRootOf(lane)
    if (sameFolder(root, lane)) return no('this is the main folder of the repository, so there is nothing to bring into it')
    const from = await deps.run(buildBranchArgs(root)), tip = await deps.run(buildHeadArgs(root))
    const into = from.stdout.trim()
    if (!from.ok || !tip.ok || into === '' || into === 'HEAD') return no('the main folder of the repository is not on a branch')
    const dirty = await deps.run(buildFullStatusArgs(lane))
    if (!dirty.ok) return no(`git could not read the folder of this work: ${firstLine(dirty.stderr)}`)
    if (dirty.stdout.trim() !== '') return no('there are changes in the folder of this work that are not committed')
    // The commit and not the name: it is what the change is counted from afterwards, whatever lands meanwhile.
    const base = tip.stdout.trim()
    const behind = await deps.run(buildCountAheadArgs(lane, 'HEAD', base)), head = await deps.run(buildHeadArgs(lane))
    if (!behind.ok || !head.ok) return no(`git could not compare it with ${into}: ${firstLine(behind.stderr || head.stderr)}`)
    if (Number(behind.stdout.trim()) === 0) return { kind: 'current', into }

    // One the app was closed in the middle of. These run one at a time, so none of them is in use.
    const trees = await deps.run(buildWorktreeListArgs(root))
    for (const t of trees.ok ? parseWorktreeList(trees.stdout) : []) if (LEFT.test(t.path)) await clear(root, t.path)

    let at: string
    try { at = join(mkdtempSync(join(tmpdir(), 'tc-bring-')), 'work') } catch (e) { return no(`there is no room to work it out in: ${e instanceof Error ? e.message : String(e)}`) }
    try {
      const made = await deps.run(buildScratchAddArgs(root, at, head.stdout.trim()))
      if (!made.ok) return no(`git could not make a folder to work it out in: ${firstLine(made.stderr)}`)
      const hooks = await bringHooks(lane, at)
      if (hooks !== null) return no(`${hooks}. You can merge ${into} yourself in the folder of this work`)
      const done = await merge(at, into, base)
      if (typeof done === 'string') return no(done)
      const still = await deps.run(buildSymbolicHeadArgs(lane)), now = await deps.run(buildHeadArgs(lane))
      if (!still.ok || still.stdout.trim() !== branch.stdout.trim()) return no('the folder of this work was put on another branch while this was tried')
      if (!now.ok || now.stdout.trim() !== head.stdout.trim()) return no('something was committed in the folder of this work, or taken back there, while this was tried')
      const moved = await deps.run(buildGoOnToArgs(lane, done.sha))
      if (moved.ok) return { kind: 'updated', into, base, conflicts: done.conflicts }
      // Git names what it would have written over one to a line, after a tab.
      const named = moved.stderr.split('\n').filter((l) => l.startsWith('\t')).map((l) => l.trim()), over: string[] = []
      for (const path of named) {
        // It may name a folder that holds kept files too. What it would lose there is what it does not keep.
        const loose = await deps.run(buildLooseAtArgs(lane, path)), files = loose.ok ? parseNulList(loose.stdout) : []
        over.push(...(files.length === 0 ? [path] : files))
      }
      return no(over.length === 0
        ? `git would not take ${into} into the folder of this work: ${firstLine(detailOf(moved))}`
        : `the folder of this work has ${over.slice(0, 3).join(', ')}, and ${into} would write over ${over.length === 1 ? 'it' : 'them'}. Nothing was changed. Move ${over.length === 1 ? 'it' : 'them'} away, unless it is an edit you want in this work`)
    } finally {
      await clear(root, at)
    }
  }
}

/** M1111. See `LaneClashes`. Each merge of the branch is worked out again, so it holds whoever made it and whatever was recorded. */
export function createClashReader(deps: LaneMergeDeps): (lane: string) => Promise<LaneClashes | null> {
  /** grep says 1 for "none". */
  const marked = async (lane: string, at: readonly string[], files: readonly string[], middle = false): Promise<string[] | null> => {
    const out: string[] = []
    for (let i = 0; i < files.length; i += 500) {
      const r = await deps.run(buildMarkedArgs(lane, at, files.slice(i, i + 500), middle))
      if (!r.ok && r.code !== 1) return null
      out.push(...parseNulList(r.stdout))
    }
    return out
  }
  return async (lane) => {
    const root = await deps.commonRootOf(lane)
    const [merging, unmerged, tip] = await Promise.all([deps.run(buildMergingArgs(lane)), deps.run(buildUnmergedArgs(lane)), deps.run(buildHeadArgs(root))])
    if (!unmerged.ok || !tip.ok) return null
    const merges = await deps.run(buildMergesArgs(lane, tip.stdout.trim()))
    if (!merges.ok) return null
    const marks = merges.stdout.trim() === '' ? [] : await inThese(lane, merges.stdout.split('\n'))
    return marks === null ? null : { open: merging.ok || unmerged.stdout !== '', marked: marks }
  }

  async function inThese(lane: string, merges: readonly string[]): Promise<string[] | null> {
    const own = await deps.run(buildGitDirArgs(lane))
    if (!own.ok) return null
    let empty: string
    try { empty = mkdtempSync(join(tmpdir(), 'tc-clash-')) } catch { return null }
    try { return await marksOf(lane, own.stdout.replace(/\r?\n$/, ''), empty, merges) } finally { try { rmSync(empty, { recursive: true, force: true }) } catch { /* the system clears its own folder */ } }
  }

  async function marksOf(lane: string, gitDir: string, empty: string, merges: readonly string[]): Promise<string[] | null> {
    const left = new Set<string>()
    for (const line of merges) {
      const [, ours, theirs] = line.trim().split(' ')
      if (ours === undefined || theirs === undefined) continue
      const trial = await deps.run(buildTrialMergeArgs(empty, ours, theirs, gitDir))
      if (!trial.ok && trial.code !== 1) return null
      const files = trial.ok ? [] : [...new Set(parseNulList(trial.stdout).slice(1))]
      // Seven equals signs under a word are a heading in prose, so only other files that clashed are looked at for that line.
      const code = files.filter((f) => !/\.(md|mdx|markdown|rst|adoc|txt)$/i.test(f))
      // One that is no longer there may have been renamed with the marks still in it, so what is new since is looked at too.
      // Not by likeness: git calls a small file that was settled in half another file.
      if (files.some((f) => !existsSync(join(lane, f)))) {
        const added = await deps.run(buildAddedSinceArgs(lane, ours))
        if (!added.ok) return null
        files.push(...parseNulList(added.stdout).filter((f) => !files.includes(f)))
      }
      for (const [some, middle] of [[files, false], [code, true]] as const) {
        const now = await marked(lane, [], some, middle), before = now?.length === 0 ? [] : await marked(lane, [ours, theirs], some, middle)
        if (now === null || before === null) return null
        // A file that had such lines on one side already is about them, or was never settled there. It is not this merge's.
        const had = new Set(before.map((f) => f.slice(f.indexOf(':') + 1)))
        for (const f of now) if (!had.has(f)) left.add(f)
      }
    }
    return [...left]
  }
}
