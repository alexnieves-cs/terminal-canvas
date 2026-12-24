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
const rows = (n) => Array.from({ length: n }, () => body(64)).join('\n')
const S = Object.fromEntries(['github', 'api', 'stripe', 'jwt', 'bearer', 'slack', 'pass', 'google'].map((k) => [k, body(40)]))
const KEYS = {
  github: [`gh${'p_'}${S.github}`, S.github], api: [`sk${'-'}ant-${S.api}`, S.api], stripe: [`sk${'_live_'}${S.stripe}`, S.stripe],
  jwt: [`ey${'J'}${S.jwt.slice(0, 14)}.ey${'J'}${S.jwt.slice(14, 26)}.${S.jwt.slice(26)}`, S.jwt], bearer: [`Bea${'rer '}${S.bearer}`, S.bearer],
  slack: [`xo${'xb-'}${S.slack}`, S.slack], google: [`AI${'za'}${S.google}`, S.google], password: [`postgres://amy:${S.pass}@db.example.com/x`, S.pass]
}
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
  if (shows(redactCut(inside.slice(30, 2000), { start: 'word', end: true }).text, inside.slice(30, 1900))) wrong.push(`${name} middle`)
}
ok('redact-cut.pem.1 a private key, PGP\'s too, does not show a row of itself wherever it is cut: at the end, the start, between two lines or on both sides', wrong.length === 0, say(wrong))

const same = ['', 'plain words', 'the last task is done', '修好了 測試都通過了', 'src/renderer/one/OneZoom.tsx', 'commit 4cede537f0d38b1c5619ba99e9611322be196f4e', 'see https://example.com/a', '{"a":1,"b":[2,3]}', 'an email to amy@example.com']
const lost = same.filter((t) => redactCut(t, { end: true }).text !== t || redactCut(`first\n${t}`, { start: 'line' }).text !== `first\n${t}`)
const long = `ok ${'測'.repeat(3000)}`, json = `{"list":[${'"some words",'.repeat(400)}`
ok('redact-cut.words.1 ordinary text at a cut stays: words, paths, a commit, an address, JSON, and a long line with no spaces', lost.length === 0 && redactCut(long, { end: true }).text === long && redactCut(json, { end: true }).text === json, say(lost))
ok('redact-cut.words.2 with nothing cut it is redactSecrets, and a line kept from its start keeps its first word', redactCut(KEYS.github[0], {}).text === redactSecrets(KEYS.github[0]).text && redactCut('first word', { start: 'line' }).text === 'first word')

const clipped = []
for (const [kind, [key, secret]] of Object.entries(KEYS)) for (let n = 0; n < 130; n++) if (shows(redactClip(`${'a '.repeat(n)}${key} tail`, 80), secret)) clipped.push(`${kind} ${n}`)
const jwts = Array.from({ length: 60 }, () => `ey${'J'}${body(60)}.ey${'J'}${body(60)}.${body(60)}`).join(' ')
for (let n = 0; n < 60; n++) if (shows(redactClip(`${'b'.repeat(n)} ${jwts} ${KEYS.github[0]}`, 4000), S.github)) clipped.push(`shrunk ${n}`)
ok('redact-cut.clip.1 a clip is made after the scrub, so a key across it does not show, nor one brought near by keys that shrank before it', clipped.length === 0 && redactClip('word '.repeat(5000), 80).length === 80, say(clipped))

const HOSTILE = ['eyJ', 'sk-', 'Bearer ', 'a', 'a:', '://', '-----BEGIN PRIVATE KEY-----', '-----END PRIVATE KEY-----', `${'A'.repeat(64)}\n`, '\n', ' ', '@', '\x1b[1m']
const slow = HOSTILE.map((x) => { const t = x.repeat(Math.ceil(400_000 / x.length)), at = performance.now(); redactCut(t, { start: 'word', end: true }); return [x, Math.round(performance.now() - at)] }).sort((a, b) => b[1] - a[1])
ok('redact-cut.speed.1 400,000 characters of anything take well under a second', slow[0][1] < 1000, say(slow.slice(0, 4)))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
