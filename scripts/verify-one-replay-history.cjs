/* M1211. Every file at every step of a change, from the conversations and git. Run with
   `npm run affected -- scripts/verify-one-replay-history.cjs`.

   The room here is a real repository: agents' edits are made on disk and written into conversations as the CLIs write
   them, the app commits at each hand-over, and a copy of the truth is kept beside it. What is worked out has to be that
   truth at every step, or say that it does not know. */
'use strict'
const { buildSync } = require('esbuild')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join, dirname } = require('node:path')
const ROOT = join(__dirname, '..')
const results = []
const ok = (name, pass, detail = '') => { results.push([name, pass === true]); console.log(`${pass === true ? 'PASS' : 'FAIL'}  ${name}${detail === '' || pass === true ? '' : ` — ${detail}`}`) }
const out = join(tmpdir(), `tc-one-replay-history-${process.pid}.cjs`)
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/renderer/one/proof/history'
    export { createReplayGit, foldersOf } from './src/main/replay-git'
    export { underFolder, replayRequestFrom } from './src/shared/replay'
    export { walkOf, typedOf } from './src/renderer/one/proof/steps'
    export { createGitRunner } from './src/main/git-runner'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, logLevel: 'error'
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-one-replay-')))
const run = T.createGitRunner({ bin: () => 'git', env: () => process.env, gitPath: () => 'git' })
let clock = 1_800_000_000_000

/** A repository, a lane in it, and somebody typing in the lane. */
function room(name, files) {
  const root = join(base, name), lane = join(base, `${name}-lane`)
  fs.mkdirSync(root)
  const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_COMMITTER_DATE: `${Math.floor(clock / 1000)} +0000`, GIT_AUTHOR_DATE: `${Math.floor(clock / 1000)} +0000` } }).trim()
  g(root, 'init', '-q', '-b', 'main'); g(root, 'config', 'core.autocrlf', 'false')
  const put = (at, f, text) => { fs.mkdirSync(dirname(join(at, f)), { recursive: true }); fs.writeFileSync(join(at, f), text) }
  for (const [f, t] of Object.entries(files)) put(root, f, t)
  g(root, 'add', '-A'); g(root, 'commit', '-qm', 'base')
  g(root, 'worktree', 'add', '-q', '-b', 'task', lane)
  const r = { root, lane, g, put, base: g(root, 'rev-parse', 'HEAD'), turns: [], truth: [], n: 0 }
  const now = () => Object.fromEntries(execFileSync('git', ['-C', lane, 'ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8' }).split('\0').filter((f) => f !== '' && fs.existsSync(join(lane, f))).map((f) => [f, fs.readFileSync(join(lane, f), 'latin1')]))
  r.tool = (tool, input, result = 'ok', isError = false, ms = 1500) => {
    const id = `u${(r.n += 1)}`
    r.turns.push({ id: `a${id}`, role: 'assistant', at: (clock += ms), blocks: [{ type: 'tool_use', id, name: tool, input }] }, { id: `r${id}`, role: 'user', at: (clock += 5), blocks: [{ type: 'tool_result', toolUseId: id, content: result, isError }] })
    if (!isError && tool !== 'Bash') r.truth.push({ at: clock, files: now(), tool })
  }
  r.edit = (f, old, text, o = {}) => { const p = join(lane, f), was = fs.readFileSync(p, 'latin1'); if (!was.includes(old)) throw new Error(`${f} has no ${old}`); fs.writeFileSync(p, o.all ? was.replaceAll(old, () => text) : was.replace(old, () => text), 'latin1'); r.tool('Edit', { file_path: p, old_string: old, new_string: text, ...(o.all ? { replace_all: true } : {}) }, 'ok', false, o.ms) }
  r.write = (f, text) => { put(lane, f, text); r.tool('Write', { file_path: join(lane, f), content: text }) }
  r.commit = (msg = 'as it was handed on', ms = 1200) => { clock += ms; g(lane, 'add', '-A'); g(lane, 'commit', '-qm', msg) }
  r.read = async (o = {}) => {
    const typed = T.typedOf(T.walkOf([{ kind: 'assigned', at: 0, by: 'lead', agent: 'p:1', panelId: '1' }], () => r.turns, Infinity)).typed
    const git = await T.createReplayGit({ run, roots: () => [root] })({ base: r.base, read: Infinity, lane, edited: typed.map((t) => t.path), ...o })
    if (git.kind !== 'read') return { git, typed }
    return { git, typed, h: T.historyOf(git, typed, (p) => T.underFolder(p, git.folders)) }
  }
  return r
}
/** Wherever the answer is a text, it is the truth's; and how often it was one. */
function against(r, { h, typed }) {
  const wrong = []; let known = 0, lost = 0
  h.moments.forEach((m, order) => {
    if (!('edit' in m)) return
    const t = r.truth.find((x) => x.at === typed[m.edit].at)
    for (const p of h.paths) {
      const is = h.stood(p, order)
      if (is !== null && 'not' in is) { lost += 1; continue }
      known += 1
      if ((is === null ? undefined : is.text) !== t.files[p]) wrong.push([order, p, is, t.files[p]])
    }
  })
  return { wrong, known, lost }
}
const endsRight = (h, at, g, tip) => h.paths.every((p) => { const is = h.stood(p, h.moments.length - 1); let git = null; try { git = execFileSync('git', ['-C', at, 'show', `${tip}:${p}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }) } catch { /* it is gone */ } return is === null ? git === null : is.text === git })

async function main() {
  /* ── A change as a room makes one ── */
  const r = room('real', { 'src/a.ts': 'one\ntwo\nthree\n', 'src/gone.ts': 'old\n', 'win.txt': 'a\r\nb\r\nc\r\n', 'other.ts': 'theirs\n', 'data.json': '{"n":1}\n' })
  r.edit('src/a.ts', 'two', 'TWO $& $1'); r.write('src/new.ts', 'export const a = 1\n'); r.edit('src/new.ts', '1', '2')
  r.tool('Edit', { file_path: join(r.lane, 'src/a.ts'), old_string: 'x', new_string: 'y' }, 'String not found', true)
  { fs.writeFileSync(join(r.lane, 'win.txt'), 'a\r\nB\r\nB2\r\nc\r\n'); r.tool('Edit', { file_path: join(r.lane, 'win.txt'), old_string: 'b\nc', new_string: 'B\nB2\nc' }) }
  r.commit()
  fs.writeFileSync(join(r.lane, 'src/new.ts'), 'export const a = 2\nexport const b = 0\n'); r.tool('Edit', { changes: [{ path: 'src/new.ts' }] }, '--- a/src/new.ts\n+++ b/src/new.ts\n@@ -1 +1,2 @@\n export const a = 2\n+export const b = 0\n')
  r.write('test/new.test.ts', 'expect(a).toBe(3)\n'); r.commit('A failing test')
  r.edit('src/new.ts', 'a = 2', 'a = 3', { ms: 10 }); fs.rmSync(join(r.lane, 'src/gone.ts')); r.tool('apply_patch', { input: '*** Begin Patch\n*** Delete File: src/gone.ts\n*** End Patch' })
  r.commit()
  const open = await r.read(), oa = against(r, open), tip = r.g(r.lane, 'rev-parse', 'HEAD')
  ok('one-replay-history.real.1 every file at every edit is what was on the disk: written, edited, patched, removed, with Windows line ends and `$&` in it; an edit that failed is none', oa.wrong.length === 0 && oa.lost === 0 && oa.known > 30 && open.h.holes.length === 0, say([oa, open.h.holes]))
  ok('one-replay-history.real.2 it begins with nothing changed and ends on exactly what git has', open.h.paths.every((p) => say(open.h.stood(p, -1)) === say(open.h.base(p, -1))) && endsRight(open.h, r.lane, r.g, tip) && open.git.tip === tip && !open.h.paths.includes('other.ts'), say(open.h.paths))

  // Accepted, with something else landed beside it, and the folder and the branch gone.
  r.put(r.root, 'beside.ts', 'not ours\n'); r.g(r.root, 'add', '-A'); r.g(r.root, 'commit', '-qm', 'beside')
  r.g(r.root, 'merge', '-q', '--no-ff', '-m', 'Merge task', 'task'); const merged = r.g(r.root, 'rev-parse', 'HEAD')
  r.g(r.root, 'worktree', 'remove', '--force', r.lane); r.g(r.root, 'branch', '-D', 'task')
  for (const [how, lane] of [['known', r.lane], ['not known any more', undefined]]) {
    const later = await r.read({ merged, lane }), la = later.h === undefined ? null : against(r, later)
    ok(`one-replay-history.gone.1 accepted, and its folder removed and ${how}: the same history, without what landed beside it`, la !== null && la.wrong.length === 0 && la.lost === 0 && la.known === oa.known && later.git.tip === tip && say(later.h.paths) === say(open.h.paths), say(la ?? later.git))
  }
  const none = await r.read({ merged: 'f'.repeat(40) })
  ok('one-replay-history.gone.2 a merge the repository does not have is said, not guessed', none.git.kind === 'gone' && none.git.reason !== '', say(none.git))

  /* ── What the record does not have ── */
  const w = room('holes', { 'a.ts': 'a\nb\nc\n', 'b.ts': 'x\n', 'c.ts': 'q\n' })
  w.edit('a.ts', 'a\n', 'A\n')
  fs.writeFileSync(join(w.lane, 'a.ts'), 'A\nformatted\nC2\n'); w.tool('Bash', { command: 'npm run format' })
  w.edit('a.ts', 'formatted', 'mine'); w.edit('a.ts', 'mine', 'mine too'); w.edit('b.ts', 'x', 'y'); w.commit()
  w.edit('a.ts', 'C2', 'C3'); fs.writeFileSync(join(w.lane, 'c.ts'), 'by hand\n'); w.commit()
  w.write('b.ts', 'z\n'); fs.writeFileSync(join(w.lane, 'b.ts'), 'by hand\n'); w.tool('Edit', { changes: [{ path: join(w.lane, 'b.ts') }] }, ''); w.write('b.ts', 'whole\n'); w.commit()
  const hw = await w.read(), wa = against(w, hw)
  const states = hw.h.moments.map((_, o) => { const s = hw.h.stood('a.ts', o); return s !== null && 'not' in s ? s.not : 'text' })
  ok('one-replay-history.hole.1 where a command or a person changed a file, what the edits cannot say is unknown and never made up, and it is known again at the next commit', wa.wrong.length === 0 && say(states.slice(0, 6)) === say(['text', 'lost', 'lost', 'lost', 'text', 'text']), say([wa.wrong, states]))
  ok('one-replay-history.hole.2 each is named at the commit that shows it, with the files', say(hw.h.holes.map((x) => x.paths)) === say([['a.ts'], ['c.ts']]) && hw.h.holes.every((x) => 'commit' in hw.h.moments[x.order]) && endsRight(hw.h, w.lane, w.g, 'HEAD'), say(hw.h.holes))

  /* ── The other branch brought in, and typing in the second of a commit ── */
  const u = room('behind', { 'a.ts': 'one\ntwo\nthree\nfour\nfive\n', 'far.ts': 'far\n' })
  u.edit('a.ts', 'one', 'ONE'); u.commit()
  u.put(u.root, 'a.ts', 'one\ntwo\nthree\nfour\nFIVE\n'); u.put(u.root, 'far.ts', 'moved on\n'); u.g(u.root, 'commit', '-qam', 'theirs')
  clock += 1000; u.g(u.lane, 'merge', '-q', '--no-ff', '-m', 'Bring main in', 'main')
  u.edit('a.ts', 'two', 'TWO'); u.commit()
  const hu = await u.read(), ua = against(u, hu), end = hu.h.moments.length - 1
  ok('one-replay-history.behind.1 what the other branch brought is not a hole and not this change: the file has both, the change is counted from the new place, and their file is left out', ua.wrong.length === 0 && ua.lost === 0 && hu.h.holes.length === 0 && say(hu.h.paths) === say(['a.ts']) && hu.h.base('a.ts', 0).text.includes('five') && hu.h.base('a.ts', end).text.includes('FIVE') && hu.h.stood('a.ts', end).text === 'ONE\nTWO\nthree\nfour\nFIVE\n', say([ua, hu.h.holes, hu.h.paths]))
  const f = room('fast', { 'a.ts': '0\n' })
  clock = Math.ceil(clock / 1000) * 1000
  f.edit('a.ts', '0', '1', { ms: 100 }); f.commit('quick', 50); f.edit('a.ts', '1', '2', { ms: 50 }); f.edit('a.ts', '2', '3', { ms: 50 }); f.commit('quick', 20)
  const hf = await f.read(), fa = against(f, hf)
  ok('one-replay-history.second.1 git keeps whole seconds: what was typed right after a commit is not taken for something it missed', fa.wrong.length === 0 && fa.lost === 0 && hf.h.holes.length === 0, say([fa, hf.h.holes, hf.h.moments]))

  /* ── Landed as one commit by a pull request ── */
  const q = room('squash', { 'a.ts': 'a\n', 'z.ts': 'z\n' })
  q.edit('a.ts', 'a', 'b'); q.commit(); q.edit('a.ts', 'b', 'c'); q.commit()
  q.put(q.root, 'z.ts', 'theirs\n'); q.g(q.root, 'commit', '-qam', 'theirs'); q.put(q.root, 'a.ts', 'c\n'); q.g(q.root, 'commit', '-qam', 'squashed'); const sq = q.g(q.root, 'rev-parse', 'HEAD')
  const hq = await q.read({ merged: sq }), qa = against(q, hq)
  ok('one-replay-history.squash.1 landed as one commit: the edits are walked, they end on it, and nobody else\'s file is in it', hq.git.squashed === true && qa.wrong.length === 0 && qa.lost === 0 && hq.h.holes.length === 0 && say(hq.h.paths) === say(['a.ts']), say([qa, hq.h.holes, hq.h.paths]))

  /* ── Files that are not text, names that are not simple ── */
  const o = room('odd', { 'a b/ü"\'.ts': 'a\n', '[x]*.ts': 'a\n', 'latin.txt': 'a\n' })
  o.edit('a b/ü"\'.ts', 'a', 'b'); o.edit('[x]*.ts', 'a', 'b'); fs.writeFileSync(join(o.lane, 'pic.bin'), Buffer.from([0, 1, 2, 255])); fs.writeFileSync(join(o.lane, 'latin.txt'), Buffer.from([0xe9, 10])); fs.writeFileSync(join(o.lane, 'big.txt'), 'x'.repeat(1100000)); fs.writeFileSync(join(o.lane, 'empty.txt'), ''); fs.symlinkSync('a b', join(o.lane, 'link')); o.commit()
  const ho = await o.read(), last = ho.h.moments.length - 1
  ok('one-replay-history.odd.1 odd names are found, an empty file is an empty text, and what is no text says what it is', ho.h.stood('a b/ü"\'.ts', last).text === 'b\n' && ho.h.stood('[x]*.ts', last).text === 'b\n' && ho.h.stood('empty.txt', last).text === '' && ho.h.stood('pic.bin', last).not === 'binary' && ho.h.stood('latin.txt', last).not === 'binary' && ho.h.stood('big.txt', last).not === 'large', say(ho.h.paths.map((p) => [p, ho.h.stood(p, last)?.not])))
  ok('one-replay-history.folder.1 a lane that is gone is found by its files, by either of its names on a Mac, and nothing outside it is taken for it', say(T.foldersOf(undefined, ['/private/var/w/src/a.ts', '/private/var/w/b.ts', '/elsewhere/b.ts'], new Set(['src/a.ts', 'b.ts']))) === say(['/private/var/w', '/var/w']) && T.underFolder('/elsewhere/b.ts', ['/var/w']) === null && T.underFolder('/var/w/../x.ts', ['/var/w']) === null && T.underFolder('../x.ts', ['/var/w']) === null && T.underFolder('/var/w//src/./a.ts', ['/var/w']) === 'src/a.ts' && T.underFolder('./src/a.ts', ['/var/w']) === 'src/a.ts' && T.underFolder('src/a.ts', ['/var/w']) === 'src/a.ts')

  /* ── What a reviewer found: a file is not shown as it never was without a word about it ── */
  const fo = room('format', { 'a.ts': 'a\n', 'b.ts': 'b\n' })
  fo.write('n.ts', 'x=1\n'); fs.writeFileSync(join(fo.lane, 'n.ts'), 'x = 1\n'); fo.edit('b.ts', 'b', 'B'); fo.commit()
  const hd = await fo.read(), upTo = hd.h.moments.length - 1
  ok('one-replay-history.doubt.1 formatted right after it was written: every stop before the hand-over that shows it says that the file may have looked different, and the files that did not are not in doubt', hd.h.holes.length === 1 && hd.h.doubt('n.ts', 0) && hd.h.doubt('n.ts', 1) && !hd.h.doubt('n.ts', upTo) && !hd.h.doubt('b.ts', 1) && !hd.h.doubt('n.ts', -1), say(hd.h.holes))
  const how = (d) => T.hunksOf(d)[0].how, put = (was, d) => { const r = T.apply(was, how(d)); return r === null ? null : r.text }
  const twice = 'a\nif\n  x\nend\nif\n  x\nend\n'
  ok('one-replay-history.hunk.1 a hunk goes to the line it names and matches whole lines, and one that does not stand there is not put somewhere else',
    put(twice, '--- a/f\n+++ b/f\n@@ -5,3 +5,3 @@\n if\n-  x\n+  y\n end') === 'a\nif\n  x\nend\nif\n  y\nend\n'
    && put('timeout\nout\n', '*** Update File: f\n@@\n-out\n+in') === 'timeout\nin\n' && put('b\na\n', '--- a/f\n+++ b/f\n@@ -1 +1 @@\n-a\n+c') === null
    && put('1\n2\n3\n4\n', '--- a/f\n+++ b/f\n@@ -1 +1,3 @@\n-1\n+x\n+y\n+z\n@@ -4 +6 @@\n-4\n+w') === 'x\ny\nz\n2\n3\nw\n' && put('1\n2\n', '--- a/f\n+++ b/f\n@@ -1,0 +2 @@\n+new') === '1\nnew\n2\n'
    && put(twice, '*** Update File: f\n@@ end\n-  x\n+  y') === 'a\nif\n  x\nend\nif\n  y\nend\n'
    && put('a\nb', '--- a/f\n+++ b/f\n@@ -2 +2 @@\n-b\n\\ No newline at end of file\n+c') === 'a\nc\n' && put('a\nb\n', '--- a/f\n+++ b/f\n@@ -2 +2 @@\n-b\n+c\n\\ No newline at end of file') === 'a\nc', '')
  const gone = T.typedBy('Edit', { file_path: '/f', old_string: 'two', new_string: '' }, 'ok')[0].how, lf = T.typedBy('Edit', { file_path: '/f', old_string: 'b', new_string: 'B' }, 'ok')[0].how
  ok('one-replay-history.line.1 a line taken out goes with its line end, as the tool does it, and a file with both kinds of line end is not guessed', T.apply('one\ntwo\nthree\n', gone).text === 'one\nthree\n' && T.apply('a two', gone).text === 'a ' && T.apply('a\r\nb\nc\r\n', lf) === null && T.apply('a\r\nb\r\n', lf).text === 'a\r\nB\r\n', '')

  /* ── The folder as it is ── */
  const no = room('now', { 'a.ts': 'a\n', 'b.ts': 'b\n', '.gitignore': '.env\n' })
  no.edit('a.ts', 'a', 'A'); no.commit(); no.edit('a.ts', 'A', 'AA'); no.put(no.lane, 'b.ts', 'by hand\n'); no.put(no.lane, 'new.ts', 'by hand\n'); no.put(no.lane, '.env', 'K=1\n'); no.tool('Write', { file_path: join(no.lane, '.env'), content: 'K=1\n' }); no.tool('Edit', { file_path: join(no.lane, '.git/x'), old_string: 'a', new_string: 'b' })
  const hn = await no.read(), lastNow = hn.h.moments.length - 1, nowText = (p) => hn.h.stood(p, lastNow)?.text
  ok('one-replay-history.now.1 what somebody did by hand and nobody committed is a hole at the end, and the end is the folder as it is', say(hn.h.holes.map((x) => [x.paths, x.now])) === say([[['b.ts', 'new.ts'], true]]) && nowText('a.ts') === 'AA\n' && nowText('b.ts') === 'by hand\n' && nowText('new.ts') === 'by hand\n', say([hn.h.holes, nowText('a.ts')]))
  ok('one-replay-history.now.2 a file git was told not to keep is no hole and not gone: it is what was typed, or not known, and says why', nowText('.env') === 'K=1\n' && hn.h.stood('.env', 0)?.not === 'apart' && hn.h.stood('.git/x', lastNow)?.not === 'apart' && hn.h.seen('.env', lastNow) === 'edited', say(hn.git.apart))
  const before = await no.read({ read: Date.now() - 3_600_000 })
  ok('one-replay-history.now.3 what was written after the conversations were read is not a hole', before.h.holes.length === 0, say(before.h.holes))
  const el = room('later', { 'a.ts': 'A\n', 'b.ts': 'b\n', 'c.ts': 'c\n' }), stamp = (f, ms) => fs.utimesSync(join(el.lane, f), ms / 1000, ms / 1000), read = Date.now() + 60_000
  el.edit('a.ts', 'A', 'AA'); el.put(el.lane, 'b.ts', 'by hand\n'); el.put(el.lane, 'a.ts', 'AAA\n'); stamp('a.ts', read + 5000); el.put(el.lane, 'new.ts', 'x\n'); stamp('new.ts', read + 5000)
  const lt = await el.read({ read }), ltEnd = lt.h.moments.length - 1
  ok('one-replay-history.now.4 nothing is said of a file written after the conversations were read: not that it is as it was, and not that it is gone', lt.h.stood('a.ts', ltEnd).text === 'AA\n' && say(lt.h.holes.map((x) => x.paths)) === say([['b.ts']]) && !lt.h.paths.includes('new.ts') && say(lt.git.commits.at(-1).later) === say(['a.ts', 'new.ts']), say([lt.h.paths, lt.h.holes, lt.h.stood('a.ts', ltEnd)]))
  fs.rmSync(join(el.lane, 'c.ts')); fs.utimesSync(el.lane, (read + 5000) / 1000, (read + 5000) / 1000)
  ok('one-replay-history.now.5 nor of one deleted after it', !(await el.read({ read })).h.paths.includes('c.ts'), '')
  el.g(el.lane, 'checkout', '-q', '--', '.'); fs.rmSync(join(el.lane, 'new.ts'))
  const un = await el.read()
  ok('one-replay-history.now.6 a recorded edit that was put back by hand is a hole, although nothing in the folder is loose', say(un.h.holes.map((x) => x.paths)) === say([['a.ts']]) && un.h.stood('a.ts', un.h.moments.length - 1).text === 'A\n', say(un.h.holes))
  const pend = T.historyOf({ ...un.git, commits: un.git.commits.map((c) => (c.now ? { ...c, later: ['a.ts'] } : c)) }, un.typed, (p) => T.underFolder(p, un.git.folders))
  ok('one-replay-history.now.7 a file that is being written is not a hole', pend.holes.length === 0, say(pend.holes))

  const od = room('ordinary', { 'd/x.ts': 'x\n', 'd/y.ts': 'y\n', 'w.ts': 'one\ntwo\n', 'b.ts': 'b\n', '.gitattributes': 'w.ts eol=crlf\n' })
  // git writes it out with Windows line ends, and the tool keeps them.
  fs.writeFileSync(join(od.lane, 'w.ts'), 'one\r\nTWO\r\n'); od.tool('Edit', { file_path: join(od.lane, 'w.ts'), old_string: 'two', new_string: 'TWO' })
  const crlf = await od.read()
  ok('one-replay-history.now.8 line ends that git itself puts in the folder are not a change somebody made', crlf.h.holes.length === 0, say(crlf.h.holes))
  fs.rmSync(join(od.lane, 'd'), { recursive: true }); const gate = Date.now() + 60_000; fs.utimesSync(od.lane, (gate + 5000) / 1000, (gate + 5000) / 1000)
  ok('one-replay-history.now.9 nothing is said of files that went with their whole folder after the conversations were read', !(await od.read({ read: gate })).h.paths.some((p) => p.startsWith('d/')), '')
  const away1 = join(base, 'elsewhere'); fs.mkdirSync(away1); fs.writeFileSync(join(away1, 'x.ts'), 'OUTSIDE\n'); fs.symlinkSync(away1, join(od.lane, 'd'))
  const sly = await od.read(); od.g(od.lane, 'add', '-A', 'd'); const staged = await od.read(); od.g(od.lane, 'reset', '-q')
  ok('one-replay-history.link.2 a link in the place of a folder shows nothing of where it leads', sly.h.stood('d/x.ts', sly.h.moments.length - 1) === null && staged.h.stood('d/x.ts', staged.h.moments.length - 1) === null && !say(staged.git.blobs).includes('OUTSIDE') && !say(sly.git.blobs).includes('OUTSIDE'), say(sly.h.stood('d/x.ts', sly.h.moments.length - 1)))
  fs.unlinkSync(join(od.lane, 'd')); od.put(od.lane, 'b.ts', 'by hand\n'); fs.mkdirSync(join(od.lane, 'heap')); for (let i = 0; i < 2010; i++) fs.writeFileSync(join(od.lane, 'heap', `${i}`), '')
  od.write('mine.ts', 'mine\n')
  const heap = await od.read()
  ok('one-replay-history.now.10 a heap of new files hides nothing that matters: what git keeps and what was typed is told, and how many more there are', heap.h.stood('b.ts', heap.h.moments.length - 1)?.text === 'by hand\n' && heap.h.stood('mine.ts', heap.h.moments.length - 1)?.text === 'mine\n' && heap.git.commits.at(-1).more === 2010, say([heap.h.paths.length, heap.git.commits.at(-1).more]))
  const nul = await od.read({ edited: [`${od.lane}/a\0b`, join(od.lane, 'mine.ts')] })
  ok('one-replay-history.path.2 one path that is none does not take the rest with it', nul.git.kind === 'read', say(nul.git.reason))

  const fit = room('misfit', { 'a.ts': 'one\ntwo\nthree\n' })
  fit.edit('a.ts', 'one', 'ONE'); fit.put(fit.lane, 'a.ts', 'ONE\nCMD\nthree\n'); fit.edit('a.ts', 'three', '3'); fit.edit('a.ts', 'CMD', 'x'); fit.write('a.ts', 'whole\n'); fit.commit()
  const hm = await fit.read()
  ok('one-replay-history.doubt.3 an edit that did not fit puts the stops before it in doubt, also when the file was typed whole after it', hm.h.doubt('a.ts', 1) && hm.h.stood('a.ts', 2)?.not === 'lost' && !hm.h.doubt('a.ts', 3) && hm.h.holes.length === 0, say([hm.h.holes, [0, 1, 2, 3].map((o) => hm.h.doubt('a.ts', o))]))

  const mv = T.typedBy('apply_patch', { patch: '*** Begin Patch\n*** Update File: a.ts\n*** Move to: z.ts\n@@\n-a\n+b\n*** End Patch' }, '')
  ok('one-replay-history.move.1 a file that a patch moved is gone from where it was, and the record has no text for where it went', say(mv) === say([{ path: 'a.ts', how: { gone: true } }, { path: 'z.ts', how: null }]), say(mv))
  const odd = await no.read({ lane: `${no.lane}/` }), dots = await no.read({ lane: no.lane.replace('/now', '//./now') })
  ok('one-replay-history.path.1 a folder with a stray slash is the same folder', [odd, dots].every((x) => say(x.h?.paths) === say(hn.h.paths)), say([odd.h?.paths, dots.h?.paths]))

  /* ── Other ways to land, and other ways to follow the other branch ── */
  const ff = room('forward', { 'a.ts': 'a\n', 'z.ts': 'z\n' })
  ff.edit('a.ts', 'a', 'b'); ff.commit(); ff.put(ff.root, 'z.ts', 'theirs\n'); ff.g(ff.root, 'commit', '-qam', 'theirs'); const moved = ff.g(ff.root, 'rev-parse', 'HEAD')
  clock += 1000; ff.g(ff.lane, 'merge', '-q', '--no-ff', '-m', 'Bring main in', 'main'); ff.g(ff.root, 'merge', '-q', '--ff-only', 'task'); const fwd = ff.g(ff.root, 'rev-parse', 'HEAD')
  ff.g(ff.root, 'worktree', 'remove', '--force', ff.lane)
  const hw2 = await ff.read({ merged: fwd, from: moved })
  ok('one-replay-history.land.1 landed without a merge of its own, on a commit that brought main in: it ends on that, and not on main', hw2.git.tip === fwd && hw2.h.holes.length === 0 && say(hw2.h.paths) === say(['a.ts']) && hw2.h.stood('a.ts', hw2.h.moments.length - 1).text === 'b\n', say([hw2.git.tip === fwd, hw2.h?.paths, hw2.h?.holes]))
  const sq2 = room('squash2', { 'a.ts': '1\n2\n3\n4\n5\n' })
  sq2.edit('a.ts', '1', 'one'); sq2.commit(); sq2.put(sq2.root, 'a.ts', '1\n2\n3\n4\nFIVE\n'); sq2.g(sq2.root, 'commit', '-qam', 'theirs'); sq2.put(sq2.root, 'a.ts', 'one\n2\n3\n4\nFIVE\n'); sq2.g(sq2.root, 'commit', '-qam', 'squashed')
  const hs2 = await sq2.read({ merged: sq2.g(sq2.root, 'rev-parse', 'HEAD') }), e2 = hs2.h.moments.length - 1
  ok('one-replay-history.land.2 landed as one commit on a file somebody else had changed: their lines are not ours and not a hole', hs2.h.holes.length === 0 && hs2.h.base('a.ts', e2).text.includes('FIVE') && hs2.h.base('a.ts', 0).text.includes('5'), say(hs2.h.holes))
  const re = room('rebase', { 'a.ts': '1\n2\n3\n4\n5\n', 'z.ts': 'z\n' })
  re.edit('a.ts', '1', 'one'); re.commit(); re.edit('a.ts', '2', 'two'); re.commit(); re.put(re.root, 'a.ts', '1\n2\n3\n4\nFIVE\n'); re.put(re.root, 'z.ts', 'theirs\n'); re.g(re.root, 'commit', '-qam', 'theirs'); const on = re.g(re.root, 'rev-parse', 'HEAD')
  clock += 5000; re.g(re.lane, 'rebase', '-q', 'main'); re.edit('a.ts', '3', 'three'); re.commit()
  const hr = await re.read({ from: on }), ra = against(re, hr)
  ok('one-replay-history.land.3 put on top of main as it moved on: main\'s files are not listed as ours, and nothing is a hole', say(hr.h.paths) === say(['a.ts']) && hr.h.holes.length === 0 && ra.wrong.length === 0 && ra.lost === 0 && hr.h.stood('a.ts', hr.h.moments.length - 1).text === 'one\ntwo\nthree\n4\nFIVE\n', say([hr.h.paths, hr.h.holes, ra]))
  const rh = room('rebased-by-hand', { 'a.ts': '1\n2\n3\n4\n5\n6\n7\n8\n9\n' })
  rh.edit('a.ts', '1', 'one'); rh.put(rh.lane, 'a.ts', 'one\n2\n3\n4\nBY A COMMAND\n6\n7\n8\n9\n'); rh.commit(); rh.put(rh.root, 'a.ts', '1\n2\n3\n4\n5\n6\n7\n8\nTHEIRS\n'); rh.g(rh.root, 'commit', '-qam', 'theirs'); const rhOn = rh.g(rh.root, 'rev-parse', 'HEAD')
  clock += 5000; rh.g(rh.lane, 'rebase', '-q', 'main'); const hh = await rh.read({ from: rhOn })
  ok('one-replay-history.land.4 a change nobody recorded is still a hole when main changed the same file and was brought in with it', say(hh.h.holes.map((x) => x.paths)) === say([['a.ts']]) && hh.h.doubt('a.ts', 0), say(hh.h.holes))
  const cu = room('caught-up', { 'a.ts': 'a\n', 'z.ts': 'z\n' })
  cu.edit('a.ts', 'a', 'b'); cu.commit(); cu.put(cu.root, 'z.ts', 'theirs\n'); cu.g(cu.root, 'commit', '-qam', 'theirs'); cu.g(cu.root, 'merge', '-q', '--no-ff', '-m', 'land', 'task'); cu.g(cu.lane, 'merge', '-q', '--ff-only', 'main')
  const hc = await cu.read({ merged: cu.g(cu.root, 'rev-parse', 'HEAD'), from: cu.base })
  const imports = ['i1', 'i2', 'i3', 'i4', 'x', 'y', 'z'], so = room('sorted', { 'a.ts': `${imports.join('\n')}\n` })
  so.edit('a.ts', 'z', 'Z'); so.put(so.lane, 'a.ts', 'i2\ni1\ni3\ni4\nx\ny\nZ\n'); so.commit()
  so.put(so.root, 'a.ts', 'i1\ni2\ni3\nI4\nx\ny\nz\n'); so.g(so.root, 'commit', '-qam', 'theirs'); const sorted = so.g(so.root, 'rev-parse', 'HEAD')
  so.g(so.lane, 'checkout', '-q', '-B', 'task', 'main'); so.put(so.lane, 'a.ts', 'i2\ni1\ni3\nI4\nx\ny\nZ\n'); so.commit()
  const hso = await so.read({ from: sorted })
  ok('one-replay-history.land.6 lines that only changed places are a hole too, when nobody recorded it and main was brought in', say(hso.h?.holes.map((x) => x.paths)) === say([['a.ts']]), say(hso.h?.holes ?? hso.git))
  const cl = room('clash', { 'a.ts': '1\n2\n3\n' }), two = '<<<<<<< HEAD\ntwo\n=======\nTWO\n>>>>>>> main\n'
  cl.edit('a.ts', '2', 'two'); cl.commit(); cl.put(cl.root, 'a.ts', '1\nTWO\n3\n'); cl.g(cl.root, 'commit', '-qam', 'theirs'); clock += 3000
  try { cl.g(cl.lane, 'merge', '-q', '--no-ff', '-m', 'm', 'main') } catch { /* It clashes, and the app commits it as it is. */ }
  const marked = fs.readFileSync(join(cl.lane, 'a.ts'), 'utf8') === `1\n${two}3\n`; cl.commit(); cl.edit('a.ts', two, 'two and TWO\n'); cl.commit()
  const hcl = await cl.read()
  ok('one-replay-history.clash.1 a clash that bringing main in left in a file is not something nobody can explain', marked && hcl.h.holes.length === 0 && hcl.h.stood('a.ts', hcl.h.moments.length - 1).text === '1\ntwo and TWO\n3\n', say([marked, hcl.h.holes]))
  const cl2 = room('clash and more', { 'a.ts': '1\n2\n3\n' })
  cl2.edit('a.ts', '2', 'two'); cl2.commit(); cl2.put(cl2.root, 'a.ts', '1\nTWO\n3\n'); cl2.g(cl2.root, 'commit', '-qam', 'theirs'); clock += 3000
  try { cl2.g(cl2.lane, 'merge', '-q', '--no-ff', '-m', 'm', 'main') } catch { /* The same. */ }
  cl2.put(cl2.lane, 'a.ts', `1\n${two}3\nby hand\n`); cl2.commit()
  ok('one-replay-history.clash.2 and what somebody put in beside it is', say((await cl2.read()).h.holes.map((x) => x.paths)) === say([['a.ts']]), '')
  const styles = []
  for (const [style, end] of [['diff3', '\n'], ['zdiff3', '\n'], ['merge', '\r\n']]) {
    const st = room(`style ${styles.length}`, { 'a.ts': ['1', '2', '3', ''].join(end) }); st.g(st.root, 'config', 'merge.conflictStyle', style)
    st.edit('a.ts', '2', 'two'); st.commit(); st.put(st.root, 'a.ts', ['1', 'TWO', '3', ''].join(end)); st.g(st.root, 'commit', '-qam', 'theirs'); clock += 3000
    try { st.g(st.lane, 'merge', '-q', '--no-ff', '-m', 'm', 'main') } catch { /* The same. */ }
    st.commit(); const x = await st.read(); styles.push([x.h.holes.length, x.h.stood('a.ts', x.h.moments.length - 1).text.includes('<<<<<<< ')])
  }
  ok('one-replay-history.clash.3 however git is told to write a clash down', say(styles) === say([[0, true], [0, true], [0, true]]), say(styles))
  const five = '1\n2\n3\n4\n5\n6\n7\n8\n', dropped = []
  for (const how of ['rebase', 'theirs left out', 'clash']) {
    const dr = room(`dropped ${how}`, { 'a.ts': five })
    dr.edit('a.ts', '2', '2\nADA'); if (how === 'rebase') dr.put(dr.lane, 'a.ts', five); if (how === 'clash') dr.edit('a.ts', '7', 'seven')
    dr.put(dr.lane, 'k.ts', 'k\n'); dr.tool('Write', { file_path: join(dr.lane, 'k.ts'), content: 'k\n' }); dr.commit()
    dr.put(dr.root, 'a.ts', how === 'clash' ? five.replace('7', 'SEVEN') : five.replace('8', '8\nGUARD')); dr.g(dr.root, 'commit', '-qam', 'theirs'); const on3 = dr.g(dr.root, 'rev-parse', 'HEAD'); clock += 5000
    if (how === 'rebase') dr.g(dr.lane, 'rebase', '-q', 'main')
    else {
      try { dr.g(dr.lane, 'merge', '-q', '--no-ff', '--no-commit', 'main') } catch { /* It clashes. */ }
      const p = join(dr.lane, 'a.ts'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(how === 'clash' ? 'ADA\n' : 'GUARD\n', '')); dr.commit()
    }
    dropped.push([how, (await dr.read({ from: on3 })).h.holes.flatMap((q) => q.paths)])
  }
  ok('one-replay-history.land.7 a line that one side put in and that is gone when they are together is a hole', dropped.every(([, p]) => say(p) === say(['a.ts'])), say(dropped))
  const odd2 = '<<<<<<< a\n=======\n'.repeat(20_000), gitOf = (blobs) => ({ base: '', tip: '', squashed: false, folders: [], files: { a: 'w' }, apart: [], commits: [{ sha: 'x', at: 1, files: { a: 'i' }, base: { a: 't' } }], blobs }), began2 = Date.now()
  T.historyOf(gitOf({ w: { text: 'w\n' }, t: { text: `t\n${odd2}` }, i: { text: `${odd2}i\n` } }), [{ at: 0, path: 'a', how: { whole: 'o\n' } }], (p) => p)
  ok('one-replay-history.clash.4 a file full of marks that never end does not hold up the page', Date.now() - began2 < 500, `${Date.now() - began2} ms`)
  const holesOf9 = (began, commits, blobs, typed = []) => T.historyOf({ base: '', tip: '', squashed: false, folders: [], files: began, apart: [], commits: commits.map((c, i) => ({ sha: `c${i}`, at: (i + 1) * 1000, ...c })), blobs }, typed, (p) => p).holes.map((q) => [q.paths, q.blind ?? []])
  const lines9 = (...l) => ({ text: l.join('\n') + '\n' })
  const twice9 = [['}', '}'], ['', '']].map(([gone, put]) => holesOf9({ a: 'w' }, [{ files: { a: 'i' }, base: { a: 't' } }], { w: lines9('f', gone, 'g', 'h'), t: lines9('f', gone, 'g', put, 'h'), i: lines9('f', 'g', put, 'h') }, [{ at: 0, path: 'a', how: { whole: lines9('f', 'g', put, 'h').text } }]))
  ok('one-replay-history.land.8 a bracket that one side took out and both put in somewhere else is no hole', say(twice9) === '[[],[]]', say(twice9))
  const pic9 = { not: 'binary' }, pics9 = [holesOf9({ p: '1' }, [{ files: { p: '2' } }], { 1: pic9, 2: pic9 }), holesOf9({ p: '1' }, [{ files: {} }], { 1: pic9 }), holesOf9({ p: '1' }, [{ files: { p: '2' }, base: { p: '2' } }], { 1: pic9, 2: pic9 })]
  ok('one-replay-history.picture.1 a picture that something put another one in place of is a hole, and one that the other branch brought is not', say(pics9) === '[[[["p"],[]]],[],[]]', say(pics9))
  const half9 = holesOf9({ old: 'w', new: null, x: 'w' }, [{ files: { old: null, new: 'i', x: 'z' }, base: { old: null, new: 'w', x: 'v' } }], { w: lines9('1', '2'), v: lines9('1', '2', 'theirs'), i: lines9('one', '2'), z: lines9('by hand') }, [{ at: 0, path: 'old', how: null }, { at: 1, path: 'old', how: { whole: 'one\n2\n' } }])
  ok('one-replay-history.rename.2 a renamed file is not named for a hole that is in another one', say(half9) === '[[["x"],[]]]', say(half9))
  const all9 = room('all there', { 'a.ts': '1\n2\n' }); all9.edit('a.ts', '2', 'two'); all9.commit(); all9.put(all9.root, 'a.ts', '1\ntwo\n'); all9.put(all9.root, 'z.ts', 'theirs\n'); all9.g(all9.root, 'add', '-A'); all9.g(all9.root, 'commit', '-qm', 'squashed'); clock += 5000; all9.g(all9.lane, 'rebase', '-q', 'main')
  const there9 = await all9.read({ from: all9.g(all9.lane, 'rev-parse', 'HEAD') }), ends9 = [there9.h.stood('a.ts', there9.h.moments.length - 1)?.text, there9.h.holes, there9.h.paths]
  ok('one-replay-history.land.9 a change that the other branch has all of already ends as it stands there', say(ends9) === say(['1\ntwo\n', [], ['a.ts']]), say(ends9))
  const over9 = room('carried over', { 'a.ts': '1\n2\n' }); over9.edit('a.ts', '2', 'two'); over9.put(over9.root, 'z.ts', 'theirs\n'); over9.g(over9.root, 'add', '-A'); over9.g(over9.root, 'commit', '-qm', 'theirs'); clock += 5000; over9.g(over9.lane, 'merge', '-q', '--ff-only', 'main')
  const carried9 = await over9.read({ from: over9.g(over9.lane, 'rev-parse', 'HEAD') }), stood9 = carried9.h.moments.map((_, n) => carried9.h.stood('a.ts', n)?.text)
  ok('one-replay-history.land.10 work that was not committed yet when the other branch came in under it never went away', carried9.h.holes.length === 0 && stood9.every((x) => x === '1\ntwo\n'), say([carried9.h.holes, stood9]))
  const long = Array.from({ length: 12 }, (_, i) => `line ${i}`).join('\n') + '\n', renamed = []
  for (const how of ['merge', 'rebase', 'by hand']) {
    const rn = room(`renamed ${how}`, { 'a.ts': long }); rn.edit('a.ts', 'line 3', 'LINE 3'); rn.commit(); rn.g(rn.root, 'mv', 'a.ts', 'b.ts'); rn.g(rn.root, 'commit', '-qam', 'theirs'); const on2 = rn.g(rn.root, 'rev-parse', 'HEAD'); clock += 5000
    if (how === 'rebase') rn.g(rn.lane, 'rebase', '-q', 'main'); else rn.g(rn.lane, 'merge', '-q', '--no-ff', ...(how === 'merge' ? ['-m', 'm'] : ['--no-commit']), 'main')
    if (how === 'by hand') { rn.put(rn.lane, 'b.ts', `${long.replace('line 3', 'LINE 3')}more\n`); rn.commit() }
    const x = await rn.read({ from: on2 }); renamed.push([how, x.h.holes.map((q) => q.paths), x.h.stood('b.ts', x.h.moments.length - 1)?.text.includes('LINE 3')])
  }
  ok('one-replay-history.rename.1 work that git carried over to a file main renamed is no hole, and what was added to it is', say(renamed) === say([['merge', [], true], ['rebase', [], true], ['by hand', [['a.ts', 'b.ts']], true]]), say(renamed))
  const ud = room('kept', { 'a.ts': '1\n2\n', k: 'k' }); ud.edit('a.ts', '2', 'two'); ud.commit(); ud.g(ud.root, 'rm', '-q', 'a.ts'); ud.g(ud.root, 'commit', '-qm', 'theirs')
  try { ud.g(ud.lane, 'merge', '-q', '--no-ff', '-m', 'm', 'main') } catch { /* It clashes. */ }
  const hud = await ud.read()
  ok('one-replay-history.now.11 a file the two sides disagree about, and that is there, is not called gone', hud.h.stood('a.ts', hud.h.moments.length - 1)?.text === '1\ntwo\n', say(hud.h.stood('a.ts', hud.h.moments.length - 1)))
  const wl = room('typed windows', { '.gitattributes': '*.bat text eol=crlf\n' }); wl.write('n.bat', 'a\r\nb\r\n'); const loose1 = await wl.read(); wl.commit(); const kept1 = await wl.read()
  ok('one-replay-history.line.2 typed with Windows line ends and kept with plain ones is not a change', loose1.h.holes.length === 0 && kept1.h.holes.length === 0, say([loose1.h.holes, kept1.h.holes]))
  ok('one-replay-history.land.5 a lane that caught up with main after it landed is told as before', say(hc.h.paths) === say(['a.ts']) && hc.h.holes.length === 0 && hc.h.base('a.ts', hc.h.moments.length - 1).text === 'a\n', say([hc.h.paths, hc.h.holes]))
  const cm = room('command', { 'a.ts': 'a\n', 'b.ts': 'b\n' }); cm.put(cm.lane, 'b.ts', 'gen\n'); cm.edit('a.ts', 'a', 'A'); cm.commit(); const hcm = await cm.read()
  ok('one-replay-history.doubt.2 a file only a command changed is in doubt too, at every stop before the hand-over that shows it', hcm.h.doubt('b.ts', 0) && !hcm.h.doubt('b.ts', 1) && !hcm.h.doubt('a.ts', 0), '')
  const qk = room('quick', { 'a.ts': '0\n' }); clock = Math.ceil(clock / 1000) * 1000
  qk.edit('a.ts', '0', '1', { ms: 100 }); qk.commit('quick', 50); const handed = clock + 10; qk.edit('a.ts', '1', '2', { ms: 100 }); qk.commit('later', 3000)
  const hq2 = await qk.read(), atCommit = hq2.h.moments.findIndex((m) => 'commit' in m)
  ok('one-replay-history.second.2 the hand-over shows the file as handed over, and not what was typed in the rest of that second', hq2.h.moments[atCommit].at < handed + 100 && hq2.h.stood('a.ts', atCommit).text === '1\n' && hq2.h.stood('a.ts', atCommit + 1).text === '2\n', say(hq2.h.moments))
  fs.symlinkSync('0', join(qk.lane, 'ln')); qk.commit(); const hl2 = await qk.read()
  ok('one-replay-history.link.1 a link is said to be one', hl2.h.stood('ln', hl2.h.moments.length - 1)?.not === 'link', '')

  /* ── Whose repository ── */
  const away = await T.createReplayGit({ run, roots: () => [fo.root] })({ base: no.base, lane: no.lane, edited: [] }), none2 = await T.createReplayGit({ run, roots: () => [] })({ base: no.base, lane: no.lane, edited: [] })
  ok('one-replay-history.door.1 only a repository this app works in is read, whatever folder is named', away.kind === 'gone' && none2.kind === 'gone' && /^[A-Z].*\.$/.test(away.reason), say([away, none2]))
  ok('one-replay-history.door.2 what is not a request is not passed on', [undefined, null, 7, {}, { base: 'a' }, { base: 'a', edited: [], lane: 7 }, { base: 'a', edited: [], read: 'x' }].every((x) => T.replayRequestFrom(x) === null) && say(T.replayRequestFrom({ base: 'a', edited: ['x', 3], lane: '/l', more: 1 })) === say({ base: 'a', edited: ['x'], lane: '/l' }), '')

  /* ── A long one ── */
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  const names = Array.from({ length: 12 }, (_, i) => `f${i}.ts`), text = {}, files = {}
  for (const n of names) files[n] = text[n] = Array.from({ length: 900 }, (_, i) => `${n} line ${i} ${'x'.repeat(30)}`).join('\n')
  const L = 5000, typed = [], blobs = {}, commits = [], truth = new Map(); let id = 0
  const blob = (t) => { const k = `b${(id += 1)}`; blobs[k] = { text: t }; return k }
  const git = { base: 'b', tip: 't', squashed: false, folders: ['/w'], files: Object.fromEntries(names.map((n) => [n, blob(files[n])])), apart: [], commits, blobs }
  for (let i = 0; i < L; i++) {
    const n = names[rnd(12)], line = rnd(900), old = text[n].split('\n')[line], now = `${n} line ${line} e${i}`
    text[n] = text[n].replace(old, () => now); typed.push({ at: 10_000 + i * 2000, path: `/w/${n}`, how: { pairs: [{ old, new: now, all: false }] } })
    if (i % 611 === 0) truth.set(i, [n, text[n]])
    if (i % 200 === 199) commits.push({ sha: `c${i}`, at: 11_000 + i * 2000, files: Object.fromEntries(names.map((x) => [x, blob(text[x])])) })
  }
  const t0 = performance.now(), hl = T.historyOf(git, typed, (p) => p.slice(3)), opened = performance.now() - t0
  const orders = new Map(hl.moments.flatMap((m, i) => ('edit' in m ? [[m.edit, i]] : [])))
  // Each moment at its best of three: what is measured is the walking, not what else this computer was doing.
  const asks = Array.from({ length: 400 }, () => [names[rnd(12)], rnd(hl.moments.length)]), took = asks.map(() => Infinity)
  for (let k = 0; k < 3; k++) asks.forEach(([n, o], i) => { const s = performance.now(); hl.stood(n, o); took[i] = Math.min(took[i], performance.now() - s) })
  const worst = Math.max(...took)
  ok('one-replay-history.long.1 five thousand edits of twelve long files are worked out in under a second, and any moment of them in under a frame', opened < 1000 && worst < 16 && hl.holes.length === 0 && [...truth].every(([i, [n, t]]) => hl.stood(n, orders.get(i)).text === t), `${opened.toFixed(0)} ms, ${worst.toFixed(1)} ms, ${hl.holes.length} holes`)
  console.log(`      (${opened.toFixed(0)} ms to open, ${worst.toFixed(1)} ms the slowest moment)`)
}
main().catch((e) => ok('one-replay-history.ran the checks ran to the end', false, String(e?.stack ?? e))).finally(() => {
  fs.rmSync(base, { recursive: true, force: true }); fs.rmSync(out, { force: true })
  const bad = results.filter(([, p]) => !p)
  console.log(`\n${results.length - bad.length}/${results.length} checks passed`); process.exit(bad.length === 0 ? 0 : 1)
})
