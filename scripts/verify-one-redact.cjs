/* Run with: node scripts/verify-one-redact.cjs
   M1312. The scrubber finds a key whatever stands against it, leaves ordinary words whole, and is quick on any text. */
const { buildSync } = require('esbuild')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-redact.cjs')
buildSync({ entryPoints: [join(ROOT, 'src/shared/redact.ts')], outfile: out, bundle: true, platform: 'node', format: 'cjs' })
const { redactSecrets } = require(out)
const say = (x) => JSON.stringify(x)
const body = (n) => 'a1B2c3D4e5F6g7H8'.repeat(6).slice(0, n)
/* Put together here, so that no scanner takes this file for a leak. */
const KEYS = {
  aws: `AK${'IA'}Q1W2E3R4T5Y6U7I8`, github: `gh${'p_'}${body(36)}`, 'github fine': `github${'_pat_'}${body(40)}`, slack: `xo${'xb-'}${body(24)}`,
  google: `AI${'za'}${body(35)}`, gitlab: `gl${'pat-'}${body(20)}`, jwt: `ey${'J'}${body(20)}.ey${'J'}${body(20)}.${body(30)}`,
  ...Object.fromEntries(['o', 'u', 's', 'r'].map((x) => [`github ${x}`, `gh${x}_${body(36)}`])), ...Object.fromEntries(['a', 'p', 'o', 'r', 's'].map((x) => [`slack ${x}`, `xox${x}-${body(24)}`])), 'stripe rk': `rk${'_test_'}${body(24)}`,
  'github short': `gh${'p_'}${body(24)}`,
  bearer: `Bea${'rer '}${body(30)}`, api: `sk${'-'}ant-${body(40)}`, stripe: `sk${'_live_'}${body(24)}`, npm: `np${'m_'}${body(36)}`, 'hugging face': `h${'f_'}${body(34)}`
}
/** Their prefix also ends ordinary words, so a letter right before one is taken for a word. */
const WORDY = new Set(['api', 'github short', 'stripe', 'stripe rk', 'npm', 'hugging face', 'bearer'])
const ESC = '\x1b'
const BESIDE = {
  nothing: '', digit: '1', underscore: '_', 'KEY_': 'KEY_', equals: 'KEY=', quote: '"',
  colour: `${ESC}[32m`, 'colour after a word': `word${ESC}[32m`, 'long colour': `${ESC}[38;2;255;255;255;48;2;100;100;100m`, 'colon colour': `${ESC}[38:2::255:100:0m`, reset: `${ESC}(B${ESC}[m`, cursor: `${ESC}[?25l`, 'one byte': '\x9b32m',
  clear: `word${ESC}[K`, home: `word${ESC}[H`, move: `word${ESC}[2;1H`, index: `${ESC}M`, 'written clear': '\\x1b[K', 'written set': '\\x1b(B', 'written e': '\\e[m', 'written b': '\\b', 'written f': '\\f', 'written v': '\\v',
  'lost escape': '[32m', caret: '^[[32m', 'written colour': '\\u001b[32m', 'written x': '\\x1b[0m', 'written octal': '\\033[1;31m',
  'written newline': '\\n', twice: '\\\\n', 'written u': '\\u000a', 'written U': '\\U0000000a', 'written 012': '\\012', percent: '%0A', 'percent space': '%20'
}
/* The same colours with a word before them, so that the guard has to know each. */
for (const [name, x] of Object.entries(BESIDE)) if (/colou?r|reset|cursor|one byte|written|caret|escape|index|octal/.test(name) && !x.startsWith('word')) BESIDE[`word, ${name}`] = `word${x}`
BESIDE.plain = `word${ESC}[m`; BESIDE.set = `word${ESC}(B`
const left = (key, text) => { const r = redactSecrets(text); return r.count !== 1 || r.text.includes(key.slice(-12)) || r.text.includes(key.slice(0, 14)) }

const before = [], after = [], letters = []
for (const [kind, key] of Object.entries(KEYS)) {
  for (const [name, x] of Object.entries(BESIDE)) if (left(key, `see ${x}${key} end`)) before.push(`${name} ${kind}`)
  for (const x of ['_x', '-', '.', 'x', '9', '"', `${ESC}[0m`, '\\n', '%0A', ',', '']) if (left(key, `see ${key}${x} end`)) after.push(`${kind} ${say(x)}`)
  if (!WORDY.has(kind) && left(key, `see x${key} end`)) letters.push(kind)
}
ok('one-redact.1 a key is found whatever stands right before it', before.length === 0, before.join(', '))
ok('one-redact.2 and whatever comes right after it', after.length === 0, after.join(', '))
ok('one-redact.3 a letter before it hides none but the kinds whose beginning ends ordinary words', letters.length === 0, letters.join(', '))

const split = Object.entries(KEYS).filter(([, key]) => { const r = redactSecrets(`a ${ESC}[1m${key.slice(0, 9)}${ESC}(B${ESC}[m${ESC}[K${key.slice(9)}${ESC}[0m z`); return r.count !== 1 || !/^a \x1b\[1m(?:Bearer )?\[redacted [a-z ]+\]\x1b\(B\x1b\[m\x1b\[K\x1b\[0m z$/.test(r.text) })
ok('one-redact.4 a key with colours inside it goes whole, and every colour stays', split.length === 0, split.map(([k]) => k).join(', '))
const bright = `${ESC}[31mred${ESC}[0m plain ${ESC}[1;4mtask-list-for-the-whole-of-next-week${ESC}[m\n`
ok('one-redact.5 coloured text with no key in it comes back byte for byte', redactSecrets(bright).text === bright && redactSecrets(bright).count === 0, say(redactSecrets(bright)))
const moved = redactSecrets(`${KEYS.github}${ESC}[1Cis${ESC}[1Cyours ${KEYS.aws}${ESC}[2;1HDone`)
ok('one-redact.11 words a cursor move sets apart from a key stay', moved.text === `[redacted github token]${ESC}[1Cis${ESC}[1Cyours [redacted aws key]${ESC}[2;1HDone`, say(moved))
const two = redactSecrets(`${ESC}[32mone${ESC}[0m ${KEYS.github} ${ESC}[33mtwo${ESC}[0m ${KEYS.aws} ${ESC}[34mthree${ESC}[0m`)
ok('one-redact.6 around two keys everything is where it was', two.count === 2 && two.text === `${ESC}[32mone${ESC}[0m [redacted github token] ${ESC}[33mtwo${ESC}[0m [redacted aws key] ${ESC}[34mthree${ESC}[0m`, say(two))

const PLAIN = [
  'task-management-system-for-everybody', 'risk-assessment-of-the-payment-flow', 'disk-usage-by-folder-2026-12-24', 'kiosk-mode-for-the-front-desk-tablet', '[ask-me-anything-about-the-release]', '\\task-runner-configuration-file.json', 'C:\\new\\task-runner-configuration-file',
  'risk_test_environmentvariables', 'disk_live_migrationcheckpoint', 'shelf_3f2a9c1be0d74f5a8b6c7d8e9f0a1b2c3d4e5f60', 'pnpm_3f2a9c1be0d74f5a8b6c7d8e9f0a1b2c3d4e5f60', 'npm_config_registry_and_the_rest_of_the_settings_there',
  '3f2a9c1be0d74f5a8b6c7d8e9f0a1b2c3d4e5f60', '550e8400-e29b-41d4-a716-446655440000', 'sha512-' + Buffer.from('an integrity hash from a lock file, sixty-four bytes long, ok').toString('base64'),
  '/Users/somebody/projects/terminal-canvas/src/shared/a-very-long-file-name-that-goes-on-and-on.ts', 'https://example.com:8080/a/b?c=d@e', 'me@example.com: hello', 'http://localhost:5173/', 'the token is in the token field', 'highp_vec4', 'import OAuth2PasswordBearer\nlogging.basicConfig(level=1)', 'highs_3f2a9c1be0d74f5a8b6c7d8e9f0a1b2c3d4e5f60', 'highp_fragmentShaderPrecisionOfTheWholeOfTheThing', 'messages_sk-SK-translations-bundle.json', 'http://:8080,a@b', 'C:\\docs\\ask-the-team-about-the-release.md', 'keyJson.eyJsonSchema.description', 'eyJa.bbbbbbbbbb.cccccccccc', 'eyJaaaaaaaaaa.b.cccccccccc', 'eyJaaaaaaaaaa.bbbbbbbbbb.c', 'config.keyJsonSchema.properties.description', 'monkeyJavascript.prototype.constructor'
]
const touched = PLAIN.filter((x) => { const r = redactSecrets(x); return r.count !== 0 || r.text !== x })
ok('one-redact.7 ordinary words, hashes, paths and addresses stay whole', touched.length === 0, touched.join(' | '))
const url = redactSecrets('x_https://ann:pw1:pw2@h/ redis://:only@h postgres://$&:pw@h'), again = redactSecrets(url.text)
ok('one-redact.8 a password in an address goes, with a user before it or none, and is counted once however often it is read', url.text === 'x_https://ann:[redacted]@h/ redis://:[redacted]@h postgres://$&:[redacted]@h' && url.count === 3 && again.count === 0, say([url, again]))
const pem = (n, b) => `-----BEGIN ${n}PRIVATE KEY-----\n${b}\n-----END ${n}PRIVATE KEY-----`
const pems = redactSecrets(`a ${pem('RSA ', 'AAA')} b ${pem('', `x ${KEYS.github}`)} c -----BEGIN PRIVATE KEY-----`)
ok('one-redact.9 two private keys are two, one inside is not counted apart, and what is between them stays', pems.count === 2 && pems.text === 'a [redacted private key] b [redacted private key] c -----BEGIN PRIVATE KEY-----', say(pems))

const HOSTILE = ['YWFaUTh+', `auth ${'YWJj\n'.repeat(2000)}`, `auth ${'YWJjYWJjYWJjYWJj\n'.repeat(500)}`, 'auth=', 'Basic aaaa', 'aUtH\n', 'bAsIC\n', 'Basic aUtH\n', `${'YWFh'.repeat(4)}aUtH\n`, `${'YWFh'.repeat(18)}aUtH\n`, `${'YWFh'.repeat(18)}bAsIC\\n`, `Basic ${'YWFh'.repeat(18)}\n`, 'Basic ', 'basic', 'Basic aaaa ', 'Authorization: Basic ', 'Authorization:', 'eyJ', 'xeyJ', 'xeyJaaaaaaaa.', 'xeyJ.eyJ', `x${ESC}[1meyJ`, 'eyJ-', 'eyJaaaaaaaa.', 'a.', 'a-', 'a://', 'a:', 'a://b:', 'ghp_', 'sk-', '_sk-', 'sk_live_', 'Bearer ', 'Bearer', 'AKIA', 'AIza', 'xoxb-', 'npm_', '\\', '\\u', '%0', '[1', '[', ESC, `${ESC}[`, `${ESC}[1m`, `${ESC}[1`, `${ESC}(`, '\x9b', '-----BEGIN PRIVATE KEY-----', '-----BEGIN ', '-----BEGIN A', '-----END PRIVATE KEY-----', '-', ' ', 'A', '1', '\n', `${ESC}[1meyJ`, `${KEYS.github} `, `${ESC}[1m${KEYS.github}${ESC}[m `]
const slow = HOSTILE.map((x) => { const text = x.repeat(Math.ceil(400_000 / x.length)), t = performance.now(); redactSecrets(text); return [x, Math.round(performance.now() - t)] }).sort((a, b) => b[1] - a[1])
ok('one-redact.10 400,000 characters of anything take well under a second', slow[0][1] < 1000, say(slow.slice(0, 4)))

let whole = true
try { redactSecrets('A'.repeat(12_000_000)); redactSecrets('eyJ'.repeat(4_000_000)); redactSecrets(`Basic ${'A'.repeat(12_000_000)}`) } catch { whole = false }
ok('one-redact.12 one word of twelve million letters is read and not refused', whole, '')

const b64 = (x) => Buffer.from(x).toString('base64'), pw = b64('amy:hunter2-and-more'), odd = b64('amy:pässwörd')
const long = b64(`amy:${'correct-horse-9-'.repeat(12)}hunter2-and-more`), latin = Buffer.from(`amy:${'pässwörd-'.repeat(12)}hunter2-and-more!`, 'latin1').toString('base64'), late = Buffer.from(`amy:${'correct-horse-9-'.repeat(7)}${'pässwörd-'.repeat(8)}!!`, 'latin1').toString('base64')
const open = [`curl -H "Authorization: Basic ${pw}" x`, `{"Authorization":"Basic ${pw}"}`, `{\\"authorization\\": \\"Basic ${pw}\\"}`, `> proxy-authorization: basic ${pw}`, `Authorization: Basic ${odd}`, `headers.set('Authorization', 'Basic ${pw}')`, `tried Basic ${pw} and failed`, `Authorization: Basic ${ESC}[1m${pw}${ESC}[0m`,
  `Authorization: Basic ${pw.slice(0, 15)}\n  ${pw.slice(15)}`, `Basic ${pw.slice(0, 13)}\r\n${pw.slice(13)}\nnext`, `"Basic ${Buffer.from('amy:???>>>???').toString('base64').replace(/\//g, '\\/')}"`, `'Basic ' + '${pw}'`, `Basic%20${pw}`, `{"auths": {"h": {"auth": "${pw}"}}}`, `{"auth": "Basic ${pw}"}`, `auth=Basic ${pw}`, `proxy-auth: Basic ${odd}`, `Basic auth: ${pw}`, `Using basic auth\nBasic ${pw}`, `Trying basic programming\nBasic ${pw}`, `"auth": "${odd}"`, `Basic ${b64('amy:hunter2-and-more\n')}`, `Basic ${b64('a:bc')} ${'!'.repeat(20)}`,
  `Authorization: Basic ${long.match(/.{1,60}/g).join('\n ')}\nAccept: all`, `auth: ${long.match(/.{1,60}/g).join('\\n')}`, `Authorization: Basic ${latin.match(/.{1,60}/g).join('\n')}`, `Authorization: Basic ${latin.match(/.{1,60}/g).join('\n')}.`, `Authorization: Basic ${latin.match(/.{1,60}/g).join("\n")}:x`, `Authorization: Basic ${late.match(/.{1,60}/g).join('\n')}`, `//npm.example.com/:_auth=${pw} basic `,
  `{"name":"Authorization","value":"Basic ${odd}"}`, `[Authorization] => Basic ${odd}`, `'Authorization': b'Basic ${odd}'`, `authorization: [ 'Basic ${odd}' ]`, `authorization: >-\n  Basic ${odd}`]
  .filter((x) => { const r = redactSecrets(x), twice = redactSecrets(r.text); return r.count !== 1 || r.text.includes(pw.slice(0, 8)) || r.text.includes(odd.slice(0, 8)) || !r.text.includes('[redacted password]') || [pw, odd, long, latin, late, b64('a:bc')].some((x) => r.text.includes(x.slice(-8))) || twice.count !== 0 })
ok('one-redact.13 a name and a password sent as Basic go, with what stands round them left', open.length === 0, open.join(' | '))
const noise = Buffer.from([97, 58, 98, 200, 65, 66, 67, 68, 69]).toString('base64')
const kept = [`auth: ${noise}`, 'Basic authentication is off', 'the basic understanding-of-it', 'Visual Basic programming', 'basic internationalization', 'BASIC configuration/setup', 'Authorization: basic', 'basicConfig(level=1)', 'Authorization: Basic authentication is required', 'Basic Only', 'basic M106', `Basic ${b64('hello there, all')}`, 'auth: true', '"auth": "none-of-the-above"', `Basic ${'x'.repeat(40)}\nnext`].filter((x) => redactSecrets(x).text !== x)
for (const next of ['OK', 'Via', 'TE']) for (let i = 0; i < 30; i++) { const t = `Basic ${b64(`amy:hunter-2-${String.fromCharCode(97 + i % 26)}${i % 10}`)}\n${next}`; if (!redactSecrets(t).text.endsWith(`]\n${next}`)) kept.push(t) }
for (const next of ['X-Request-ID: z', 'HTTP/1.1 200', 'src/main/index.ts', 'README.md']) { const t = `Authorization: Basic ${b64('amy:correct-horse-battery-9-staples-')}\n${next}`; if (!redactSecrets(t).text.endsWith(`]\n${next}`)) kept.push(t) }
ok('one-redact.14 and the word basic before an ordinary word takes nothing', kept.length === 0, kept.join(' | '))
const quiet = [`${ESC}7`, `${ESC}=`, `${ESC}>`, `${ESC}[?25l`, `${ESC}[?2004h`, `${ESC})0`].filter((c) => { const r = redactSecrets(`a ${KEYS.github.slice(0, 15)}${c}${KEYS.github.slice(15)} z`); return r.text !== `a [redacted github token]${c} z` })
ok('one-redact.15 a code that only sets something, inside a key, does not hide it', quiet.length === 0, say(quiet))

const failed = results.filter((x) => !x.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
