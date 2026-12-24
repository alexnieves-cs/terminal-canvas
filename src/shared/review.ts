import type { PanelId } from './types'
import type { ReviewIdentity } from './review-identity'

/**
 * A panel's session-start snapshot: the repository it was spawned into, and a
 * commit object representing that repository's state at that moment.
 *
 * In shared/ rather than main/ because layout-schema.ts persists it and the
 * renderer receives ReviewResult over IPC.
 */
export interface ReviewBaseline {
  /** Absolute path to the repository root, as `rev-parse --show-toplevel` gave it. */
  root: string
  /** A stash-create commit, or HEAD when the tree was clean at spawn. */
  sha: string
}

/**
 * What a review NODE stores about the panel it reviews: everything needed to
 * ask git the question again, with no live pointer into the panel array.
 *
 * In shared/ beside ReviewBaseline because all three processes hold it — the
 * renderer builds it, layout-schema.ts persists it, and main answers
 * review:at from it.
 *
 * It carries a COPY of the baseline (repoRoot + baselineSha) rather than the
 * subject's id alone, and that is the whole design of the node: main DROPS a
 * panel's stored baseline when its session is killed (see main/index.ts's
 * dropBaseline), so a node that asked `review:panel(subjectId)` would go
 * blank the moment its agent was dismissed — which is exactly the moment a
 * review of finished work is most useful. `label` is a snapshot of the
 * honest chain's answer at creation time for the same reason: the panel it
 * names may not exist any more.
 */
/**
 * M202 (D07). The `baselineSha` an ACROSS node carries when it was opened
 * from a task whose conversation is gone.
 *
 * An across node never sends `baselineSha` to git: `review:across` takes the
 * ROOT alone and each section's own comparison is its fork point
 * (`merge-base`), which is exactly why M86 chose fork points over baselines —
 * main drops a panel's baseline when the panel is killed, and reviewing
 * finished work is what a cross-worktree node is for. So for this one node
 * shape the field has nothing true to hold, and the choice is between
 * weakening the parser's "all four or drop the node" rule for every subject
 * and naming the absence once.
 *
 * It is NAMED rather than left as an empty string (which `isStr` would drop,
 * taking the node with it) or a plausible-looking fake sha (which would be
 * shown to a person as a commit they could go and look at). Every surface
 * that prints a baseline checks for it and says what it means; no code path
 * passes it to git. `verify:review across-baseline.1`.
 */
export const ACROSS_BASELINE = 'across'

export interface ReviewSubject {
  /** The panel this reviews. Kept for peer attribution, NOT as a live pointer. */
  subjectId: PanelId
  repoRoot: string
  baselineSha: string
  /** The subject's label when the node was made — see above. */
  label: string
  /**
   * M86. This node reviews EVERY worktree of `repoRoot` (the main tree, then
   * each worktree this app created), asking `review:across` instead of
   * `review:at`. Absent for every node before M86 and for the ordinary one;
   * only `true` is ever written, and absence must stay absent through every
   * copy site.
   */
  across?: true
  /**
   * M201 (D07). The TASK this review belongs to, when it was opened from one.
   * Provenance and nothing else: it grants no access, changes no query, and
   * every diff this node asks for is the one `repoRoot` and `across` already
   * decided. It exists so the review can name the task beside it and record
   * that a person looked; a node opened by any other door has no task and
   * says so by ABSENCE, never by an empty string.
   *
   * Absent for every node before M201 and for every review opened outside a
   * task, and absence must stay absent through every copy site — the rule
   * `across` above states, for the same reason.
   */
  workItemId?: string
}

export interface ReviewFile {
  path: string
  added: number
  removed: number
  binary: boolean
  /** True for a file git has never tracked; it has no counts to report. */
  untracked: boolean
  renamedFrom?: string
}

/**
 * M86. Where a branch stands against its tracking ref, read from the LOCAL
 * ref alone — the app never fetches, and `upstream: null` is a real answer
 * (a branch with no upstream), never `0/0`.
 */
export type RepoStatus =
  | {
    kind: 'status'; root: string; /** The repository every worktree shares — what the identity line names. */ repository: string; branch: string; upstream: { name: string; ahead: number; behind: number } | null
    /**
     * M403. What the IPC handler adds (never the engine): `root`'s realpath, absent when it cannot be
     * resolved, and whether `root` IS the home directory however it is spelled (main's `isHomeDir`).
     * The renderer cannot realpath or read HOME, and a task's mint needs both before it grants a place.
     */
    real?: string; home?: true
  }
  | { kind: 'git-missing' }
  | { kind: 'unreadable'; detail: string }

/** M115. Where a dispatched lane stands against the root's branch. Three arms, never two. */
export type LaneStatus =
  /** `head` (M1110): the commit the lane is at, absent when git could not say. A count of commits cannot see an amend. */
  | { kind: 'lane'; base: string; ahead: number; behind: number; head?: string }
  | { kind: 'git-missing' }
  | { kind: 'unreadable'; detail: string }

/** M86. One worktree's place in a cross-worktree review: the main tree first, then each record. */
export interface ReviewSection {
  path: string
  branch: string
  /** What the node calls it: the branch, or the panel's own title when one exists. */
  label: string
  panelId?: string
  result: ReviewResult
  /** Why this section could not be read as a diff, when its result is `baseline-lost`: no longer a worktree, or no common history. */
  note?: string
  /**
   * M315. The commit this section is measured against — the lane's fork from
   * the main tree — so a caller can open a review of THIS worktree alone
   * (`review:at` with this as its baseline) instead of the whole census.
   * Absent for the main tree's own section and wherever the fork was not found.
   */
  base?: string
}

export type ReviewAcross =
  | { kind: 'across'; root: string; sections: ReviewSection[] }
  | { kind: 'git-missing' }
  | { kind: 'unreadable'; detail: string }

/**
 * Every arm is a designed state, not an error path. `not-a-repo` in
 * particular is the ordinary answer for a panel in the home directory, and
 * rendering an error for it would put a red field on most panels most of the
 * time.
 */
export type ReviewResult =
  | { kind: 'not-a-repo' }
  | { kind: 'never-started' }
  | { kind: 'git-missing' }
  | { kind: 'baseline-lost'; root: string }
  /**
   * M285. `identity` on the three arms that describe a readable tree: what
   * the changes ARE (base revision + content hash, `review-identity.ts`), so a
   * recorded review can be told apart from a same-size edit. Computed by
   * main and ABSENT when its git calls failed — a reader must then say
   * freshness is unknown, never assume fresh.
   */
  | { kind: 'clean'; root: string; identity?: ReviewIdentity }
  | { kind: 'changes'; root: string; files: ReviewFile[]; added: number; removed: number; identity?: ReviewIdentity }
  /**
   * Two or more panels that have RUN share this repository, so no per-panel
   * diff is attributable: each panel's diff-since-its-own-baseline contains
   * everything the others did afterwards. The files are still reported —
   * that is true at the repository level — and `panelCount` is what the pane
   * says instead of a name.
   */
  | { kind: 'shared'; root: string; panelCount: number; files: ReviewFile[]; identity?: ReviewIdentity }
  /**
   * The cwd IS (or may be) a repository, and git declined to open it — the
   * Command Line Tools stub, safe.directory, an unreadable .git, a vanished
   * checkout. Distinct from `not-a-repo`, which is the ordinary quiet answer
   * for a panel in the home directory: this one is rendered, with `detail`
   * naming what git said, because a user whose repository is invisible to
   * the app needs to be told rather than shown an empty pane.
   */
  | { kind: 'repo-unreadable'; detail: string }

/**
 * One rendered line of a unified diff. `text` is the raw line INCLUDING its
 * leading marker, because a review pane that stripped the +/- would be
 * unreadable when copied out of, and the node colours from `kind` anyway.
 */
export interface DiffLine {
  kind: 'add' | 'del' | 'context' | 'hunk' | 'meta'
  text: string
  /**
   * M307. The line's number in the OLD file (del, context) and the NEW file
   * (add, context), counted from the enclosing hunk header — the address a
   * review comment is written against. Absent on hunk and meta lines, and on
   * any line before the first well-formed hunk header, never guessed.
   */
  oldNo?: number
  newNo?: number
}

/**
 * `unavailable` is a designed state, not an error path — the same rule the
 * ReviewResult arms follow. It is what a failed or refused diff says, and it
 * is deliberately NOT an empty `diff`: reporting "nothing changed in this
 * file" for a file the numstat just said changed is exactly the confident
 * wrong answer this feature exists to refuse.
 */
export type ReviewDiff =
  | { kind: 'diff'; lines: DiffLine[]; truncated: number }
  | { kind: 'binary' }
  | { kind: 'unavailable' }

/**
 * Addressed by BASELINE, never by panel id — see ReviewSubject on why a node
 * must be able to ask this question after its subject is gone.
 */
export interface ReviewDiffRequest {
  repoRoot: string
  baselineSha: string
  path: string
  /** Untracked files need --no-index; they appear in no diff against a commit. */
  untracked: boolean
}

export type { PanelId }

/**
 * A commit of the work a review node reports.
 *
 * Addressed by repository ROOT, never by a panel id. M9b made a node ask by
 * baseline precisely so it outlives its subject, and a commit is a repository
 * operation; a panelId here would be a live pointer the node deliberately does
 * not hold, and would go blank at the moment a commit of finished work is most
 * useful. The baseline sha is deliberately NOT carried: nothing in the commit
 * reads it, and a field no caller consults is the customer-free abstraction
 * this codebase already declines elsewhere.
 */
export interface ReviewCommitRequest {
  root: string
  /** Every path the result reported — not only the ones under the render cap. */
  paths: string[]
  message: string
  /**
   * M285. The identity the changes had when the person READ them. Main
   * re-reads the subject's identity immediately before staging and answers
   * `subject-moved` if it differs — a commit of a diff nobody looked at is
   * the mutation this phase exists to refuse. Absent on a caller written
   * before M285, and then no re-check runs, exactly as before.
   */
  expect?: ReviewIdentity
}

/**
 * Five designed states, not one boolean and an error path.
 *
 * `refused` and `failed` split POSITIONALLY rather than by inspecting git's
 * text: `refused` is a non-zero exit from `git commit` itself, which for a
 * rejecting pre-commit hook carries that hook's own output verbatim, and
 * `failed` is a non-zero exit from a call BEFORE the commit was attempted.
 * The two have different fixes — "your repository said no" versus "this did
 * not run" — which is the same standard not-a-repo and repo-unreadable draw.
 *
 * `head-moved` is a third situation and not a shade of either: the repository
 * gained a commit while this one was being prepared, so nothing was attempted.
 * Its fix is a button the node already has — refresh and look again — where
 * `refused` sends the user to their hooks and `failed` to their git.
 */
export type ReviewCommitResult =
  /** `rewritten` (M1210): asked with `expect`, and the repository's own hook put something else in the commit than what was read. */
  | { kind: 'committed'; sha: string; rewritten?: true }
  | { kind: 'nothing-to-commit' }
  | { kind: 'head-moved' }
  /** M285. The working tree's content differs from what the caller `expect`ed; nothing was staged. The fix is to look again. */
  | { kind: 'subject-moved' }
  | { kind: 'refused'; detail: string }
  | { kind: 'failed'; detail: string }

/**
 * M53. Root-and-baseline addressed like ReviewCommitRequest, plus the SUBJECT
 * panel, so main can ask its own peer count and refuse a shared checkout
 * without trusting the renderer's possibly stale result.
 */
export interface ReviewDiscardRequest {
  root: string
  baseline: string
  subjectId: PanelId
  /** Every path the result reported — not only the ones under the render cap. */
  paths: string[]
  /** M285. See `ReviewCommitRequest.expect`: re-checked before the restore, refused by name if moved. */
  expect?: ReviewIdentity
}

/**
 * Four designed states. `discarded` carries THREE lists together because a
 * restore that fails for one path does not un-restore the others — it cannot
 * — and a result that said only `failed` would have the user retry what
 * already happened. `refused` is the answer before any write: a shared
 * checkout, a lost baseline, git missing.
 */
export type ReviewDiscardResult =
  | { kind: 'discarded'; restored: string[]; removed: string[]; failed: { path: string; detail: string }[] }
  | { kind: 'nothing-to-discard' }
  /** M285. The tree moved since the caller read it; nothing was restored or removed. */
  | { kind: 'subject-moved' }
  | { kind: 'refused'; detail: string }
  | { kind: 'failed'; detail: string }
