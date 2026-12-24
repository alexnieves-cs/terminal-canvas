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
    export { underFolder } from './src/shared/replay'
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
    const git = await T.createReplayGit({ run, roots: () => [root] })({ base: r.base, lane, edited: typed.map((t) => t.path), ...o })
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
  ok('one-replay-history.folder.1 a lane that is gone is found by its files, by either of its names on a Mac, and nothing outside it is taken for it', say(T.foldersOf(undefined, ['/private/var/w/src/a.ts', '/private/var/w/b.ts', '/elsewhere/b.ts'], new Set(['src/a.ts', 'b.ts']))) === say(['/private/var/w', '/var/w']) && T.underFolder('/elsewhere/b.ts', ['/var/w']) === null && T.underFolder('/var/w/../x.ts', ['/var/w']) === null && T.underFolder('src/a.ts', ['/var/w']) === 'src/a.ts')

  /* ── A long one ── */
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n }
  const names = Array.from({ length: 12 }, (_, i) => `f${i}.ts`), text = {}, files = {}
  for (const n of names) files[n] = text[n] = Array.from({ length: 900 }, (_, i) => `${n} line ${i} ${'x'.repeat(30)}`).join('\n')
  const L = 5000, typed = [], blobs = {}, commits = [], truth = new Map(); let id = 0
  const blob = (t) => { const k = `b${(id += 1)}`; blobs[k] = { text: t }; return k }
  const git = { base: 'b', tip: 't', squashed: false, folders: ['/w'], files: Object.fromEntries(names.map((n) => [n, blob(files[n])])), commits, blobs }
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
