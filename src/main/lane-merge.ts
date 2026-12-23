import { lstatSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildBranchArgs,
  buildChangedPathsArgs,
  buildCommitArgs,
  buildCountAheadArgs,
  buildFullStatusArgs,
  buildHeadArgs,
  buildMergeAbortArgs,
  buildIgnoredAtArgs,
  buildMergeArgs,
  buildMergeQuitArgs,
  buildMergingArgs,
  buildNewPathsArgs,
  buildPutBackArgs,
  buildStageEverythingArgs,
  buildStagedPathsArgs,
  buildSymbolicHeadArgs,
  buildTrackedAtArgs,
  buildTrackedStatusArgs,
  buildUnmergedArgs,
  buildUnstageAllArgs,
  parseNulList
} from './git-args'
import type { GitResult, GitRunner } from './review-engine'
import type { LaneMergeRequest, LaneMergeResult, LaneUpdateResult } from '@shared/lane-merge'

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
    return { kind: 'merged', branch, into, commits, sha: after.ok ? after.stdout.trim() : '' }
  }
}

/** M1111. Bring the main tree's branch into a lane. See `LaneUpdateResult`. The main tree is only read. */
export function createLaneUpdater(deps: LaneMergeDeps): (lane: string) => Promise<LaneUpdateResult> {
  const no = (reason: string): LaneUpdateResult => ({ kind: 'refused', reason })
  /** What stands where this file would go: something of that name, or a file where one of its folders would be. */
  const inTheWay = (lane: string, file: string): { at: string; folder: boolean } | null => {
    const parts = file.split('/')
    for (let n = 1; n <= parts.length; n += 1) {
      const at = parts.slice(0, n).join('/')
      try { const folder = lstatSync(join(lane, at)).isDirectory(); if (!folder || n === parts.length) return { at, folder } } catch { return null }
    }
    return null
  }
  /**
   * Takes back what the merge wrote and nothing else. Not git's own abort: that fails when a hook edited a file before
   * it said no, and it drops whatever was staged. Not a hard reset either: a file somebody saved meanwhile is theirs.
   */
  async function undo(lane: string, was: string, bringing: string, wrote: readonly string[]): Promise<string> {
    // Git said no before it began, as it does when somebody saved a file just now. There is nothing to take back.
    const merging = await deps.run(buildMergingArgs(lane))
    if (!merging.ok || merging.stdout.trim() !== bringing) return ''
    const steps = [...Array.from({ length: Math.ceil(wrote.length / 500) }, (_, i) => buildPutBackArgs(lane, was, wrote.slice(i * 500, (i + 1) * 500))), buildMergeQuitArgs(lane), buildUnstageAllArgs(lane)]
    for (const args of steps) {
      const r = await deps.run(args)
      if (!r.ok) return `. The folder is still in the middle of that merge: ${firstLine(r.stderr)}`
    }
    // Whose edit it is cannot be told, a hook's or somebody's save, so it stays and is named.
    const left = await deps.run(buildChangedPathsArgs(lane)), files = left.ok ? parseNulList(left.stdout) : []
    return files.length === 0 ? '' : `. ${files.slice(0, 3).join(', ')} changed while this was tried and ${files.length === 1 ? 'was' : 'were'} left alone`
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
    const behind = await deps.run(buildCountAheadArgs(lane, 'HEAD', base))
    if (!behind.ok) return no(`git could not compare it with ${into}: ${firstLine(behind.stderr)}`)
    if (Number(behind.stdout.trim()) === 0) return { kind: 'current', into }
    const head = await deps.run(buildHeadArgs(lane)), fresh = await deps.run(buildNewPathsArgs(lane, base))
    if (!head.ok || !fresh.ok) return no(`git could not compare it with ${into}`)
    const was = head.stdout.trim()
    // The folder is clean, so what already stands at a new name and git does not keep is ignored, and a merge writes over that without a word.
    const over: string[] = []
    for (const [at, folder] of new Map(parseNulList(fresh.stdout).flatMap((f) => { const w = inTheWay(lane, f); return w === null ? [] : [[w.at, w.folder] as const] }))) {
      // A folder can hold both, and what git ignores in it would go with it.
      const seen = await deps.run(folder ? buildIgnoredAtArgs(lane, at) : buildTrackedAtArgs(lane, at))
      if (!seen.ok) return no(`git could not read the folder of this work: ${firstLine(seen.stderr)}`)
      if (folder) over.push(...parseNulList(seen.stdout)); else if (seen.stdout === '') over.push(at)
    }
    if (over.length > 0) return no(`the folder of this work has ${over.slice(0, 3).join(', ')}, which git ignores, and ${into} would write over ${over.length === 1 ? 'it' : 'them'}. Move ${over.length === 1 ? 'it' : 'them'} away first`)
    const message = `Bring in ${into}`
    const merged = await deps.run(buildMergeArgs(lane, base, message))
    if (merged.ok) return { kind: 'updated', into, base, conflicts: [] }
    const written = await deps.run(buildStagedPathsArgs(lane)), wrote = written.ok ? parseNulList(written.stdout) : []
    const unmerged = await deps.run(buildUnmergedArgs(lane))
    const conflicts = unmerged.ok ? parseNulList(unmerged.stdout) : []
    if (conflicts.length > 0) {
      const staged = await deps.run(buildStageEverythingArgs(lane))
      const kept = staged.ok ? await deps.run(buildCommitArgs(lane, message)) : staged
      if (kept.ok) return { kind: 'updated', into, base, conflicts }
      return no(`${into} and this work changed the same lines, and git would not keep both versions side by side: ${firstLine(detailOf(kept))}${await undo(lane, was, base, wrote)}`)
    }
    return no(`${into} could not be brought in: ${firstLine(detailOf(merged)) || 'git gave no reason'}${await undo(lane, was, base, wrote)}`)
  }
}
