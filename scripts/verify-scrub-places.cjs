/* Run with: node scripts/verify-scrub-places.cjs
   M1401. Each place that shortens a text which may hold a key: wherever the key falls, no part of it comes out. */
const { buildSync } = require('esbuild')
const { mkdtempSync, readFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/scrub-places.cjs')
buildSync({
  stdin: { contents: `
    export * from './src/shared/outward'
    export { checkOutputShown, createOutputCapture } from './src/shared/check-output'
    export { createDecisionAudit } from './src/main/decision-audit'
    export { toolArgument } from './src/renderer/chat/chat-model'
    export { LineGate } from './src/renderer/wires/wire-sources'
    export { endOf } from './src/renderer/one/room/words'
    export { WATCH_TAIL_BYTES } from './src/shared/watch-trigger'
    export * as fit from './src/shared/backend-fit'
  `, resolveDir: ROOT, loader: 'ts' },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error',
  alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }
})
const M = require(out)
const say = (x) => JSON.stringify(x).slice(0, 500)

// Put together here, so that no scanner takes this file for a leak.
let seed = 11
const letters = (set, n) => Array.from({ length: n }, () => { seed = (seed * 1103515245 + 12345) % 2147483648; return set[Math.floor(seed / 2147483648 * set.length)] }).join('')
const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
const secret = letters(ALNUM, 40), key = `gh${'p_'}${secret}`
const row = () => letters(`${ALNUM}+/`, 64)
const body = Array.from({ length: 12 }, row), pem = ['-----BEGIN OPENSSH PRIVATE KEY-----', ...body, '-----END OPENSSH PRIVATE KEY-----']
const shows = (text, s) => { for (let i = 0; i + 6 <= s.length; i++) if (text.includes(s.slice(i, i + 6))) return true; return false }
const showsPem = (text) => body.some((r) => shows(text, r))

const clip = []
for (let n = 0; n < 130; n++) {
  const t = `${'a '.repeat(n)}${key} and the rest of it, at some length, past every limit here ${'word '.repeat(30)}`
  if (shows(M.outwardClip(t, 80), secret)) clip.push(`clip ${n}`)
  for (const input of [{ command: t }, { prompt: t }, { plan: t }]) for (const tool of ['Bash', 'ExitPlanMode', 'Task']) {
    const shown = M.toolArgument(tool, input)
    if (typeof shown === 'string' && shows(shown, secret)) clip.push(`${tool} ${n}`)
  }
}
ok('scrub-places.clip.1 a short line from a long text, and what a tool was asked to do, never end inside a key', clip.length === 0 && M.outwardClip('word '.repeat(99), 20).length <= 20 && M.outwardClip('short', 20) === 'short' && M.outwardClip('word '.repeat(99), 20).endsWith('…'), say(clip))

const code = ['const a = 1', '', '  return a', '', '}']
const marks = ['', '+', '- ', ' '], lines = []
for (const mark of marks) {
  const whole = [...code, ...pem, ...code].map((l) => mark + l)
  for (let from = 0; from < whole.length - 1; from++) for (let to = from + 1; to <= whole.length; to += 3) {
    const given = whole.slice(from, to), got = M.outwardLines(given, 'a diff')
    if (got.length !== given.length) lines.push(`count ${mark} ${from} ${to}`)
    if (showsPem(got.join('\n'))) lines.push(`shown ${mark} ${from} ${to}`)
    if (from <= 5 && to === whole.length && (got[got.length - 1] !== given[given.length - 1] || got.slice(-5).join('\n') !== given.slice(-5).join('\n') || got.slice(0, 5 - from).join('\n') !== given.slice(0, 5 - from).join('\n'))) lines.push(`moved ${mark} ${from}: ${say(got)}`)
  }
}
const two = [...code, ...pem, 'between', ...pem, ...code], both = M.outwardLines(two, 'a diff')
if (showsPem(both.join('\n')) || both[5 + pem.length] !== 'between' || both.slice(-5).join('\n') !== code.join('\n')) lines.push(`two keys ${say(both)}`)
const spaced = [...code, pem[0], 'Proc-Type: 4,ENCRYPTED', '', ...pem.slice(1), ...code], gap = M.outwardLines(spaced, 'a diff')
if (gap.length !== spaced.length || showsPem(gap.join('\n')) || gap.slice(-5).join('\n') !== code.join('\n')) lines.push(`an empty line in it ${say(gap)}`)
ok('scrub-places.lines.1 a diff drawn line by line does not show a private key in it, keeps as many lines as it had, and every other line stays where it was', lines.length === 0, say(lines))
const lock = ['    "node_modules/a": {', `      "integrity": "sha512-${letters(ALNUM, 86)}==",`, `ssh-ed25519 AAAA${letters(ALNUM, 64)} amy@laptop`, '    }']
ok('scrub-places.lines.2 a lock file\'s hashes and a public key stay as they are', M.outwardLines(lock, 'a diff').join('\n') === lock.join('\n'), say(M.outwardLines(lock, 'a diff')))

const seam = []
for (let n = 0; n < key.length + 4; n++) {
  const shown = M.checkOutputShown({ head: `started\n${key.slice(0, n)}`, tail: `${key.slice(n)} ok\nfinished`, elided: 900 }, 'a check')
  if (shows(shown, secret) || !shown.startsWith('started') || !shown.endsWith('finished') || !shown.includes('900')) seam.push(`${n} ${shown}`)
}
for (let n = 20; n < pem.join('\n').length; n += 9) { const all = pem.join('\n'); if (showsPem(M.checkOutputShown({ head: `a\n${all.slice(0, n)}`, tail: `${all.slice(n)}\nb`, elided: 5 }, 'a check'))) seam.push(`pem ${n}`) }
ok('scrub-places.check.1 what a check printed does not show half a key on either side of the part that was left out', seam.length === 0 && M.checkOutputShown({ head: 'a\nb', tail: '', elided: 0 }, 'a check') === 'a\nb', say(seam))

const wires = []
for (let n = 0; n < 60; n++) {
  const g = new M.LineGate('a terminal', 0)
  g.push(`${'x'.repeat(70)} ${key} ${'y '.repeat(Math.floor((8000 - n) / 2))}`); g.push(`${'z '.repeat(4000)}\n`)
  const a = g.take(1000) ?? ''
  for (const l of pem.slice(0, 5)) g.push(`${l}\n`)
  const b = g.take(2000) ?? ''
  for (const l of pem.slice(5)) g.push(`${l}\n`)
  g.push('done\n')
  const c = g.take(3000) ?? ''
  if (shows(a, secret) || showsPem(b) || showsPem(c) || !c.endsWith('done')) wires.push(`${n} ${say([b, c])}`)
}
ok('scrub-places.wire.1 a terminal\'s lines sent in batches do not show a private key that two batches share', wires.length === 0, say(wires))
const tails = []
for (let n = 0; n < key.length; n++) { const cut = `${key.slice(n)} failed\n${'an ordinary line\n'.repeat(600)}`.slice(0, M.WATCH_TAIL_BYTES); if (shows(M.endOf(cut, 9000), secret)) tails.push(n) }
if (M.endOf('the seventh case', 2000) !== 'the seventh case') tails.push('a short one lost its first word')
ok('scrub-places.room.1 what a room\'s check ends with does not start inside a key', tails.length === 0, say(tails))

const dir = mkdtempSync(join(tmpdir(), 'scrub-places-')), file = join(dir, 'audit.jsonl')
const saved = []
try {
  const audit = M.createDecisionAudit({ file })
  for (let n = 240; n < 320; n++) audit.record({ kind: 'event', event: 'decision', at: n, source: 'person', title: `${'t'.repeat(n)} ${key}`, detail: `${'d'.repeat(n)} ${key}`, panelId: 'p' })
  if (!audit.list(500).rows.every((r) => r.scrubbed === 2)) saved.push('the count is wrong')
  const text = readFileSync(file, 'utf8')
  if (shows(text, secret)) saved.push('a part of the key is on the disk')
} finally { rmSync(dir, { recursive: true, force: true }) }
ok('scrub-places.saved.1 a decision kept on the disk holds no part of a key that its clip fell in', saved.length === 0, say(saved))

const handed = []
for (let n = 1140; n < 1210; n++) {
  const h = M.fit.backendHandoff({ from: 'claude', to: 'codex', title: 'a task', turns: [{ role: 'user', text: `${'w'.repeat(n)} ${key} ${'more '.repeat(200)}` }] })
  if (shows(h.text, secret) || !h.text.includes('… (cut)') || h.redacted !== (h.text.match(/\[redacted/g) ?? []).length) handed.push(`${n} ${h.redacted} ${h.text.slice(-300)}`)
}
ok('scrub-places.handoff.1 a conversation handed to another agent is not cut inside a key, and the count says what was taken out', handed.length === 0, say(handed))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
