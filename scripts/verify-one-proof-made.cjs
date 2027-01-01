/* M1214. A file's diff on the proof, as `<ChangeDepth>` takes it: from what git really prints, counted right, with no key
   in it, and nothing at all where only the start of it is known. Run with: node scripts/verify-one-proof-made.cjs
   What goes wrong silently: a line that is scrubbed loses its sign, and the rest of the file is then read as no change. */
'use strict'
const { buildSync } = require('esbuild'), { execFileSync } = require('node:child_process')
const fs = require('node:fs'), { tmpdir } = require('node:os'), { join } = require('node:path')
const ROOT = join(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const dir = fs.mkdtempSync(join(tmpdir(), 'tc-one-made-')), out = join(dir, 'made.cjs')
buildSync({ stdin: { resolveDir: ROOT, loader: 'ts', contents: `
  export { asChange } from './src/renderer/one/proof/as-change'
  export { tallyOf } from './src/renderer/one/depth/change'
  export { parseDiffLines } from './src/main/git-args'` }, outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const T = require(out), say = (x) => JSON.stringify(x)
const repo = join(dir, 'r'); fs.mkdirSync(repo)
const g = (...a) => { try { return execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { return e.stdout } }
const put = (f, t) => fs.writeFileSync(join(repo, f), t)
const KEY = ['-----BEGIN RSA PRIVATE KEY-----', ...Array.from({ length: 6 }, (_, i) => `MIIEow${String(i).repeat(58)}`), '-----END RSA PRIVATE KEY-----'], TOKEN = `ghp_${'a1B2'.repeat(9)}`
const many = Array.from({ length: 40 }, (_, i) => `line ${i}`)
g('init', '-q', '-b', 'main'); put('a.ts', many.join('\n') + '\n'); put('gone.ts', 'x\n'); put('dash.sql', '-- one\n-- two\n'); put('long.ts', 'x\n'); g('add', '-A'); g('commit', '-qm', 'base')
put('a.ts', many.map((l, i) => (i === 3 ? 'LINE 3' : i === 30 ? `token = ${TOKEN}` : l)).join('\n') + '\nend')
fs.rmSync(join(repo, 'gone.ts')); put('dash.sql', '-- two\n'); put('new.pem', [...KEY, 'after', ''].join('\n')); put('long.ts', Array.from({ length: 900 }, (_, i) => `n${i}`).join('\n'))
const read = (path, untracked = false) => { const p = T.parseDiffLines(untracked ? g('diff', '--no-index', '--', '/dev/null', path) : g('diff', 'HEAD', '--', path)); return T.asChange({ path, added: 0, removed: 0, binary: false, untracked }, { kind: 'diff', ...p }) }
const count = (c) => { const t = T.tallyOf(c); return [c.length, c[0].path, c[0].is, t.added, t.gone] }

const a = read('a.ts')
ok('one-proof.made.1 a changed file has every line git counts, each with its number', say(count(a)) === say([1, 'a.ts', 'changed', 3, 2]) && a[0].hunks.length === 3 && a[0].hunks[0].lines.find((l) => l.text === 'LINE 3').now === 4, say(count(a)))
ok('one-proof.made.2 a deleted file, a new one, and removed lines that begin with two dashes are told right', say([count(read('gone.ts')), count(read('dash.sql')), count(read('new.pem', true)).slice(0, 4)]) === say([[1, 'gone.ts', 'deleted', 0, 1], [1, 'dash.sql', 'changed', 0, 1], [1, 'new.pem', 'added', 9]]), say([count(read('gone.ts')), count(read('dash.sql')), count(read('new.pem', true))]))
const words = say([a, read('new.pem', true)])
ok('one-proof.made.3 no key is in it, on one line or over many, and what stands after one still is', !words.includes(TOKEN) && !words.includes('MIIEow') && words.includes('"after"'), words.slice(-300))
ok('one-proof.made.4 where only the start is known, or there is no text, there is nothing to count', read('long.ts') === null && T.asChange({ path: 'p' }, { kind: 'binary' }) === null && T.asChange({ path: 'p' }, { kind: 'unavailable' }) === null, '')
fs.rmSync(dir, { recursive: true, force: true })
const bad = results.filter((r) => !r.pass)
console.log(`${results.length - bad.length}/${results.length} checks passed`)
process.exit(bad.length === 0 ? 0 : 1)
