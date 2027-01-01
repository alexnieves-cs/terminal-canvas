/* Run with: node scripts/verify-redact-cut.cjs
   M1400. A text that was cut before it was scrubbed: the half of a key the cut left does not show, ordinary words do. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/redact-cut.cjs')
buildSync({ entryPoints: [join(ROOT, 'src/shared/redact.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs' })
const { redactCut, redactClip, redactSecrets } = require(out)
const say = (x) => JSON.stringify(x).slice(0, 500)

/* Never the same six characters twice, so a piece of one is known wherever it turns up. Put together here, so that no scanner takes this file for a leak. */
let seed = 7
const body = (n) => Array.from({ length: n }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[seed % 57] }).join('')
// A private key's letters have + and / in them too, and a slash is what a path has.
const key64 = (n) => Array.from({ length: n }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[Math.floor(seed / 2147483648 * 64)] }).join('')
const rows = (n) => Array.from({ length: n }, () => key64(64)).join('\n')
const S = Object.fromEntries(['github', 'api', 'stripe', 'jwt', 'bearer', 'slack', 'pass', 'google'].map((k) => [k, body(40)]))
const KEYS = {
  github: [`gh${'p_'}${S.github}`, S.github], api: [`sk${'-'}ant-${S.api}`, S.api], stripe: [`sk${'_live_'}${S.stripe}`, S.stripe],
  jwt: [`ey${'J'}${S.jwt.slice(0, 14)}.ey${'J'}${S.jwt.slice(14, 26)}.${S.jwt.slice(26)}`, S.jwt], bearer: [`Bea${'rer '}${S.bearer}`, S.bearer],
  slack: [`xo${'xb-'}${S.slack}`, S.slack], google: [`AI${'za'}${S.google}`, S.google], password: [`postgres://amy:${S.pass}@db.example.com/x`, S.pass]
}
const LOGIN = Buffer.from('amy:correct-horse-battery-9-staple').toString('base64')
KEYS.basic = [`Authorization: Basic ${LOGIN}`, LOGIN]; KEYS.docker = [`"auth": "${LOGIN}`, LOGIN]
/** Is any six characters in a row of the secret in the text? */
const shows = (text, secret) => { for (let i = 0; i + 6 <= secret.length; i++) if (text.includes(secret.slice(i, i + 6))) return true; return false }

const ends = [], starts = []
for (const [kind, [key, secret]] of Object.entries(KEYS)) for (const colour of [false, true]) {
  const drawn = colour ? `${key.slice(0, 12)}\x1b[0m\x1b[1m${key.slice(12)}` : key
  for (let n = 1; n < drawn.length; n++) {
    const end = redactCut(`the deploy said ${drawn.slice(0, n)}`, { end: true }).text
    if (shows(end, secret) || !end.startsWith('the deploy said')) ends.push(`${kind} ${n} ${end}`)
    const start = redactCut(`${drawn.slice(n)} and then stopped`, { start: 'word' }).text
    if (shows(start, secret) || !start.endsWith('and then stopped')) starts.push(`${kind} ${n} ${start}`)
  }
}
ok('redact-cut.end.1 a key cut anywhere, with colours in it or not, does not show what the cut left at the end, and the words before it stay', ends.length === 0, say(ends))
ok('redact-cut.start.1 nor at the start, where it has lost what says that it is a key', starts.length === 0, say(starts))

const C = ['?25l', '[?25l', '[?2004h', ')0', '*B'].map((half) => redactCut(`${half}${S.github.slice(20)} and then stopped`, { start: 'word' }).text).filter((t) => t !== ' and then stopped')
const brief = Buffer.from('amy:hunter2-too').toString('base64'), shut = ['uth": "', 'h": "', '": "', '"', 'asic ', 'asic%20', '20'].map((half) => redactCut(`${half}${brief}" went`, { start: 'word' }).text).filter((t) => shows(t, brief)), basicCuts = ['asic', 'sic', 'ic', 'c'].map((half) => redactCut(`${half} ${LOGIN} went`, { start: 'word' }).text).filter((t) => shows(t, LOGIN)), halfWord = ['sic', 'c'].map((half) => redactCut(`${half} ${LOGIN.slice(3, 27)}`, { start: 'word', end: true }).text).filter((t) => shows(t, LOGIN)), word = redactCut('c programming language notes', { start: 'word' }).text
ok('redact-cut.start.2 nor when the cut fell in a code inside it or in the word Basic, and an ordinary word after such a half stays', C.length === 0 && basicCuts.length === 0 && halfWord.length === 0 && shut.length === 0 && word.includes('programming'), say([C, basicCuts, halfWord, shut, word]))

const wrong = []
for (const name of ['RSA PRIVATE KEY', 'PRIVATE KEY', 'OPENSSH PRIVATE KEY', 'PGP PRIVATE KEY BLOCK']) {
  const inside = rows(40), pem = `-----BEGIN ${name}-----\n${inside}\n-----END ${name}-----`, all = `before\n${pem}\nafter`
  if (redactSecrets(all).text !== 'before\n[redacted private key]\nafter') wrong.push(`${name} whole`)
  for (let n = 20; n < pem.length; n += 13) {
    if (shows(redactCut(all.slice(0, n), { end: true }).text, inside)) wrong.push(`${name} end ${n}`)
    const s = redactCut(all.slice(n), { start: 'word' }).text
    if (shows(s, inside) || !s.endsWith('after')) wrong.push(`${name} start ${n}`)
  }
  const lines = all.split('\n')
  for (let n = 2; n < lines.length - 1; n++) {
    const s = redactCut(lines.slice(n).join('\n'), { start: 'line' }).text
    if (shows(s, inside) || !s.endsWith('after')) wrong.push(`${name} line ${n}`)
  }
  for (let n = 0; n < 140; n += 7) for (const start of ['word', 'line']) {
    const from = start === 'line' ? 65 : 30 + n
    if (shows(redactCut(inside.slice(from, 1900 + n), { start, end: true }).text, inside)) wrong.push(`${name} middle ${start} ${n}`)
    // The header lost its first letters, or stands in a file with notes under it.
    if (shows(redactCut(`${pem.slice(4, 900 + n)}`, { start: 'word', end: true }).text, inside)) wrong.push(`${name} half header ${n}`)
  }
}
const pem = `-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,00\n\n${rows(12)}\n${body(30)}==\n-----END RSA PRIVATE KEY-----`
const inside = pem.replace(/-----[^\n]*-----|^[A-Z][\w-]*: .*$/gm, '').replace(/\n+/g, '\n').trim()
const DRESS = { indented: (l) => `    ${l}`, 'a diff': (l) => `- ${l}`, 'a diff, tight': (l) => `+${l}`, 'a space after': (l) => `${l} `, numbered: (l, i) => `${String(i + 1).padStart(6)}\t${l}`, 'windows': (l) => `${l}\r`,
  'a log': (l) => `web-1  | ${l}`, 'a time': (l, i) => `12:00:${String(i + 10)} ${l}`, grep: (l, i) => `id_rsa:${i + 10}:${l}`, 'a box': (l) => `│ ${l.padEnd(70)} │`, comment: (l) => `# ${l}`, 'two numbers': (l, i) => `${i + 10}   ${i + 11} + ${l}`, 'a joined string': (l) => `"${l}" +`, code: (l) => `"${l}\\n" +` }
for (const [name, dress] of Object.entries(DRESS)) {
  const text = `before\n${pem.split('\n').map(dress).join('\n')}\nafter`
  for (let n = 60; n < text.length - 60; n += 11) {
    if (shows(redactCut(text.slice(0, n), { end: true }).text, inside)) wrong.push(`${name} end ${n}`)
    if (shows(redactCut(text.slice(n), { start: 'word' }).text, inside)) wrong.push(`${name} start ${n}`)
    if (shows(redactCut(text.slice(n, n + 200), { start: 'word', end: true }).text, inside)) wrong.push(`${name} middle ${n}`)
  }
}
const json = JSON.stringify({ a: 1, key: pem, b: 'after' })
for (let n = 40; n < json.length - 20; n += 7) if (shows(redactCut(json.slice(0, n), { end: true }).text, inside) || shows(redactCut(json.slice(n), { start: 'word' }).text, inside)) wrong.push(`json ${n}`)
const LINE = { returns: `before\r${pem.replace(/\n/g, '\r')}\rafter`,  spaces: `export KEY="${pem.replace(/\n/g, ' ')}"`, unbroken: `KEY=${pem.replace(/Proc.*|DEK.*/g, '').replace(/\n/g, '')}` }
for (const [name, text] of Object.entries(LINE)) for (let n = 160; n < text.length - 100; n += 7) if (shows(redactCut(text.slice(0, n), { end: true }).text, inside) || shows(redactCut(text.slice(n), { start: 'word' }).text, inside)) wrong.push(`${name} ${n}`)
if (/\/a\+/.test(redactCut('x\nq0QWyx7Kd9/a+\n=ikJ/\n-----END PGP PRIVATE KEY BLOCK-----', { start: 'line' }).text)) wrong.push('the last row over a checksum')
for (const c of [{ start: 'word' }, { start: 'line' }, { end: true }]) if (shows(redactCut(inside.split('\n').slice(1).map((l) => `"${l}" +`).join('\n'), c).text, inside)) wrong.push(`joined, from a row ${say(c)}`)
// One fixed key cannot see a mistake that one key in fifty has.
for (let n = 0; n < 1500; n++) {
  const b = key64(3000), one = redactCut(`KEY=-----BEGIN RSA PRIVATE KEY-----${n % 2 ? ' ' : ''}${b}`, { end: true }).text
  if (one !== 'KEY=[redacted private key]') wrong.push(`one line, body ${b.slice(0, 20)}`)
}
for (const start of ['abc', 'so', '']) if (/wpbG/.test(redactCut(`${start}\nwpbG1TB+abcDEF0123456789abcdySIQ==\n-----END EC PRIVATE KEY-----`, { start: 'word' }).text)) wrong.push(`last row under ${start}`)
for (let n = 5; n < 40; n++) for (const [from, t] of [['spaces', `KEY="-----BEGIN RSA PRIVATE KEY----- ${inside.replace(/\n/g, ' ').slice(0, n)}`], ['a time', `:01 ${inside.split('\n')[1].slice(-n)}\n12:00:02 ${inside.split('\n')[2]}\n12:00:03 ${inside.split('\n')[3].slice(0, n)}`]]) {
  const got = redactCut(t, { start: 'word', end: true }).text
  if (shows(got, inside)) wrong.push(`${from}, part of a row ${n}: ${got.slice(0, 60)}`)
}
if (shows(redactCut(inside.split('\n')[3], { start: 'line' }).text, inside)) wrong.push('one row alone')
ok('redact-cut.pem.1 a private key, PGP\'s too, does not show a row of itself wherever it is cut: at the end, the start, between two lines or on both sides; plain, indented, in a diff, numbered, in a log, a box, code or JSON, or all on one line', wrong.length === 0, say(wrong))

const same = ['', 'plain words', 'the last task is done', '修好了 測試都通過了', 'src/renderer/one/OneZoom.tsx', 'commit 4cede537f0d38b1c5619ba99e9611322be196f4e', 'see https://example.com/a', '{"a":1,"b":[2,3]}', 'an email to amy@example.com']
const lost = same.filter((t) => redactCut(t, { end: true }).text !== t || redactCut(`first\n${t}`, { start: 'line' }).text !== `first\n${t}`)
const log = Array.from({ length: 300 }, (_, i) => `ok ${i} a line of a test run`).join('\n')
const kept = ['Results\nSummary\n---', 'src\ndocs\nREADME\n--', 'cd\n/Users/Amy/Projects/terminal2/Documents/build/output\nls', 'src/renderer/One2/components/Terminal/pictures/index', '/Users/amy/Projects/terminalCanvas/src/sharedThings/OneZoom2/index', '/Users/amy/GitHub/terminalCanvas/src/M1400/appServer/v2/API', '/Users/amy/Library/ApplicationSupport/TerminalCanvas/v2/Cache', 'src/main/java/com/acme/OrderServiceV2/OrderControllerTest', 'src/renderer/one/panels/AgentCard2/helpers/readTheWholeThing',
  '-----BEGIN PRIVATE KEY-----\nExpected: a\nReceived: b\nfailed', 'passed\nfailed\n-----END PRIVATE KEY-----\nend', `${log}\ngrep "-----END RSA PRIVATE KEY-----" src`, `Fix the check for -----BEGIN PRIVATE KEY----- in src and go on\n${log}`, `${log}\n-----BEGIN PRIVATE KEY-----\nis the first line`,
  `one\n${'='.repeat(70)}\nFAILED test_a.py`, `a\n${'4cede537f0d38b1c5619ba99e9611322be196f4e4cede537f0d38b1c5619ba99'}  file\nb`, `x\n${'4cede537f0d38b1c5619ba99e9611322be196f4e4cede537f0d38b1c5619ba99'}\ny`]
for (const t of kept) for (const c of [{ start: 'line' }, { end: true }, { start: 'line', end: true }]) if (redactCut(t, c).text !== t) lost.push(`${say(c)} ${redactCut(t, c).text.slice(0, 60)}`)
for (const t of ['open the task-list', 'docs/ask-the-team.md', 'the risk-free disk-usage', 'set npm_config_registry', 'npm run task-runner']) if (redactCut(t, { end: true }).text !== t && !t.includes('npm_')) lost.push(t)
for (const t of ['  Local: http://localhost:5173', 'at http://127.0.0.1:80', 'https://db.example.com:5432']) if (redactCut(t, { end: true }).text !== t) lost.push(t)
if (redactCut(' src/renderer/one/OneZoom.tsx changed', { start: 'word' }).text !== ' src/renderer/one/OneZoom.tsx changed') lost.push('a path after a space')
const long = `ok ${'測'.repeat(3000)}`, flat = `{"list":[${'"some words",'.repeat(400)}`
ok('redact-cut.words.1 ordinary text at a cut stays: words, paths, hashes, an address, JSON, a rule of ====, a sentence or 300 lines beside the header of a key, and a long line with no spaces', lost.length === 0 && redactCut(long, { end: true }).text === long && redactCut(flat, { end: true }).text === flat, say(lost))
ok('redact-cut.words.2 with nothing cut it is redactSecrets, and a line kept from its start keeps its first word', redactCut(KEYS.github[0], {}).text === redactSecrets(KEYS.github[0]).text && redactCut('first word', { start: 'line' }).text === 'first word')

const clipped = []
for (const [kind, [key, secret]] of Object.entries(KEYS)) for (let n = 0; n < 130; n++) if (shows(redactClip(`${'a '.repeat(n)}${key} tail`, 80), secret)) clipped.push(`${kind} ${n}`)
const jwts = Array.from({ length: 60 }, () => `ey${'J'}${body(60)}.ey${'J'}${body(60)}.${body(60)}`).join(' ')
for (let n = 0; n < 60; n++) if (shows(redactClip(`${'b'.repeat(n)} ${jwts} ${KEYS.github[0]}`, 4000), S.github)) clipped.push(`shrunk ${n}`)
ok('redact-cut.clip.1 a clip is made after the scrub, so a key across it does not show, nor one brought near by keys that shrank before it', clipped.length === 0 && redactClip('word '.repeat(5000), 80).length === 80, say(clipped))

const HOSTILE = ['Basic ', 'Authorization: Basic ', 'eyJ', 'sk-', 'Bearer ', 'a', 'a:', '://', '-----BEGIN PRIVATE KEY-----', '-----END PRIVATE KEY-----', `${'A'.repeat(64)}\n`, '\n', ' ', '@', '\x1b[1m']
const ROW = rows(1), BEHIND = [' ', '-', '"', '\\', '|', '/', '=', 'DEK-Info: a,\n', 'a: b\n', 'aB1 ', '-----BEGIN PRIVATE KEY----- '].flatMap((x) => [`${ROW}\n`, '-----BEGIN PRIVATE KEY-----\n', '-----BEGIN PRIVATE KEY-----', ''].map((h) => `${h}${x.repeat(Math.ceil(200_000 / x.length))}!`))
const slow = [...HOSTILE.map((x) => x.repeat(Math.ceil(400_000 / x.length))), ...BEHIND].map((t) => { const at = performance.now(); redactCut(t, { start: 'word', end: true }); return [t.slice(0, 90), Math.round(performance.now() - at)] }).sort((a, b) => b[1] - a[1])
ok('redact-cut.speed.1 200,000 characters of anything, behind a row or a header too, take well under a second', slow[0][1] < 1000, say(slow.slice(0, 4)))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
