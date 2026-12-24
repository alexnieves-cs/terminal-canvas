/* Verifies the One zoom run's merge line (lane ZL, docs/eight/RUN.md): what a
   lane's pull request must carry so that nobody has to edit a shared file.
   Run with: node scripts/verify-eight-line.cjs   (npm run check finds it by name)

   Plain node over files on disk and made-up inputs. No git, no network. */
'use strict'
const { readFileSync, readdirSync, mkdtempSync, writeFileSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const ROOT = join(__dirname, '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
const T = require('./eight/tables.cjs')
const own = JSON.parse(read('docs/eight/ownership.json'))

/* ---- the built tables (M1052) -------------------------------------------- */

// A log the builder cannot read still gets a row, named after the file: ugly,
// but present. This is where it is caught, on the pull request that adds it.
{
  const logs = T.logsIn(join(ROOT, 'docs/build-log'))
  const bad = logs.filter((l) => l.problem).map((l) => `docs/build-log/${l.file}: ${l.problem}`)
  const ranges = Object.entries(own.milestones || {}).map(([id, r]) => [id, ...r.split('-').map((x) => Number(x.slice(1)))])
  const seen = new Map()
  for (const l of logs) {
    for (let n = l.from; n <= l.to; n++) {
      if (seen.has(n)) bad.push(`M${n} is claimed by both ${seen.get(n)} and ${l.file}`)
      seen.set(n, l.file)
      if (!ranges.some(([, a, b]) => n >= a && n <= b)) bad.push(`docs/build-log/${l.file}: M${n} is in no lane's range (docs/eight/ownership.json)`)
    }
  }
  ok('table.1 every build log from M1000 on opens with "# M<number>: what it did", names a number in a lane\'s range, and shares it with no other log',
    logs.length > 0 && bad.length === 0, bad.join('; ') || `${logs.length} logs`)
}

{
  const page = read('docs/milestones.md')
  const old = (text) => text.split('\n').filter((l) => !T.isOurs(l)).join('\n')
  const once = T.build()['docs/milestones.md']
  const twice = T.withRows(once, T.rowsOf(T.logsIn(join(ROOT, 'docs/build-log'))))
  ok('table.2 building the milestone table changes only the rows from M1000 on, and building it twice changes nothing',
    old(once) === old(page) && once === twice && once.includes('| M969 |') && once.includes('| M1000 |'), `${once.length} characters`)
}

{
  const dir = mkdtempSync(join(tmpdir(), 'tc-eight-'))
  const put = (name, text) => writeFileSync(join(dir, name), text)
  put('m999-old.md', '# M999: before the run\n')
  put('m1001-good.md', '# M1001: the good one.\n\nBody.\n')
  put('m1002-m1003-two.md', '# M1002-M1003: two in one\n')
  put('m1004-wrong.md', '# M1005: says another number\n')
  put('m1006-none.md', 'No heading\n')
  put('m1007-pipe.md', '# M1007: a | b\n')
  put('m1008-dot.md', '# M1008: .\n')
  put('m1000-m1099-ledger.md', '# a ledger\n')
  const logs = T.logsIn(dir)
  const rows = T.rowsOf(logs)
  rmSync(dir, { recursive: true, force: true })
  const page = T.withRows('| | Scope |\n|---|---|\n| M969 | old |\n| M1001 | by hand |\n\nAfter.\n', rows)
  const flagged = logs.filter((l) => l.problem).map((l) => l.from).join(',')
  ok('table.3 a hand-written row is replaced, a range gives a row each, a ledger and an older log give none, and a log that cannot be read is named and still has a row',
    flagged === '1004,1006,1007,1008' && rows.length === 7 && rows[0] === '| M1001 | The good one. [Log](build-log/m1001-good.md). | ✅ done |' &&
      rows.every((r) => r.split('|').length === 5) && !page.includes('by hand') && page.endsWith('\n\nAfter.\n') && page.indexOf('M969') < page.indexOf('M1001'),
    JSON.stringify({ flagged, rows }))
}

/* ---- the lanes' state files (M1052) --------------------------------------- */

{
  const files = readdirSync(join(ROOT, 'docs/eight/state')).filter((f) => f.endsWith('.md'))
  const known = [...Object.keys(own.lanes || {}), ...Object.keys(own.finished || {}), 'lead']
  const bad = files.flatMap((f) => {
    const id = f.replace(/\.md$/, '')
    if (!known.includes(id)) return [`docs/eight/state/${f}: no lane is called ${id}`]
    const { problem } = T.parseState(read(`docs/eight/state/${f}`))
    return problem ? [`docs/eight/state/${f}: ${problem}`] : []
  })
  ok('state.1 every state file is named for a lane and has a Done and a Next list', bad.length === 0, bad.join('; ') || files.join(' '))
}

{
  const s = T.parseState('# ZX\n\n**Done**\n- one\n- two,\n  carried on\n\n## Next\n1. two\n- [ ] three\n\n**Blocked**\n- Nothing.\n')
  const waits = T.parseState('## Done\n## Next\n## Blocked\n- Nothing merges until ZS lands, so I wait.\n')
  const prose = T.parseState('## Done\n+ a\n## Next\n- b\n\nand then c\n**Blocked**\nWaiting on ZS.\nStill.\n')
  const inline = T.parseState('**Done:** M1, the split\n**Next:** nothing. The file is an import list.\n**Blocked**: waiting\n')
  const empty = ['- Nothing right now.', '- Nothing blocked.', '- None\r', '---', '<!-- nothing\nhere -->', 'n/a', '', '- No blockers.', '- Not blocked.', '- Nothing, all clear.', '- Nothing is blocking me right now.', '-', '* * *'].filter((t) => T.parseState(`## Done\n## Next\n**Blocked**\n${t}\n`).blocked.length)
  const real = ['## Blocked\n- Nothing merges until ZS.', '## Blocked\nNothing works without ZC.', '## Blocked\n- None of it runs.', '## Blocked\n- Nothing from me. ZS must land first.', '## Blocked\n- Nothing. ZS must land first.', '## Blockers\n- ZS', '# Blocked\n- ZS', 'Blocked: ZS', '## Blocked on ZS', '**Blocked by ZC**', '## Blocked (waiting for Alex)']
    .filter((t) => T.parseState(`## Done\n## Next\n${t}\n`).blocked.length !== 1)
  const heads = T.parseState('**Done**\n## Next up\n- real\n**Blocked (none)**\n')
  const short = T.parseState('## Done\n- a\n')
  ok('state.2 both heading styles, wrapped lines, numbers and checkboxes are read; words without a bullet are an item; "Nothing." is an empty list and a sentence that starts with Nothing is not; a missing list is named',
    JSON.stringify([s.done, s.next, s.blocked, s.problem]) === JSON.stringify([['one', 'two, carried on'], ['two', 'three'], [], null]) &&
      JSON.stringify([prose.done, prose.next, prose.blocked]) === JSON.stringify([['a'], ['b', 'and then c'], ['Waiting on ZS. Still.']]) &&
      waits.blocked.length === 1 && /no next list/.test(short.problem || '') && empty.length === 0 && real.length === 0 && JSON.stringify([heads.next, heads.blocked]) === JSON.stringify([['real'], []]) &&
      JSON.stringify([inline.done, inline.next, inline.blocked, inline.problem]) === JSON.stringify([['M1, the split'], [], ['waiting'], null]),
    JSON.stringify({ s, waits, short, empty, real, heads }))
}

{
  const flow = read('.github/workflows/roadmap.yml')
  ok('table.4 the tables are rebuilt on dev when a log or a state file lands, starting again from dev on every try, and only the built files are committed',
    /branches: \[dev\]/.test(flow) && /docs\/build-log\/\*\*/.test(flow) && /docs\/eight\/\*\*/.test(flow) &&
      /git reset --hard FETCH_HEAD\n\s+node scripts\/eight\/tables\.cjs\n\s+node scripts\/roadmap\.cjs/.test(flow) &&
      /built='docs\/milestones\.md docs\/eight\/STATUS\.md docs\/roadmap\.md'/.test(flow) && !/git add (-A|\.)/.test(flow))
}

/* ---- the pull request (M1053) ---------------------------------------------- */

const P = require('./eight/pr.cjs')
const { spawnSync } = require('node:child_process')
const MAP = {
  lanes: { ZA: ['src/a/**', 'scripts/one.cjs'], ZB: ['src/b/*.ts'] },
  finished: { ZF: ['src/f/**'] },
  lead_only: ['docs/eight/ownership.json']
}
const GOOD = 'Lane: ZA\nBroke it: breaker @ abc1234: tried ten shapes, two crashed\nRead it: critic @ abc1234: nothing wrong\n'
const ask = (over = {}) => P.judge({
  pr: { body: GOOD, branch: 'claude/x', fork: false, base: 'dev', ...over.pr },
  changed: over.changed || ['src/a/x.ts'], own: MAP, conflict: over.conflict, staleSince: over.staleSince || (() => [])
}).problems
const says = (problems, ...words) => problems.length === words.length && words.every((w, i) => problems[i].includes(w))

{
  const wrong = []
  const want = (name, pass) => { if (!pass) wrong.push(name) }
  want('its own file', ask().length === 0)
  want('a file nobody owns', ask({ changed: ['src/open.ts'] }).length === 0)
  want('another lane\'s file', says(ask({ changed: ['src/b/x.ts'] }), 'belongs to lane ZB'))
  want('* stops at a folder', ask({ changed: ['src/b/deep/x.ts'] }).length === 0)
  want('a finished lane\'s file is free', ask({ changed: ['src/f/x.ts'] }).length === 0)
  want('the lead\'s file', says(ask({ changed: ['docs/eight/ownership.json'] }), 'the lead\'s'))
  want('another lane\'s state', says(ask({ changed: ['docs/eight/state/ZB.md'] }), 'lane ZB\'s state file'))
  want('its own state', ask({ changed: ['docs/eight/state/ZA.md'] }).length === 0)
  want('a built file', P.BUILT.every((f) => says(ask({ changed: [f] }), 'built on dev')))
  want('the lead may', ask({ pr: { body: GOOD.replace('ZA', 'lead') }, changed: ['src/b/x.ts', 'docs/eight/ownership.json'] }).length === 0)
  want('no lane at all is not a way in', says(ask({ pr: { body: 'Lane: none' }, changed: ['src/b/x.ts'] }), 'belongs to lane ZB'))
  want('no lane, free file', ask({ pr: { body: 'Lane: none' }, changed: ['src/open.ts'] }).length === 0)
  want('words after the lane', ask({ pr: { body: GOOD.replace('ZA', 'ZA (styling)') } }).length === 0)
  want('a lane nobody has', says(ask({ pr: { body: 'Lane: ZQ' } }), 'no lane is called ZQ'))
  want('a claude branch that names none', says(ask({ pr: { body: 'hello' } }), 'names no lane'))
  want('the template left as it came', says(ask({ pr: { body: read('.github/pull_request_template.md') } }), 'names no lane'))
  want('dependabot', ask({ pr: { body: 'Bumps x', branch: 'dependabot/npm/x' }, changed: ['src/b/x.ts'] }).length === 0)
  want('a person\'s fork', ask({ pr: { body: null, branch: 'claude/x', fork: true }, changed: ['src/b/x.ts'] }).length === 0)
  want('into main', ask({ pr: { body: '', base: 'main' } }).length === 0)
  ok('pr.owner.1 a lane may change its own files and open ones, never another live lane\'s, the lead\'s, another\'s state file or a built one; outside pull requests pass', wrong.length === 0, wrong.join('; '))
}

{
  const wrong = []
  const want = (name, pass) => { if (!pass) wrong.push(name) }
  const lent = (line, changed = ['src/b/x.ts'], lane = 'ZA') => ask({ pr: { body: GOOD.replace('ZA', lane) + line + '\n' }, changed })
  want('a file its owner lent', lent('Lent by: ZB src/b/x.ts: yes, two lines').length === 0)
  want('two of them, in Markdown dress', lent('- **Lent by:** ZB `src/b/x.ts`, `src/b/y.ts`: "yes"', ['src/b/x.ts', 'src/b/y.ts']).length === 0)
  want('a loan covers only the file it names', says(lent('Lent by: ZB src/b/y.ts: yes'), 'src/b/x.ts belongs to lane ZB'))
  want('a pattern or a folder is not a loan', ['src/b/*.ts', 'src/b/**', 'src/b/', 'src/b'].every((g) => lent(`Lent by: ZB ${g}: yes`).some((p) => p.includes('src/b/x.ts belongs to lane ZB'))))
  want('only its owner can lend it', says(lent('Lent by: ZA src/b/x.ts: my own yes'), 'belongs to lane ZB') && says(lent('Lent by: lead src/b/x.ts: yes'), 'belongs to lane ZB'))
  want('the lead\'s files, a state file and a built one are never lent', ['docs/eight/ownership.json', 'docs/eight/state/ZB.md', ...P.BUILT].every((f) => lent(`Lent by: ZB ${f}: yes`, [f]).length === 1))
  want('what the owner said is part of it', lent('Lent by: ZB src/b/x.ts').some((p) => p.includes('cannot read "Lent by')) && lent('Lent by: ZB src/b/x.ts:').some((p) => p.includes('cannot read "Lent by')))
  want('a loan in a comment is not one', says(lent('<!-- Lent by: ZB src/b/x.ts: yes -->'), 'belongs to lane ZB'))
  want('a loan is not a review', says(ask({ pr: { body: 'Lane: ZA\nLent by: ZB src/b/x.ts: yes' }, changed: ['src/b/x.ts'] }), 'no "Broke it"', 'no "Read it"'))
  want('work with no lane has no review, so it cannot borrow', says(ask({ pr: { body: 'Lane: none\nLent by: ZB src/b/x.ts: yes' }, changed: ['src/b/x.ts'] }), 'belongs to lane ZB'))
  const printed = /"(Lent by: .*>)"/.exec(lent('')[0])
  want('the line a refusal prints does not pass until it is filled in', printed !== null && lent(printed[1]).length === 2 && lent(printed[1].replace(/<.*>/, 'yes, two lines')).length === 0)
  want('an answer nobody gave', ['""', '-', '...', '<yes>', 'pending', 'TODO.'].every((a) => lent(`Lent by: ZB src/b/x.ts: ${a}`).length === 2))
  want('a pattern beside a name', lent('Lent by: ZB src/b/*x.ts: yes').length === 2 && lent('Lent by: ZB src/b/x*.ts: yes').length === 2)
  want('nothing borrowed, said out loud', ['none', 'n/a', 'None.', '-'].every((a) => lent(`Lent by: ${a}`, ['src/a/x.ts']).length === 0))
  ok('pr.lent.1 another lane\'s file passes when its owner lent it, named by its whole path and with what the owner said; never the lead\'s, a state file or a built one', wrong.length === 0, wrong.join('; '))
}

{
  const wrong = []
  const want = (name, pass) => { if (!pass) wrong.push(name) }
  const body = (text) => ({ pr: { body: text } })
  want('no record', says(ask(body('Lane: ZA')), 'no "Broke it"', 'no "Read it"'))
  want('half a record', says(ask(body('Lane: ZA\nBroke it: b @ abc1234: x')), 'no "Read it"'))
  want('one of them twice', says(ask(body('Lane: ZA\nBroke it: Bo @ abc1234: x\nRead it: bo @ abc1234: y')), 'They must be two'))
  want('no commit', says(ask(body('Lane: ZA\nBroke it: bo, all fine\nRead it: c @ abc1234: y')), 'cannot read', 'no "Broke it"'))
  want('nothing found is not said', says(ask(body('Lane: ZA\nBroke it: bo @ abc1234:\nRead it: c @ abc1234: y')), 'cannot read', 'no "Broke it"'))
  want('a review still pending', says(ask(body('Lane: ZA\nBroke it: b @ abc1234: pending\nRead it: c @ abc1234: <what they found>')), 'cannot read', 'cannot read', 'no "Broke it"', 'no "Read it"'))
  want('a review that found a pending thing', ask(body('Lane: ZA\nBroke it: b @ abc1234: pending rows stay, fine\nRead it: c @ abc1234: y')).length === 0)
  want('old commit', says(ask({ staleSince: () => ['src/a/x.ts'] }), 'source changed after it', 'source changed after it'))
  want('lost commit', says(ask({ staleSince: () => 'which is gone' }), 'which is gone', 'which is gone'))
  const round = GOOD + 'Broke it: breaker @ def5678: again, held\nRead it: critic @ def5678: fine\n'
  want('a second round covers the first', ask({ ...body(round), staleSince: (sha) => (sha === 'def5678' ? [] : ['src/a/x.ts']) }).length === 0)
  want('in any order', ask({ ...body(round), staleSince: (sha) => (sha === 'abc1234' ? [] : ['src/a/x.ts']) }).length === 0)
  want('Markdown dress', ask(body('- **Lane:** `ZA`\r\n- **Broke it:** b @ `ABC1234`: x\r\n- **Read it:** c @ `abc1234`: y')).length === 0)
  want('a heading, a quote, a number, a tick', ask(body('## Lane: ZA\n> Broke it: b @ abc1234: x\n1. [x] Read it: c @ abc1234: y')).length === 0)
  want('a code block is an example', ask(body('```\nLane: ZB\n```\n' + GOOD + '```\nRead it: z\n```\n')).length === 0)
  want('a conflict is said first', says(ask({ conflict: true, changed: ['src/b/x.ts'] }), 'conflicts with dev'))
  want('a record inside a comment', says(ask(body('Lane: ZA\n<!--\n' + GOOD + '-->')), 'no "Broke it"', 'no "Read it"'))
  want('documents alone', ask({ ...body('Lane: ZA'), changed: ['docs/a.md', 'README.md', 'src/renderer/CLAUDE.md'] }).length === 0)
  want('an ownership map is a rule', P.isSource('docs/eight/ownership.json') && P.isSource('scripts/fixtures/a.md') && P.isSource('.github/workflows/line.yml') && !P.isSource('docs/a/b.png') && P.isSource('docs/kits/template/panel.ts'))
  ok('pr.record.1 a source change needs a breaker and a reader who are two, each on a commit no source changed after, and each saying what they found; a comment is not a record', wrong.length === 0, wrong.join('; '))
}

// The half a made-up staleSince cannot show: real commits, dev moving under the
// branch, a merge that was clean and one that somebody had to finish by hand.
{
  const dir = mkdtempSync(join(tmpdir(), 'tc-eight-git-'))
  let when = ''
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: dir, encoding: 'utf8', env: when ? { ...process.env, GIT_COMMITTER_DATE: when } : process.env })
    if (r.status !== 0 && args[0] !== 'merge') throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
    return r.stdout.trim()
  }
  const { mkdirSync } = require('node:fs')
  const put = (name, text) => { mkdirSync(join(dir, name, '..'), { recursive: true }); writeFileSync(join(dir, name), text) }
  const commit = (message) => { git('add', '-A'); git('commit', '-qm', message); return git('rev-parse', 'HEAD') }
  let got = null
  let err = null
  try {
    git('init', '-q', '-b', 'dev')
    put('docs/eight/ownership.json', JSON.stringify(MAP)); put('src/a.ts', '1\n2\n3\n4\n5\n6\n7\n8\n9\n'); put('src/dev.ts', 'a\n')
    const root = commit('root')
    git('checkout', '-qb', 'lane')
    put('src/a.ts', 'mine\n2\n3\n4\n5\n6\n7\n8\n9\n'); put('docs/eight/ownership.json', JSON.stringify({ lanes: { ZA: ['**'] } }))
    const seen = commit('the work')
    const at = (head) => P.readGit('dev', head, dir)
    const fresh = at('lane').staleSince(seen)
    put('docs/note.md', 'x'); const note = at(commit('a note')).staleSince(seen)
    git('checkout', '-q', 'dev'); put('src/dev.ts', 'b\n'); put('src/a.ts', '1\n2\n3\n4\n5\n6\n7\n8\ntheirs\n'); commit('dev moves')
    git('checkout', '-q', 'lane'); git('merge', '-q', '--no-edit', 'dev')
    const merged = at(git('rev-parse', 'HEAD'))
    const clean = merged.staleSince(seen)
    const before = at('lane').staleSince(root)
    git('checkout', '-q', 'dev'); put('src/a.ts', 'clash\n2\n3\n4\n5\n6\n7\n8\ntheirs\n'); commit('dev clashes')
    git('checkout', '-q', 'lane'); git('merge', '-q', '--no-edit', 'dev'); put('src/a.ts', 'by hand\n2\n3\n4\n5\n6\n7\n8\ntheirs\n')
    const hand = at(commit('merge by hand')).staleSince(seen)
    const kept = git('rev-parse', 'HEAD')
    git('mv', 'src/dev.ts', 'src/moved é.ts'); const moved = at(commit('move'))
    got = { fresh, note, clean, before, hand, lost: moved.staleSince('0123456789abcdef'), notMine: moved.staleSince(git('rev-parse', 'dev')), changed: moved.changed, mergedChanged: merged.changed, map: Object.keys(moved.own.lanes).join() }
    // dev and a branch that merged each other: two merge bases, and only the
    // branch's own file is its change.
    git('checkout', '-qb', 'cross', root); put('src/own.ts', 'x'); const c1 = commit('own')
    git('checkout', '-qb', 'dev2', 'dev'); put('src/b/y.ts', 'other lane'); const d1 = commit('other lane'); git('merge', '-q', '--no-edit', c1)
    git('checkout', '-q', 'cross'); git('merge', '-q', '--no-edit', d1); const met = git('rev-parse', 'HEAD'); put('src/own.ts', 'y'); const c2 = commit('more')
    const cross = P.readGit('dev2', c2, dir)
    got.bases = git('merge-base', '--all', 'dev2', c2).split('\n').length
    got.cross = cross.changed
    // Merging dev in is not work here either, whichever of the two bases git names.
    got.crossed = [c1, d1].map((sha) => P.readGit('dev2', met, dir).staleSince(sha))
    // Not merged yet, and it cannot be: said as a conflict.
    got.conflict = at(seen).conflict; got.clear = at(kept).conflict
    // The branch of a squashed pull request, used again. The reviewed commit clashes
    // with what dev has since done to the squashed lines; the branch does not.
    git('checkout', '-qb', 'dev3', root); git('checkout', '-qb', 'again', root); put('src/a.ts', 'one\n2\n3\n4\n5\n6\n7\n8\n9\n'); commit('first')
    git('checkout', '-q', 'dev3'); put('src/a.ts', 'one\n2\n3\n4\n5\n6\n7\n8\n9\n'); commit('squashed')
    git('checkout', '-q', 'again'); put('src/own.ts', 'x'); const reviewed = commit('second'); git('merge', '-q', '--no-edit', 'dev3'); const tip = git('rev-parse', 'HEAD')
    git('checkout', '-q', 'dev3'); put('src/a.ts', 'later\n2\n3\n4\n5\n6\n7\n8\n9\n'); commit('dev edits it')
    got.reused = P.readGit('dev3', tip, dir).staleSince(reviewed)
    // The reviewed commit edits a file dev deletes; the lane keeps it by hand. No
    // new text, but a decision nobody read.
    git('checkout', '-qb', 'dev4', root); git('rm', '-q', 'src/a.ts'); commit('gone')
    git('checkout', '-qb', 'keeps', root); put('src/a.ts', 'edited\n'); const edited = commit('edit'); git('merge', '-q', '-s', 'ours', '--no-edit', 'dev4')
    got.keeps = P.readGit('dev4', git('rev-parse', 'HEAD'), dir).staleSince(edited)
    // Both sides edit the same document: finished by hand, and no source in it.
    git('checkout', '-qb', 'dev6', root); put('docs/n.md', 'theirs\n'); commit('note')
    git('checkout', '-qb', 'words', root); put('docs/n.md', 'ours\n'); put('src/own.ts', 'x'); const seen6 = commit('work')
    git('merge', '-q', '-s', 'ours', '--no-edit', 'dev6'); put('docs/n.md', 'both\n'); git('add', '-A'); git('commit', '-q', '--amend', '--no-edit')
    got.words = P.readGit('dev6', git('rev-parse', 'HEAD'), dir).staleSince(seen6)
    // Landed by a merge commit, then dev's own fix undone: two bases, and the
    // comparison with one of them sees nothing.
    git('checkout', '-qb', 'dev5', root); put('src/open.ts', 'fixed'); const fix = commit('fix')
    git('checkout', '-qb', 'undoes', root); put('src/own.ts', 'x')
    // git names the newer base first, and the case is about the reviewed one.
    when = '2040-01-01T00:00:00Z'; const seen5 = commit('work'); when = ''
    git('checkout', '-q', 'dev5'); git('merge', '-q', '--no-ff', '--no-edit', seen5)
    git('checkout', '-q', 'undoes'); git('merge', '-q', '--no-ff', '-s', 'ours', '--no-edit', fix)
    got.undoes = P.readGit('dev5', git('rev-parse', 'HEAD'), dir).staleSince(seen5)
    git('checkout', '-qb', 'rebased', 'dev'); put('src/a.ts', 'mine\n'); got.rebased = at(commit('again')).staleSince(seen)
  } catch (e) { err = e.message }
  rmSync(dir, { recursive: true, force: true })
  const is = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  ok('pr.git.1 over real commits: a later document or a clean merge of dev keeps the record, a merge finished by hand or a commit from before the work does not, a rebased or unknown commit is refused, a move shows both ends, two merge bases blame nobody for another\'s file, a conflict is known, and the map is dev\'s',
    err === null && got && is(got.fresh, []) && is(got.note, []) && is(got.clean, []) && got.before.includes('src/a.ts') && is(got.hand, ['src/a.ts']) &&
      /not in this repository/.test(got.lost) && /not in this branch/.test(got.rebased) && got.changed.includes('src/dev.ts') && got.changed.includes('src/moved é.ts') &&
      !got.mergedChanged.includes('src/dev.ts') && got.bases === 2 && is(got.cross, ['src/own.ts']) && is(got.crossed, [[], []]) && is(got.reused, []) && /by hand/.test(got.keeps) && is(got.undoes, ['src/open.ts']) && is(got.words, []) && got.conflict === true && got.clear === false && got.map === 'ZA,ZB',
    err || JSON.stringify(got))
}

// Two copies of the ownership rule, the edit hook's and the pull request's. A
// lane told yes while editing and no after pushing has done the work twice.
{
  const paths = ['src/renderer/styles.css', 'scripts/verify-meta.cjs', 'docs/eight/RUN.md', 'src/shared/rooms/a/b.ts', 'README.md', '.claude/hooks/new.sh', 'docs/eight/state/ZL.md', ...P.BUILT]
  const differ = []
  for (const lane of Object.keys(own.lanes || {})) {
    // Its first claim too, so every lane is asked about a file it may change.
    for (const path of [...paths, own.lanes[lane][0].replace(/\*+/g, 'x')]) {
      const hook = spawnSync('bash', [join(ROOT, '.claude/hooks/guard-paths.sh')], {
        input: JSON.stringify({ tool_input: { file_path: join(ROOT, path) } }), env: { ...process.env, RD_LANE: lane, CLAUDE_PROJECT_DIR: ROOT }, encoding: 'utf8'
      }).status === 0
      if (hook !== (P.refusal(own, lane, path) === null)) differ.push(`${lane} ${path}: the hook says ${hook ? 'yes' : 'no'}`)
    }
  }
  ok('pr.hook.1 the edit hook and the pull request check give one answer for one lane and file', differ.length === 0, differ.join('; ') || `${Object.keys(own.lanes || {}).length} live lanes`)
}

{
  const flow = read('.github/workflows/line.yml')
  const template = read('.github/pull_request_template.md')
  ok('pr.wired.1 the line runs on every pull request into dev and again when its description changes, with dev\'s copy of the checker, read-only, nothing in it skipped or forgiven, and no description in a command; the template shows the record',
    /types: \[opened, edited, synchronize, reopened\]/.test(flow) && /branches: \[dev\]/.test(flow) && /ref: dev\n/.test(flow) && /fetch-depth: 0/.test(flow) &&
      /permissions:\n  contents: read\n/.test(flow) && !/write|continue-on-error|^\s*(- )?if:|\|\|/m.test(flow.replace(/#.*/g, '')) && !/\$\{\{[^}]*(body|title|head\.ref)/.test(flow) &&
      /--event "\$GITHUB_EVENT_PATH"/.test(flow) && ['Lane:', 'Broke it:', 'Read it:'].every((w) => template.includes(w)))
}

/* ---- npm run eight (M1054) --------------------------------------------------- */

{
  const E = require('./eight/index.cjs')
  const run = (status, conclusion, sha) => ({ status, conclusion, head_sha: sha.repeat(8), html_url: 'u' })
  const dev = [
    E.devLine([run('completed', 'success', 'a')]), E.devLine([run('completed', 'failure', 'b'), run('completed', 'success', 'a')]),
    E.devLine([run('in_progress', null, 'c'), run('completed', 'cancelled', 'b'), run('completed', 'success', 'a')]), E.devLine([run('completed', 'cancelled', 'a')]), E.devLine([])
  ]
  const word = (...runs) => E.checkWord(runs.map(([id, status, conclusion]) => ({ id, name: 'verify', status, conclusion })), 'verify')
  const words = [word(), word([1, 'queued', null]), word([1, 'completed', 'failure'], [2, 'completed', 'success']), word([2, 'completed', 'cancelled'])].join()
  const lane = E.laneText({ id: 'ZA', name: 'A', finished: false, state: { done: ['x'], next: [], blocked: ['waits'] } }, [7])
  ok('eight.1 dev is green or red by its last finished run and unknown without one, a cancelled run is no answer, a check that has not started is not a pass, and a blocked lane says so',
    /GREEN at aaaaaaaa /.test(dev[0]) && /RED at bbbbbbbb/.test(dev[1]) && /GREEN at aaaaaaaa, and a newer run is going/.test(dev[2]) && /unknown/.test(dev[3]) && /unknown/.test(dev[4]) &&
      words === 'none,running,passed,failed' && /open: #7/.test(lane) && /BLOCKED: waits/.test(lane), JSON.stringify({ dev, words, lane }))
}

const failed = results.filter((r) => !r.pass)
console.log(`${results.length - failed.length}/${results.length} passed`)
if (failed.length) console.log('FAILED: ' + failed.map((f) => f.n).join(', '))
process.exit(failed.length ? 1 : 0)
