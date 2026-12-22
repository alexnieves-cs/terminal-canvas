import { realpathSync } from 'node:fs'
import { buildBranchArgs, buildCountAheadArgs, buildHeadArgs } from './git-args'
import type { GitResult, GitRunner } from './review-engine'
import { attachProof, type ProofAttachDeps } from './proof-attach'
import { contentTree } from './proof-git'
import {
  compareUrlOf,
  finishHow,
  ghExistingPrUrl,
  ghPrCreateArgs,
  ghPrUrl,
  shownRemote,
  type GhStanding,
  type LanePublishRequest,
  type LanePublishResult,
  type ProofSent
} from '@shared/lane-publish'

const DETAIL_MAX = 2000
const detailOf = (r: { stdout: string; stderr: string }): string => `${r.stderr}${r.stderr && r.stdout ? '\n' : ''}${r.stdout}`.trim().slice(0, DETAIL_MAX)
const firstLine = (s: string): string => s.split('\n').find((l) => l.trim() !== '')?.trim() ?? ''
/**
 * Two spellings of one folder are the same folder. git answers with the
 * PHYSICAL path, and on macOS a folder under /var or /tmp is asked for by its
 * link (/var is /private/var), so a string compare called the main tree a
 * lane there and went on to "nothing to push" (red on the Mac runner only,
 * `verify:review` publish.1). A path that cannot be resolved compares as written.
 */
const real = (p: string): string => { try { return realpathSync(p) } catch { return p } }
const sameFolder = (a: string, b: string): boolean => a === b || real(a) === real(b)

/** One run of the GitHub CLI: argv, in a folder. Never a shell. */
export type GhRunner = (args: string[], cwd: string) => Promise<{ ok: boolean; stdout: string; stderr: string; notFound: boolean }>

export interface LanePublishDeps {
  run: GitRunner
  commonRootOf: (path: string) => Promise<string>
  /** `gh` on the login PATH, read at the point of use; null when it is not installed. */
  ghPath: () => string | null
  runGh: GhRunner
  /** M930. The lane's content now, to bind a receipt to it. Absent: a request's receipt is not written. */
  identityOf?: ProofAttachDeps['identityOf']
  /** M932. Where the lane as this app committed it is remembered as the version that was read. */
  reads?: ProofAttachDeps['reads']
}

/**
 * Never a prompt: a push that needs a password the app cannot type would hang
 * the request (git waits on a terminal nobody sees). It fails with git's own
 * words instead, which name the credential helper to set up.
 */
const NO_PROMPT = { env: { GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '' } }

/** `git status --porcelain -z` → the paths, renames by their new name. */
export function dirtyPaths(stdout: string): string[] {
  const parts = stdout.split('\0')
  const out: string[] = []
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i]!
    if (entry.length < 4) continue
    out.push(entry.slice(3))
    // A rename or copy carries its old path as the next field.
    if (entry[0] === 'R' || entry[0] === 'C') i++
  }
  return out
}

/** The files git is not tracking yet, as `git status --porcelain -z` names them. */
export const untrackedPaths = (stdout: string): string[] => stdout.split('\0').filter((e) => e.startsWith('?? ')).map((e) => e.slice(3))

/** git's "who are you" refusal, as the two lines that fix it. */
function commitRefusal(r: GitResult): string {
  const said = detailOf(r)
  if (/tell me who you are|empty ident|user\.email|user\.name/i.test(said)) {
    return 'git does not know who you are yet, so it cannot commit. Run git config --global user.name "Your Name" and git config --global user.email you@example.com in a terminal, then Open pull request again'
  }
  return `the reviewed changes could not be committed; git said: ${firstLine(said) || 'nothing'}`
}

/**
 * M858 (WF2). Commit what was reviewed, push the lane, open the request. See
 * shared/lane-publish.ts for the contract. Every refusal comes before the
 * first write, and each is something a person can act on. Injected runners,
 * like lane-merge.ts, so the sequence is driven in the plain-node tier against
 * a real repository, a bare remote and a fake `gh`.
 */
export function createLanePublisher(deps: LanePublishDeps): (req: LanePublishRequest) => Promise<LanePublishResult> {
  const ghStanding = async (cwd: string): Promise<GhStanding> => {
    if (deps.ghPath() === null) return 'missing'
    const status = await deps.runGh(['auth', 'status'], cwd)
    if (status.notFound) return 'missing'
    return status.ok ? 'signed-in' : 'signed-out'
  }

  return async (req) => {
    const lane = req.lane
    const laneBranch = await deps.run(buildBranchArgs(lane))
    if (laneBranch.notFound) return { kind: 'refused', reason: 'git was not found on this Mac' }
    if (!laneBranch.ok) return { kind: 'refused', reason: `the lane could not be read; ${firstLine(laneBranch.stderr) || 'git gave no reason'}` }
    const branch = laneBranch.stdout.trim()
    if (branch === '' || branch === 'HEAD') return { kind: 'refused', reason: 'the lane is not on a branch, so there is nothing to push by name' }

    const root = await deps.commonRootOf(lane)
    if (sameFolder(root, lane)) return { kind: 'refused', reason: 'this is the main tree, not a task\'s lane; a pull request is opened from a task' }
    const mainBranch = await deps.run(buildBranchArgs(root))
    const base = mainBranch.ok ? mainBranch.stdout.trim() : ''
    if (base === '' || base === 'HEAD') return { kind: 'refused', reason: 'the main tree is not on a branch (detached HEAD), so there is no branch to open the request into; check one out, then try again' }

    // The remote: origin when there is one, else the only one.
    const remotes = await deps.run(['-C', root, 'remote'])
    const names = remotes.ok ? remotes.stdout.split('\n').map((l) => l.trim()).filter((l) => l !== '') : []
    const remote = names.includes('origin') ? 'origin' : names.length === 1 ? names[0]! : null
    if (remote === null) {
      return { kind: 'refused', reason: names.length === 0
        ? 'this repository has no remote to push to. Add one (git remote add origin <url>, or create the repository on GitHub with gh repo create), then Open pull request again'
        : `this repository has ${names.length} remotes and none is called origin, so the app will not guess which one to push to. Name the one you use origin, then try again` }
    }
    const remoteUrlRead = await deps.run(['-C', root, 'remote', 'get-url', remote])
    const remoteUrl = remoteUrlRead.ok ? remoteUrlRead.stdout.trim() : ''

    const status = await deps.run(['-C', lane, 'status', '--porcelain', '-z', '--untracked-files=all'])
    if (!status.ok) return { kind: 'refused', reason: `the lane's status could not be read; ${firstLine(status.stderr)}` }
    const dirty = dirtyPaths(status.stdout)

    const head = await deps.run(buildHeadArgs(lane))
    if (!head.ok) return { kind: 'refused', reason: `the lane's head could not be read; ${firstLine(head.stderr)}` }
    const laneHead = head.stdout.trim()
    const ahead = await deps.run(buildCountAheadArgs(root, base, laneHead))
    const commits = ahead.ok ? Number(ahead.stdout.trim()) : NaN
    if (!Number.isInteger(commits)) return { kind: 'refused', reason: `the commits to push could not be counted; ${firstLine(ahead.stderr)}` }
    if (commits === 0 && dirty.length === 0) return { kind: 'refused', reason: `nothing to push; ${branch} has no change that ${base} does not already have` }

    if (req.dryRun === true) {
      return { kind: 'ready', branch, base, remote, remoteUrl: shownRemote(remoteUrl), commits, dirty, head: laneHead, gh: await ghStanding(lane), ...(req.receipt?.change === undefined || deps.identityOf === undefined ? {} : { proof: true as const }) }
    }

    // The plan's facts, re-read: a lane that moved, or a file that changed
    // after the plan was read, would otherwise go out unread.
    if (req.expectHead !== undefined && req.expectHead !== laneHead) return { kind: 'moved' }
    if (req.expectDirty !== undefined && (req.expectDirty.length !== dirty.length || req.expectDirty.some((p, i) => p !== dirty[i]))) return { kind: 'moved' }

    const title = req.title.replace(/\s+/g, ' ').trim().slice(0, 120) || 'Changes from a Terminal Canvas task'
    // M930. The proof is written after every refusal and before the commit, so
    // it lands beside what it describes and nothing is left behind if git refuses.
    const attached = req.receipt === undefined || deps.identityOf === undefined ? undefined : await attachProof({ run: deps.run, identityOf: deps.identityOf, ...(deps.reads === undefined ? {} : { reads: deps.reads }) }, lane, req.receipt)
    if (attached?.kind === 'moved') return { kind: 'moved' }
    // M932. A refused commit leaves the lane as it was. A new file left staged
    // hashes as a tracked one, and the review over it would read stale.
    const fresh = untrackedPaths(status.stdout)
    const putBack = async (): Promise<void> => {
      if (attached?.kind === 'written') await attached.undo()
      if (fresh.length > 0) await deps.run(['--literal-pathspecs', '-C', lane, 'reset', '-q', '--', ...fresh])
    }
    let committed = 0
    if (dirty.length > 0) {
      const added = await deps.run(['-C', lane, 'add', '-A', '--', ...dirty])
      if (!added.ok) {
        await putBack()
        return { kind: 'failed', detail: detailOf(added) || 'git add failed' }
      }
      committed = dirty.length
    }
    let proof: ProofSent | undefined = attached?.kind === 'none' ? { why: attached.why } : undefined
    if (attached?.kind === 'written') {
      // -f: a repository that ignores dot folders still sends the file it was asked to send.
      const added = await deps.run(['-C', lane, 'add', '-f', '--', `:/${attached.path}`])
      if (!added.ok) { await putBack(); return { kind: 'failed', detail: detailOf(added) || 'git add failed' } }
    }
    const staged = attached?.kind === 'written' && dirty.length === 0 ? !(await deps.run(['-C', lane, 'diff', '--cached', '--quiet'])).ok : dirty.length > 0
    if (staged) {
      const commit = await deps.run(['-C', lane, 'commit', '-m', dirty.length > 0 ? title : `Proof: ${title}`])
      if (!commit.ok) {
        await putBack()
        return { kind: 'refused', reason: commitRefusal(commit) }
      }
    }
    if (attached?.kind === 'written') {
      const now = await contentTree(deps.run, lane, { commit: 'HEAD', without: attached.path })
      proof = { path: attached.path, holds: now.kind === 'ok' && now.tree === attached.tree }
      // Before the push, so a push that fails can be pressed again too.
      if (proof.holds) await attached.settle()
    }

    const pushed = await deps.run(['-C', lane, 'push', '-u', remote, branch], NO_PROMPT)
    if (!pushed.ok) {
      const said = firstLine(pushed.stderr.split('\n').filter((l) => /^(fatal|error|remote):/i.test(l.trim())).join('\n')) || firstLine(pushed.stderr) || 'git push failed'
      return { kind: 'failed', detail: committed > 0 ? `${said} (the reviewed changes were committed on ${branch}; nothing left the Mac)` : said }
    }

    const gh = await ghStanding(lane)
    const compare = compareUrlOf(remoteUrl, base, branch)
    const pushedOnly = (ghError?: string): LanePublishResult => ({
      kind: 'pushed', branch, base, remote, committed, how: ghError === undefined ? finishHow(gh === 'signed-in' ? 'signed-out' : gh) : 'Open the request where the repository is hosted',
      ...(compare === null ? {} : { compareUrl: compare }), ...(ghError === undefined ? {} : { ghError }), ...(proof === undefined ? {} : { proof })
    })
    if (gh !== 'signed-in') return pushedOnly()
    const created = await deps.runGh(ghPrCreateArgs({ branch, base, title, body: req.body }), lane)
    const url = created.ok ? ghPrUrl(created.stdout) : ghExistingPrUrl(created.stderr)
    if (url !== null) return { kind: 'opened', branch, base, url, committed, existing: !created.ok, ...(proof === undefined ? {} : { proof }) }
    return pushedOnly(firstLine(created.stderr) || 'no answer')
  }
}
