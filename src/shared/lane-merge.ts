/**
 * M315. ACCEPT — the last step of the primary journey, landed locally.
 *
 * Before this, a task's lane could be reviewed, checked and turned into a pull
 * request, and nothing else: a repository with no GitHub remote had no way to
 * take the agent's work at all, and the guide's last sentence ("this task is
 * ready") left the change sitting on a side branch. Accepting merges the
 * lane's branch into whatever the main tree has checked out, and only after
 * the person has seen a plan that names both branches and the commit count.
 *
 * Two calls through one door: `dryRun: true` reads and refuses by name, and
 * changes nothing; the real call re-reads everything and refuses the same way
 * before it writes, so the plan the person confirmed cannot be stale by the
 * time git runs (`expectHead`).
 */
export interface LaneMergeRequest {
  /** The lane's worktree path — main resolves the repository from it, never from the renderer. */
  lane: string
  /** The task's title, carried into the merge commit's message. */
  title: string
  /** Read only; nothing is written. */
  dryRun?: boolean
  /** M911. With `dryRun`: plan past uncommitted work in the lane, saying so (`uncommitted`). Ignored by the merge itself, which still refuses. */
  planUncommitted?: true
  /** The lane HEAD the person saw in the plan; a different HEAD now is `moved`, never a merge of something unread. */
  expectHead?: string
  /** M961. The branch the plan said it merges into, and the commit it was at. Another branch checked out, or a new commit on it, is `moved` too. */
  expectInto?: string
  expectIntoHead?: string
}

export type LaneMergeResult =
  /** The dry run's answer: what WOULD be merged, into what. */
  | { kind: 'ready'; branch: string; into: string; commits: number; head: string; root: string; intoHead?: string; uncommitted?: true }
  | { kind: 'merged'; branch: string; into: string; commits: number; sha: string; /** M1210. Files with edits in the main tree right after, which was clean: a hook of the repository left them, and they are in no commit. */ hooked?: string[] }
  /** A named reason nothing was written — dirty trees, a detached main tree, nothing to merge. */
  | { kind: 'refused'; reason: string }
  /** The lane moved after the plan was shown; or, with `into`, the branch it merges into did. */
  | { kind: 'moved'; into?: string }
  /** The merge stopped on conflicts and was ABORTED: the main tree is as it was. */
  | { kind: 'conflict'; files: string[]; into: string }
  | { kind: 'failed'; detail: string }

/** The sentence the confirm arm shows — one place, so the button and its check agree. */
export function laneMergePlanSentence(plan: Extract<LaneMergeResult, { kind: 'ready' }>): string {
  if (plan.uncommitted === true) return `Commit what you see here on ${plan.branch}, then merge it into ${plan.into}? This changes ${plan.into} in your repository; the lane stays until you remove it.`
  const commits = `${plan.commits} commit${plan.commits === 1 ? '' : 's'}`
  return `Merge ${commits} from ${plan.branch} into ${plan.into}? This changes ${plan.into} in your repository; the lane stays until you remove it.`
}

/** What each non-plan answer says, in words a person acts on. */
export function laneMergeOutcome(result: LaneMergeResult): string {
  switch (result.kind) {
    case 'ready': return laneMergePlanSentence(result)
    case 'merged': return `Merged ${result.commits} commit${result.commits === 1 ? '' : 's'} from ${result.branch} into ${result.into} (${result.sha.slice(0, 7)}).${result.hooked === undefined ? '' : ` A hook of this repository then left edits in your main folder that nobody has read and that are not committed: ${result.hooked.slice(0, 3).join(', ')}${result.hooked.length > 3 ? ` and ${result.hooked.length - 3} more` : ''}.`}`
    case 'refused': return result.reason
    case 'moved': return result.into !== undefined
      ? `Your repository changed after you looked: ${result.into} has a new commit, or another branch is checked out. Nothing was merged. Accept again to see the new plan.`
      : 'The lane changed after you looked. Review the new changes, then accept again.'
    case 'conflict': return `The merge into ${result.into} conflicted in ${result.files.length === 0 ? 'some files' : result.files.slice(0, 3).join(', ') + (result.files.length > 3 ? ` and ${result.files.length - 3} more` : '')}, so nothing was merged. Send it back and ask the agent to bring its branch up to date.`
    case 'failed': return `Nothing was merged. Git said: ${result.detail}`
  }
}

/** M1111. What merges have left behind in a lane, by asking git which files clashed in each and not by reading differences. */
export interface LaneClashes {
  /** A merge is under way in the folder, or files in it are still waiting to be settled. */
  open: boolean
  /** Files that clashed in a merge of this branch and still have git's marks in them. */
  marked: string[]
}

/**
 * M1111. The other way round: the main tree's branch brought into a lane, so
 * that what is checked next is what a merge would give. Only the lane is written.
 *
 * Where both changed the same lines git leaves both versions between marks, and
 * that is committed on the lane's branch: its agent may not merge, so the app
 * does, and what is left for the agent is an ordinary edit.
 */
export type LaneUpdateResult =
  /** `base`: the commit brought in, which is where the lane's own change is now counted from. */
  | { kind: 'updated'; into: string; base: string; conflicts: string[] }
  /** It already has everything. */
  | { kind: 'current'; into: string }
  /** Nothing was written, or what was is taken back. */
  | { kind: 'refused'; reason: string }
