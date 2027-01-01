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
    export { taskSeedFromPaste } from './src/shared/paste-task'
    export { stepTitle } from './src/shared/agent-run'
    export { parseDiffLines } from './src/main/git-args'
    export { createScrollbackLog } from './src/main/scrollback-log'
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
const body = Array.from({ length: 12 }, row), pem = ['-----BEGIN OPENSSH PRIVATE KEY-----', ...body, 'q0QWyx7Kd9PvLm3sTa8R/b+=', '-----END OPENSSH PRIVATE KEY-----']
const shows = (text, s) => { for (let i = 0; i + 6 <= s.length; i++) if (text.includes(s.slice(i, i + 6))) return true; return false }
const showsPem = (text) => [...body, 'q0QWyx7Kd9PvLm3sTa8R/b+='].some((r) => shows(text, r))

const clip = []
for (let n = 0; n < 130; n++) {
  const t = `${'a '.repeat(n)}${key} and the rest of it, at some length, past every limit here ${'word '.repeat(30)}`
  if (shows(M.outwardClip(t, 80), secret)) clip.push(`clip ${n}`)
  for (const input of [{ command: t }, { description: t }, { plan: t }]) { const shown = M.toolArgument(input); if (shows(shown, secret) || !shown.startsWith('a') && n > 0) clip.push(`tool ${n} ${shown}`) }
  if (/\[[^\]]*…$/.test(M.outwardClip(t, 80))) clip.push(`half a placeholder ${n}`)
  const pasted = M.taskSeedFromPaste(`Error: ${t}`)
  if (pasted === null || shows(pasted.title, secret)) clip.push(`pasted ${n}`)
  if (shows(M.stepTitle(t), secret)) clip.push(`step ${n}`)
}
ok('scrub-places.clip.1 a short line from a long text, and what a tool was asked to do, never end inside a key', clip.length === 0 && M.outwardClip('word '.repeat(99), 20).length <= 20 && M.outwardClip('short', 20) === 'short' && M.outwardClip('word '.repeat(99), 20).endsWith('…'), say(clip))

/* Every line of a diff is known here to be a key's or not, so what comes back can be held against it. */
const KEY = (mark) => pem.map((l) => ({ l: mark + l, key: true }))
const plain = (...l) => l.map((x) => ({ l: x, key: false })), lines = []
const look = (name, given) => {
  const got = M.outwardLines(given.map((x) => x.l))
  if (got.length !== given.length) lines.push(`${name}: ${got.length} lines of ${given.length}`)
  given.forEach((x, i) => { if (x.key ? showsPem(got[i] ?? '') || got[i] === '' : got[i] !== x.l) lines.push(`${name} line ${i}: ${say([x.l, got[i]])}`) })
}
const code = ['const a = 1', '', '  return a', '', '', '}', '', '}']
for (const mark of ['', '+', '- ', ' ']) {
  const whole = [...plain(...code.map((l) => mark + l)), ...KEY(mark), ...plain(...code.map((l) => mark + l))]
  for (let from = 0; from < whole.length - 1; from++) for (let to = from + 1; to <= whole.length; to++) {
    const part = whole.slice(from, to), rows = part.filter((x) => x.key && body.some((r) => x.l.includes(r)))
    // A header or a footer with no row beside it is only a word about keys, and stays.
    if (rows.length > 0) look(`${mark} ${from}-${to}`, part)
  }
}
look('a replaced key', [...KEY('-'), ...KEY('+'), ...plain(' b', ' c')])
look('two keys, a line between', [...KEY(''), ...plain(''), ...KEY(''), ...plain('b')])
look('python', [{ l: `KEY = '''${pem[0]}`, key: true }, ...KEY('').slice(1), ...plain('', '', 'def f():', '    return 1')])
look('encrypted', [KEY('+')[0], { l: '+Proc-Type: 4,ENCRYPTED', key: true }, { l: '+DEK-Info: AES-128-CBC,0011223344', key: true }, ...KEY('+').slice(1), ...plain('+', '+const x = 1', '+y')])
look('strings about keys', plain("  begin: '-----BEGIN PRIVATE KEY-----',", '}', 'const z = 2', "  end: '-----END PRIVATE KEY-----',", '}', 'next'))
look('a scheme', plain('+ the scheme is Bearer', '+authorizationHeaderName: string', '+ next', '+ last'))
let r = 3
const pick = (n) => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 2147483648 * n) }
for (let n = 0; n < 4000; n++) look(`mix ${n}`, Array.from({ length: 2 + pick(5) }, () => pick(3) === 0 ? KEY(['', '+', '-'][pick(3)]) : plain(...Array.from({ length: 1 + pick(4) }, () => ['', '', '}', 'a = 1', '+', '+b', ' return', '// -----'][pick(8)]))).flat())
const other = M.outwardLines([`+token = ${key}`, ' b', `id=${body[0]};`, `id=${body[1]};`, 'c'])
if (shows(other[0], secret) || !other[0].startsWith('+token = [redacted') || other[1] !== ' b' || showsPem(other.join('\n')) || !other[3].startsWith('id=') || other[4] !== 'c') lines.push(`other secrets ${say(other)}`)
ok('scrub-places.lines.1 a diff drawn line by line shows no part of a private key, wherever the diff begins or ends, and every other line comes back as it was at its own place: with blank and repeated lines, two keys, code about keys, and 4,000 random mixes', lines.length === 0, `${lines.length} ${say(lines)}`)
const lock = ['    "node_modules/a": {', `      "integrity": "sha512-${letters(ALNUM, 86)}==",`, `ssh-ed25519 AAAA${letters(ALNUM, 64)} amy@laptop`, `256 SHA256:${letters(ALNUM, 43)} amy (ED25519)`, '    }']
ok('scrub-places.lines.2 a lock file\'s hashes and a public key stay as they are', M.outwardLines(lock).join('\n') === lock.join('\n'), say(M.outwardLines(lock)))

const big = (...l) => M.parseDiffLines(['@@ -1 +1 @@', ...l].join('\n') + '\n'), wide = 'x'.repeat(600 * 1024)
const d1 = big(`-${wide}`, `+${wide}`), d2 = big(' a', `+${wide}`, '+b', '+c'), d3 = big(' a', '+b')
ok('scrub-places.lines.3 a diff over the limit ends at a whole line, and the lines it left out are counted, so that the page says there are more', d1.lines.length === 1 && d1.truncated === 2 && d2.lines.length === 2 && d2.truncated === 3 && d3.lines.length === 3 && d3.truncated === 0, say([d1, d2, d3].map((d) => [d.lines.length, d.truncated])))

const seam = []
for (let n = 0; n < key.length + 4; n++) {
  const shown = M.checkOutputShown({ head: `started\n${key.slice(0, n)}`, tail: `${key.slice(n)} ok\nfinished`, elided: 900 }, 'a check')
  if (shows(shown, secret) || !shown.startsWith('started') || !shown.endsWith('finished') || !shown.includes('900')) seam.push(`${n} ${shown}`)
}
for (let n = 20; n < pem.join('\n').length; n += 9) { const all = pem.join('\n'); if (showsPem(M.checkOutputShown({ head: `a\n${all.slice(0, n)}`, tail: `${all.slice(n)}\nb`, elided: 5 }, 'a check'))) seam.push(`pem ${n}`) }
ok('scrub-places.check.1 what a check printed does not show half a key on either side of the part that was left out', seam.length === 0 && M.checkOutputShown({ head: 'a\nb', tail: '', elided: 0 }, 'a check') === 'a\nb', say(seam))

const wires = [], MAX = 64 * 1024
for (let n = 0; n < key.length; n++) {
  // One line over the limit, and then one batch over it: the cut falls in the key.
  const long = new M.LineGate('a terminal', 0)
  long.push(`${'x '.repeat(900)}${key}${' y'.repeat(Math.floor((MAX - (key.length - n)) / 2))}`); long.push('\n')
  const a = long.take(1000) ?? ''
  const many = new M.LineGate('a terminal', 0), rest = `${' y'.repeat(150)}\n`
  many.push(`${'x '.repeat(900)}\n${key} ${'z'.repeat((MAX - (key.length - n) - 2) % rest.length)}\n${rest.repeat(Math.floor((MAX - (key.length - n) - 2) / rest.length))}`)
  const b = many.take(1000) ?? ''
  if (a.length < 60_000 || b.length < 60_000 || shows(a, secret) || shows(b, secret)) wires.push(`${n} ${a.length} ${b.length} ${a.slice(0, 50)} ${b.slice(0, 50)}`)
}
const shared = new M.LineGate('a terminal', 0)
for (const l of pem.slice(0, 5)) shared.push(`${l}\n`)
const one = shared.take(2000) ?? ''
for (const l of [...pem.slice(5), 'done']) shared.push(`${l}\n`)
const second = shared.take(3000) ?? ''
if (showsPem(one + second) || !second.endsWith('done')) wires.push(say([one, second]))
ok('scrub-places.wire.1 a terminal\'s lines sent on do not start inside a key, when one line or one batch is over the limit, nor show a private key that two batches share', wires.length === 0, say(wires))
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

async function scrollback() {
  const logs = mkdtempSync(join(tmpdir(), 'scrub-scroll-')), bad = []
  try {
    const half = Math.floor(key.length / 2), a = key.slice(0, half + 8), b = key.slice(half + 8)
    // A blank after a colour inside the key; a cursor move or a cleared line right after it, with no blank to the end.
    const ways = { colour: [`${a}\x1b[31m${b} after`, 'after'], 'long colour': [`${a}\x1b[38;2;10;20;30m${b} after`, 'after'], title: [`${a}\x1b]0;a title\x07${b} after`, 'after'], grep: [`${a}\x1b[01;31m\x1b[K${b} after`, 'after'], 'grep end': [`${a}\x1b[m\x1b[K${b} after`, 'after'], tput: [`${a}\x1b(B\x1b[m${b} after`, 'after'], hide: [`${a}\x1b[?25l${b} after`, 'after'], move: [`${key}\x1b[5;1Hafter`, 'after'], clear: [`${key}\x1b[2Kafter`, 'after'] }
    for (const [name, [text, rest]] of Object.entries(ways)) {
      for (let into = 1; into < half; into++) {
        const log = M.createScrollbackLog({ dir: logs, tailWindowBytes: text.length - into }), id = `${name.replace(' ', '')}${into}`
        log.append(id, `${text}`); await log.idle(id)
        const shown = (await log.tail(id, 5)).join('\n')
        if (shows(shown, secret) || !shown.includes(rest)) bad.push(`${name} ${into}: ${shown}`)
      }
    }
  } finally { rmSync(logs, { recursive: true, force: true }) }
  ok('scrub-places.scrollback.1 the end of a log that starts inside a key shows no part of it: a code does not end the word, unless there is no blank and it moves the cursor or clears a line', bad.length === 0, say(bad))
}

scrollback().then(() => {
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
}, (e) => { console.error(e); process.exit(1) })
