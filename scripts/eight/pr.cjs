/* What a pull request into dev must say about itself (M1053, docs/eight/RUN.md).

   Run with:  node scripts/eight/pr.cjs --event <file>   CI, on GitHub's event file
              node scripts/eight/pr.cjs <number>         the same answer, before CI's

   Twelve lanes merge their own pull requests, so two things nobody else will
   catch are checked here, from the pull request's own description:

     Lane: ZL
     Broke it: <who> @ <commit>: <what they tried and what they found>
     Read it: <who> @ <commit>: <what they found>
     Lent by: <lane> <file>, <file>: <what the owner said>

   1. OWNERSHIP. The edit hook sees only the edit tools; a file changed from the
      shell gets past it. Here the changed files are compared with
      docs/eight/ownership.json AS IT IS ON DEV, so a pull request cannot give
      itself a file. A small edit in another lane's file, which its owner has
      said yes to, is recorded with "Lent by" (M1009): the owner's lane and each
      file by its whole path, never a folder or a pattern. The lead's files,
      state files and built files cannot be lent, and "Lane: none" cannot borrow,
      since nobody reviews it.
   2. THE REVIEW RECORD. A change to source was tried by one and read by
      another, on a commit after which no source changed. Merging dev into the
      branch is not such a change, unless the merge needed a hand.

   THE LIMIT. This checks the record, not the review. It calls no model and
   needs no key, and somebody who writes a false record passes.

   WHO IT IS FOR. A branch called claude/... in this repository must name its
   lane, or say "Lane: none" for work outside the run (which may still not touch
   a live lane's file). Dependabot, forks and people have no lane and pass. */
'use strict'
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { spawnSync } = require('node:child_process')

const ROOT = join(__dirname, '..', '..')
const OWNERSHIP = 'docs/eight/ownership.json'

/* Built on dev after each merge (scripts/eight/tables.cjs, scripts/roadmap.cjs).
   A pull request that carries one conflicts with the next. */
const BUILT = ['docs/milestones.md', 'docs/roadmap.md', 'docs/eight/STATUS.md']

/* ---- ownership ------------------------------------------------------------ */

// The edit hook's rule, spelled the same way there: ** crosses folders, * does not.
const matches = (glob, path) => new RegExp('^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  .replace(/\*\*/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$').test(path)

/* Why `lane` may not change `path`, or null. */
const refusal = (own, lane, path, lent = []) => {
  if (lane === 'lead') return null
  if (BUILT.includes(path)) return `${path} is built on dev after the merge. Take dev's copy: git fetch origin dev && git checkout origin/dev -- ${path} (or delete it, if dev has none)`
  const state = /^docs\/eight\/state\/(.+)\.md$/.exec(path)
  if (state && state[1] !== lane) return `${path} is lane ${state[1]}'s state file`
  if (((own.lanes || {})[lane] || []).some((g) => matches(g, path))) return null
  if ((own.lead_only || []).some((g) => matches(g, path))) return `${path} is the lead's`
  const holders = Object.entries(own.lanes || {}).filter(([id, globs]) => id !== lane && globs.some((g) => matches(g, path))).map(([id]) => id)
  const unasked = holders.filter((id) => !lent.some((l) => l.by === id && l.paths.includes(path)))
  return unasked.length ? `${path} belongs to lane ${unasked.join(', ')}. Ask that lane, and with its yes add "Lent by: ${unasked[0]} ${path}: <what they said>"` : null
}

/* ---- the description ------------------------------------------------------ */

/* An answer nobody gave yet: the <...> of an example, a dash, "pending". Without
   this the line a refusal prints would pass as it stands. */
const unsaid = (said) => /^["']?<.*>["']?$/.test(said) || !/\p{L}/u.test(said) || /^["']?(pending|todo|tbd|to do|wip)\b[\s.…"']*$/i.test(said)

const parseBody = (body) => {
  const out = { lane: null, broke: [], read: [], lent: [], badLoans: [], unreadable: [] }
  // The template explains itself in comments; those are not the record.
  // Nor is an example in a code block.
  const text = String(body || '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, '')
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:>\s*)*(?:[-*+]\s+|\d+[.)]\s+|#+\s+)?(?:\[[ xX]\]\s+)?/, '').replace(/[*`]/g, '').trim()
    const lane = /^Lane:\s*([A-Za-z]+)\b/i.exec(line)
    if (lane) { out.lane ??= /^none$/i.test(lane[1]) ? 'none' : /^lead$/i.test(lane[1]) ? 'lead' : lane[1].toUpperCase(); continue }
    const loan = /^Lent by:\s*(.*)$/i.exec(line)
    if (loan && loan[1] && !/^(none|nobody|n\/a|no one|-)[.\s]*$/i.test(loan[1])) {
      const rec = /^([A-Za-z]+)\s+([^:]+):\s*(.+)$/.exec(loan[1])
      const paths = rec ? rec[2].split(/[,\s]+/).filter(Boolean) : []
      // The stars are gone from `line` by now, so a pattern is looked for in what was written.
      if (paths.length === 0 || unsaid(rec[3].trim()) || /[\w./]\*+[\w.]|\/\*/.test(raw)) out.badLoans.push(line)
      else out.lent.push({ by: rec[1].toUpperCase(), paths, said: rec[3].trim() })
      continue
    }
    const kind = /^(Broke|Read) it:\s*(.*)$/i.exec(line)
    if (!kind || !kind[2]) continue
    const rec = /^(.+?)\s*@\s*([0-9a-f]{7,40})\s*:\s*(.+)$/i.exec(kind[2])
    if (!rec || unsaid(rec[3].trim())) { out.unreadable.push(line); continue }
    out[kind[1].toLowerCase()].push({ who: rec[1].trim(), sha: rec[2].toLowerCase(), found: rec[3].trim() })
  }
  return out
}

/* ---- what counts as source ------------------------------------------------- */

/* Words and pictures need no breaker: under docs/, and Markdown at the root, in
   .github/ or a CLAUDE.md. Code and data under docs/ count (a kit template a
   person copies, an ownership map that is a rule). A Markdown file anywhere else
   is a fixture or something the app shows. */
const isSource = (path) => {
  if (path.startsWith('docs/')) return !/\.(md|txt|pdf|png|jpe?g|gif|svg|webp|mp4)$/i.test(path)
  return !(path.endsWith('.md') && (!path.includes('/') || path.startsWith('.github/') || /(^|\/)CLAUDE\.md$/.test(path)))
}

/* ---- the answer ------------------------------------------------------------ */

const FORMAT = 'write it as "Broke it: <who> @ <commit>: <what they found>" and "Read it: <who> @ <commit>: <what they found>"'

/* pr: { body, branch, fork, base }, changed: paths, own: the map on dev,
   staleSince(sha): the source files that changed after that commit, or a
   string saying why the commit cannot be used. */
const judge = ({ pr, changed, own, staleSince, conflict = false }) => {
  const problems = []
  const said = parseBody(pr.body)
  if (pr.base !== 'dev') return { problems, note: `not checked: it goes into ${pr.base}, and lanes merge into dev` }
  if (said.lane === null) {
    if (pr.fork || !/^claude\//.test(pr.branch)) return { problems, note: 'no lane, and none is needed: this is not a lane\'s branch' }
    return { problems: ['the description names no lane. Add a line "Lane: <id>", or "Lane: none" for work outside the run'], note: null }
  }
  const known = [...Object.keys(own.lanes || {}), ...Object.keys(own.finished || {}), 'lead', 'none']
  if (!known.includes(said.lane)) return { problems: [`no lane is called ${said.lane}. ${OWNERSHIP} on dev has ${known.join(', ')}`], note: null }

  if (conflict) return { problems: ['it conflicts with dev, so what it would change cannot be read. Merge dev into the branch first'], note: null }
  for (const path of changed) {
    const why = refusal(own, said.lane, path, said.lane === 'none' ? [] : said.lent)
    if (why) problems.push(why)
  }
  for (const line of said.badLoans) problems.push(`cannot read "${line.slice(0, 80)}": write it as "Lent by: <lane> <file>, <file>: <what the owner said>"`)
  if (said.lane === 'none') return { problems, note: 'outside the run: no review record is asked for' }

  const source = changed.filter(isSource)
  if (source.length === 0) return { problems, note: 'only documents changed: no review record is asked for' }
  for (const line of said.unreadable) problems.push(`cannot read "${line.slice(0, 80)}": ${FORMAT}`)
  const current = {}
  for (const [kind, label] of [['broke', 'Broke it'], ['read', 'Read it']]) {
    const records = said[kind]
    if (records.length === 0) { problems.push(`no "${label}" record: ${FORMAT}`); continue }
    const judged = records.map((r) => ({ r, stale: staleSince(r.sha) }))
    // A second round adds a line; the one that covers the last change counts.
    const good = judged.filter(({ stale }) => Array.isArray(stale) && stale.length === 0).map(({ r }) => r)
    if (good.length) { current[kind] = good; continue }
    const { r, stale } = judged[judged.length - 1]
    problems.push(typeof stale === 'string'
      ? `"${label}" names ${r.sha}, ${stale}`
      : `"${label}" is about ${r.sha}, and source changed after it: ${stale.slice(0, 5).join(', ')}${stale.length > 5 ? ` and ${stale.length - 5} more` : ''}. Have it looked at again`)
  }
  if (current.broke && current.read) {
    const names = (list) => new Set(list.map((r) => r.who.toLowerCase()))
    const both = new Set([...names(current.broke), ...names(current.read)])
    if (both.size < 2) problems.push(`"${current.broke[0].who}" both broke it and read it. They must be two`)
  }
  return { problems, note: `lane ${said.lane}, ${changed.length} files, ${source.length} of them source` }
}

/* ---- git -------------------------------------------------------------------- */

const git = (args, { cwd = ROOT, allow = [0] } = {}) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.error) throw r.error
  if (!allow.includes(r.status)) throw new Error(`git ${args.join(' ')}: ${r.stderr.trim()}`)
  return { out: r.stdout, status: r.status }
}
// -z, so a path with a space or an accent arrives as itself. No renames, so a
// file moved out of another lane's folder shows both ends.
const names = (a, b, cwd) => git(['diff', '--name-only', '--no-renames', '-z', a, b], { cwd }).out.split('\0').filter(Boolean)

/* Everything is asked of the MERGE: the tree dev would hold if this went in
   now. Comparing with a merge base instead blamed a lane for another's file
   when the branch and dev had merged each other twice (two bases, one picked),
   and for a built file the bot had since rewritten. */
const readGit = (dev, head, cwd = ROOT) => {
  // `clash` is a conflict in source; one in a document leaves the source proven.
  const merge = (a, b) => {
    const r = git(['merge-tree', '--write-tree', '--name-only', '-z', a, b], { cwd, allow: [0, 1] })
    const [tree, ...rest] = r.out.split('\0')
    const paths = r.status === 1 ? rest.slice(0, rest.indexOf('')) : []
    return { tree, conflict: r.status === 1, clash: paths.some(isSource) }
  }
  const mergedWith = (commit) => merge(dev, commit)
  const now = mergedWith(head)
  return {
    conflict: now.conflict,
    changed: names(dev, now.tree, cwd),
    own: JSON.parse(git(['show', `${dev}:${OWNERSHIP}`], { cwd }).out),
    staleSince: (sha) => {
      const full = git(['rev-parse', '--verify', '--quiet', `${sha}^{commit}`], { cwd, allow: [0, 1, 128] }).out.trim()
      if (!full) return 'which is not in this repository'
      if (git(['merge-base', '--is-ancestor', full, head], { cwd, allow: [0, 1] }).status !== 0) return 'which is not in this branch. After a rebase or an amend the change must be looked at again; merging dev in keeps the record'
      if (full === git(['rev-parse', head], { cwd }).out.trim()) return []
      // Two ways to ask what the branch holds beyond the reviewed commit, and
      // either one finding nothing is proof there is nothing. Each alone has a
      // false alarm: the first when the reviewed commit no longer merges into
      // today's dev, the second when there are two merge bases. Neither is proof
      // when its own merge had a conflict in source: git still writes a tree then, holding
      // one side, and a lane that kept that side by hand would look untouched.
      const before = mergedWith(full)
      const inDev = names(before.tree, now.tree, cwd).filter(isSource)
      if (!before.clash && !now.clash && inDev.length === 0) return []
      const bases = git(['merge-base', '--all', dev, head], { cwd }).out.trim().split('\n')
      if (bases.length === 1) {
        const r = merge(full, bases[0])
        if (!r.clash && names(r.tree, head, cwd).filter(isSource).length === 0) return []
      }
      return inDev.length ? inDev : 'after which a merge was finished by hand'
    }
  }
}

/* ---- main ------------------------------------------------------------------- */

const fromApi = (number) => {
  const r = spawnSync('gh', ['api', `repos/{owner}/{repo}/pulls/${number}`], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`gh api: ${r.stderr.trim()}`)
  return JSON.parse(r.stdout)
}

const main = (argv) => {
  const at = argv.indexOf('--event')
  const p = at >= 0 ? JSON.parse(readFileSync(argv[at + 1], 'utf8')).pull_request : fromApi(Number(argv[0]) || (() => { throw new Error('give a pull request number') })())
  const pr = { body: p.body, branch: p.head.ref, base: p.base.ref, fork: !p.head.repo || p.head.repo.full_name !== p.base.repo.full_name }
  git(['fetch', '--quiet', '--no-tags', 'origin', '+refs/heads/dev:refs/remotes/origin/dev', `+refs/pull/${p.number}/head:refs/remotes/pull/${p.number}`])
  const { problems, note } = judge({ pr, ...readGit('refs/remotes/origin/dev', p.head.sha) })
  if (note) console.log(note)
  for (const problem of problems) {
    console.log(`NO  ${problem}`)
    // GitHub shows an ::error:: on the pull request itself. %, CR and LF are its escapes.
    if (at >= 0) console.log(`::error::${problem.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')}`)
  }
  if (problems.length === 0) console.log(`ok  pull request ${p.number} can merge as far as this check goes`)
  return problems.length ? 1 : 0
}

module.exports = { matches, refusal, parseBody, isSource, judge, readGit, BUILT }

if (require.main === module) {
  try { process.exitCode = main(process.argv.slice(2)) } catch (error) {
    console.log(`eight/pr.cjs could not answer: ${error.message}`)
    process.exitCode = 1
  }
}
