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
  export { tallyOf, changeForms, rowsOf } from './src/renderer/one/depth/change'
  export { parseDiffLines } from './src/main/git-args'` }, outfile: out, bundle: true, platform: 'node', format: 'cjs', external: ['electron'], alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') } })
const T = require(out), say = (x) => JSON.stringify(x)
const repo = join(dir, 'r'); fs.mkdirSync(repo)
const g = (...a) => { try { return execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { return e.stdout } }
const put = (f, t) => fs.writeFileSync(join(repo, f), t)
const KEY = ['-----BEGIN RSA PRIVATE KEY-----', ...Array.from({ length: 6 }, (_, i) => `MIIEow${String(i).repeat(58)}`), '-----END RSA PRIVATE KEY-----'], TOKEN = `ghp_${'a1B2'.repeat(9)}`
const many = Array.from({ length: 40 }, (_, i) => `line ${i}`)
g('init', '-q', '-b', 'main'); put('a.ts', many.join('\n') + '\n'); put('gone.ts', 'x\n'); put('dash.sql', '-- one\n-- two\n'); put('long.ts', 'x\n'); put('old.pem', KEY.join('\n') + '\n'); put('swap.ts', `t = ${TOKEN}\n`); put('ren.ts', many.join('\n') + '\n'); g('add', '-A'); g('commit', '-qm', 'base')
put('a.ts', many.map((l, i) => (i === 3 ? 'LINE 3' : i === 30 ? `token = ${TOKEN}` : l)).join('\n') + '\nend')
fs.rmSync(join(repo, 'gone.ts')); fs.rmSync(join(repo, 'old.pem')); put('swap.ts', `t = ${TOKEN.replace('a1B2', 'Z9y8')}\n`); g('mv', 'ren.ts', 'renamed.ts'); put('renamed.ts', many.join('\n') + '\nmore\n'); put('dash.sql', '-- two\n'); put('new.pem', [...KEY, 'after', ''].join('\n')); put('long.ts', Array.from({ length: 900 }, (_, i) => `n${i}`).join('\n'))
const read = (path, untracked = false, renamedFrom) => { const [added, removed] = g('diff', '-M', 'HEAD', '--numstat', '--', ...(renamedFrom ? [renamedFrom] : []), path).split('\t').map(Number)
  const p = T.parseDiffLines(untracked ? g('diff', '--no-index', '--', '/dev/null', path) : g('diff', 'HEAD', '--', path)); return T.asChange({ path, added, removed, binary: false, untracked, ...(renamedFrom ? { renamedFrom } : {}) }, { kind: 'diff', ...p }) }
const count = (c) => { const t = T.tallyOf(c); return [c.length, c[0].path, c[0].is, t.added, t.gone] }

const a = read('a.ts')
ok('one-proof.made.1 a changed file has every line git counts, each with its number', say(count(a)) === say([1, 'a.ts', 'changed', 3, 2]) && a[0].hunks.length === 3 && a[0].hunks[0].lines.find((l) => l.text === 'LINE 3').now === 4, say(count(a)))
ok('one-proof.made.2 a deleted file, a new one, and removed lines that begin with two dashes are told right', say([count(read('gone.ts')), count(read('dash.sql')), count(read('new.pem', true)).slice(0, 4)]) === say([[1, 'gone.ts', 'deleted', 0, 1], [1, 'dash.sql', 'changed', 0, 1], [1, 'new.pem', 'added', 9]]), say([count(read('gone.ts')), count(read('dash.sql')), count(read('new.pem', true))]))
const words = say([a, read('new.pem', true)])
ok('one-proof.made.3 no key is in it, on one line or over many, and what stands after one still is', !words.includes(TOKEN) && !words.includes('MIIEow') && words.includes('"after"'), words.slice(-300))
ok('one-proof.made.4 where only the start is known, or there is no text, there is nothing to count', read('long.ts') === null && T.asChange({ path: 'p' }, { kind: 'binary' }) === null && T.asChange({ path: 'p' }, { kind: 'unavailable' }) === null, '')
const key = read('old.pem'), swap = read('swap.ts'), line = T.changeForms(swap, T.rowsOf(swap)).line
ok('one-proof.made.5 a key that was taken out is gone with every line git counts', say(count(key)) === say([1, 'old.pem', 'deleted', 0, KEY.length]) && !say(key).includes('MIIEow'), say(count(key)))
ok('one-proof.made.6 one key in place of another is told as a change, and not as a line ending', /another one, hidden here/.test(line) && !say(swap).includes('ghp_'), line)
ok('one-proof.made.7 a renamed file is not told as a new one, and neither is a count that is not what git counted', read('renamed.ts', false, 'ren.ts') === null && T.asChange({ path: 'a.ts', added: 9, removed: 2, untracked: false }, { kind: 'diff', ...T.parseDiffLines(g('diff', 'HEAD', '--', 'a.ts')) }) === null, '')
put('swap.ts', `  t = ${TOKEN.replace('a1B2', 'Z9y8')}\n`); const inward = read('swap.ts'); put('swap.ts', `  t = ${TOKEN}\n`); const spaces = read('swap.ts')
ok('one-proof.made.8 another key with other spaces before it is still another key, and the same key with other spaces is not', /hidden here/.test(say(inward)) && !/hidden here/.test(say(spaces)), say([inward, spaces]))
fs.rmSync(dir, { recursive: true, force: true })
const bad = results.filter((r) => !r.pass)
console.log(`${results.length - bad.length}/${results.length} checks passed`)
process.exit(bad.length === 0 ? 0 : 1)
