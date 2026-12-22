import type { Receipt } from './receipt'

/**
 * M858 (WF2). THE LOOP ENDS AT A PULL REQUEST.
 *
 * A task started from the new-task sheet could be read, marked reviewed and
 * accepted into the local main branch, and there it stopped: the one pull
 * request door (M115/M310) belonged to a board card made from a GitHub issue,
 * so a task a person typed had no way to reach review by anyone else. This is
 * that way, from the task's own focus view:
 *
 *   commit  the reviewed changes, when the agent left them uncommitted, with
 *           the task's title (only what the plan listed: a file that changed
 *           after the plan was read refuses rather than lands unread)
 *   push    the lane's branch to the repository's remote
 *   open    the pull request with `gh`, when it is installed and signed in.
 *           Without it the branch is still pushed, and the answer says the one
 *           command that finishes the job and, for a GitHub remote, the page
 *           that opens the request by hand.
 *
 * Two calls through one door, as Accept (shared/lane-merge.ts): `dryRun` reads
 * and refuses by name, and changes nothing; the real call re-reads, refuses the
 * same way before it writes, and names the head and the files the person saw.
 * The body is the task's evidence (shared/task-flow.ts `prBody`), built in the
 * renderer and passed through `outward` there: it carries check commands and
 * the person's words, and a command can hold a token.
 */
export interface LanePublishRequest {
  /** The lane's worktree path; main resolves the repository from it. */
  lane: string
  title: string
  /** The pull request's body; already through the outward gate. */
  body: string
  /** M930. The task's receipt: it travels in the same commit as `.proof/<task>.json` when it is about this lane's content. */
  receipt?: Receipt
  dryRun?: boolean
  /** The lane HEAD the plan read. */
  expectHead?: string
  /** The uncommitted files the plan listed, in `git status` order; anything else now is `moved`. */
  expectDirty?: readonly string[]
}

/** What `gh` can do here: open the request, or not, and why. */
export type GhStanding = 'signed-in' | 'signed-out' | 'missing'

/** M930. What became of the proof: in the commit, there but no longer matching (a commit hook edited files), or not written and why. */
export type ProofSent = { path: string; holds: boolean } | { why: string }

export type LanePublishResult =
  | {
      kind: 'ready'
      branch: string
      /** The main tree's branch: the request's base. */
      base: string
      remote: string
      /** The remote's URL with any credential in it removed. */
      remoteUrl: string
      /** Commits on the branch the base does not have, before the commit below. */
      commits: number
      /** Uncommitted files the publish would commit first. */
      dirty: string[]
      head: string
      gh: GhStanding
      /** M930. A proof file goes along. */
      proof?: true
    }
  /** Pushed, and the request opened (or found already open). */
  | { kind: 'opened'; branch: string; base: string; url: string; committed: number; existing: boolean; proof?: ProofSent }
  /** Pushed, and no request opened; `how` is what finishes it. */
  | { kind: 'pushed'; branch: string; base: string; remote: string; committed: number; how: string; compareUrl?: string; ghError?: string; proof?: ProofSent }
  | { kind: 'refused'; reason: string }
  | { kind: 'moved' }
  | { kind: 'failed'; detail: string }

/** `git@github.com:o/r.git`, `https://github.com/o/r(.git)`, `ssh://git@github.com/o/r` → `o/r`; anything else null. */
export function githubRepoOf(remoteUrl: string): string | null {
  const m = /^(?:git@github\.com:|ssh:\/\/git@github\.com\/|https:\/\/(?:[^@/]+@)?github\.com\/)([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(remoteUrl.trim())
  return m === null ? null : `${m[1]}/${m[2]}`
}

/** The page that opens a request by hand, for a GitHub remote; null for any other host. */
export function compareUrlOf(remoteUrl: string, base: string, branch: string): string | null {
  const repo = githubRepoOf(remoteUrl)
  return repo === null ? null : `https://github.com/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(branch)}?expand=1`
}

/** A remote URL fit to show: `https://user:token@host/…` loses the `user:token@`. */
export function shownRemote(url: string): string {
  return url.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^@/]+@/i, '$1')
}

/** `gh pr create`'s argv: no shell, the body as one argument. */
export function ghPrCreateArgs(req: { branch: string; base: string; title: string; body: string }): string[] {
  return ['pr', 'create', '--head', req.branch, '--base', req.base, '--title', req.title, '--body', req.body]
}

/** The request's URL in `gh pr create`'s output (its last https line), or null. */
export function ghPrUrl(stdout: string): string | null {
  const lines = stdout.split('\n').map((l) => l.trim()).filter((l) => /^https:\/\/\S+$/.test(l))
  return lines.length === 0 ? null : lines[lines.length - 1]!
}

/** `gh pr create` refused because one is already open: its URL is in stderr. */
export function ghExistingPrUrl(stderr: string): string | null {
  if (!/already exists/i.test(stderr)) return null
  return /https:\/\/\S+/.exec(stderr)?.[0] ?? null
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** The sentence the confirm arm shows. */
export function lanePublishPlanSentence(plan: Extract<LanePublishResult, { kind: 'ready' }>): string {
  const commit = plan.dirty.length === 0 ? '' : `Commit the ${plural(plan.dirty.length, 'reviewed file')} under the task's title, then p`
  const push = `${commit === '' ? 'P' : commit}ush ${plan.branch} to ${plan.remote}`
  const proof = plan.proof === true ? ' Its proof file goes along.' : ''
  if (plan.gh === 'signed-in') return `${push}, and open a pull request into ${plan.base} with gh?${proof} Nothing changes in your main tree.`
  return `${push}? gh is ${plan.gh === 'missing' ? 'not installed' : 'not signed in'}, so the request itself is yours to open.${proof} Nothing changes in your main tree.`
}

/** The command that finishes a push that opened nothing. */
export function finishHow(gh: Exclude<GhStanding, 'signed-in'>): string {
  return gh === 'missing'
    ? 'Install the GitHub CLI (brew install gh) and run gh auth login, then Open pull request again'
    : 'Run gh auth login in a terminal, then Open pull request again'
}

function proofWords(p: ProofSent | undefined): string {
  if (p === undefined) return ''
  if ('why' in p) return ` No proof file went with it: ${p.why}.`
  return p.holds ? ` Its proof went along as ${p.path}.` : ` Its proof (${p.path}) is already stale: committing changed the files, probably a commit hook. Run the checks again and open it once more.`
}

/** What each answer says, in words a person acts on. */
export function lanePublishOutcome(result: LanePublishResult): string {
  switch (result.kind) {
    case 'ready': return lanePublishPlanSentence(result)
    case 'opened': return `${result.existing ? 'A pull request was already open' : 'Opened a pull request'} from ${result.branch} into ${result.base}: ${result.url}${result.proof === undefined ? '' : `.${proofWords(result.proof)}`}`
    case 'pushed': {
      const committed = result.committed === 0 ? '' : `Committed ${plural(result.committed, 'file')} and p`
      const where = result.compareUrl === undefined ? '' : ` Or open it on GitHub: ${result.compareUrl}`
      const why = result.ghError === undefined ? '' : ` (gh said: ${result.ghError})`
      return `${committed === '' ? 'P' : committed}ushed ${result.branch} to ${result.remote}; no pull request was opened${why}. ${result.how}.${where}${proofWords(result.proof)}`
    }
    case 'refused': return result.reason
    case 'moved': return 'The lane changed after you looked. Review the new changes, then open the pull request again.'
    case 'failed': return `Nothing was pushed. Git said: ${result.detail}`
  }
}
