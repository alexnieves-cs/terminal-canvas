'use strict'
/* Run with: node scripts/verify-one-room-clashes.cjs
   M1243. A file two sides changed, renamed with git's marks still in it: a room on "Go ahead" would have accepted it.
   Real repositories, and the reader the room asks. */
const { build } = require('esbuild')
const { execFile, execFileSync } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const checks = require('./lib/checks.cjs').createChecks(), { results } = checks
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-clashes-')))
const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const run = (args) => new Promise((done) => execFile('git', args, { encoding: 'utf8' }, (e, stdout, stderr) => done({ ok: e === null, code: e === null ? 0 : typeof e.code === 'number' ? e.code : undefined, stdout, stderr })))

async function main() {
  const out = join(ROOT, 'out/verify/one-room-clashes.cjs')
  await build({ stdin: { resolveDir: ROOT, loader: 'ts', contents: `export { createClashReader } from './src/main/lane-merge'` }, outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
  const { createClashReader } = require(out)
  /** A lane where the other branch was brought in with its marks, and then whatever `after` does, committed. */
  const lane = async (after, name = 'add.js', first = 'one\n') => {
    const root = fs.mkdtempSync(join(base, 'r-')), work = `${root}-lane`, put = (dir, f, text) => fs.writeFileSync(join(dir, f), text)
    git(root, 'init', '-qb', 'main'); git(root, 'config', 'user.name', 't'); git(root, 'config', 'user.email', 't@t')
    put(root, name, first); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'start')
    git(root, 'worktree', 'add', '-qb', 'lane', work)
    put(work, name, `${first}mine\n`); git(work, 'commit', '-qam', 'mine')
    put(root, name, `${first}yours\n`); git(root, 'commit', '-qam', 'yours')
    try { git(work, 'merge', 'main') } catch { /* it clashes */ }
    git(work, 'add', '-A'); git(work, 'commit', '-qm', 'Bring in main')
    after(work, (f, text) => put(work, f, text)); git(work, 'add', '-A'); try { git(work, 'commit', '-qm', 'after') } catch { /* nothing changed */ }
    return createClashReader({ run, commonRootOf: async () => root })(work)
  }
  const mark = '<<<<<<< HEAD\na\n=======\nb\n>>>>>>> main\n'
  const [left, moved, both, settled, gone, guide] = await Promise.all([
    lane(() => {}),
    lane((w) => { git(w, 'mv', 'add.js', 'sum.js') }),
    lane((w, put) => { git(w, 'mv', 'add.js', 'sum.js'); put('sum.js', `${'// new\n'.repeat(40)}${mark}`) }),
    lane((w, put) => { git(w, 'mv', 'add.js', 'sum.js'); put('sum.js', 'both\n') }),
    lane((w) => { git(w, 'rm', '-q', 'add.js') }),
    lane((_w, put) => { put('add.js', 'both\n'); put('guide.md', mark) })
  ])
  checks.ok('one-room.clash.1 a clashed file that is still there is named', left?.marked.join() === 'add.js', JSON.stringify(left))
  checks.ok('one-room.clash.2 renamed with the marks in it, it is named by its new name, however much else changed in it', moved?.marked.join() === 'sum.js' && both?.marked.join() === 'sum.js', JSON.stringify({ moved, both }))
  checks.ok('one-room.clash.3 one that was settled and renamed, or deleted, is nothing', settled?.marked.length === 0 && gone?.marked.length === 0, JSON.stringify({ settled, gone }))
  const [half, had, prose] = await Promise.all([
    lane((_w, put) => put('add.js', 'mine\r\n=======\r\nyours\r\n')),
    lane((_w, put) => put('add.js', 'one\n=======\nboth\n'), 'add.js', 'one\n=======\n'),
    lane((_w, put) => put('guide.md', 'Install\n=======\nboth\n'), 'guide.md')
  ])
  checks.ok('one-room.clash.5 a clashed file where only the middle line is left is named, and not one that had that line before, or a heading in prose', half?.marked.join() === 'add.js' && had?.marked.length === 0 && prose?.marked.length === 0, JSON.stringify({ half, had, prose }))
  checks.ok('one-room.clash.4 a new file that is about such marks is not taken for one, when the clash itself was settled', guide?.marked.length === 0, JSON.stringify(guide))
}
main().catch((e) => { checks.ok('one-room.clash.crash', false, e?.stack ?? String(e)) }).finally(() => {
  fs.rmSync(base, { recursive: true, force: true })
  const bad = results.filter((r) => !r.pass)
  console.log(`${results.length - bad.length}/${results.length} checks passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})
