/* Run with: node scripts/verify-one-phone-page.cjs
   M1311. The page a paired phone gets, what it is told, and the code it scans:
   the code is read back here by a reader written from the standard and sharing nothing with the writer. */
const { buildSync } = require('esbuild')
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-phone-page.cjs')
buildSync({
  stdin: { resolveDir: ROOT, loader: 'ts', contents: `
    export * from './src/shared/phone-qr'
    export * from './src/main/phone-rooms'
    export * from './src/main/phone-verbs'
    export * from './src/shared/phone-page'
    export { SEND_BACK_PLAIN } from './src/shared/decide'
    export * from './src/main/phone-pages'
    export * from './src/phone/words'
    export * as door from './src/phone/door'
    export { Proof, Waits } from './src/phone/Item'
    export { createElement } from 'react'
    export { renderToStaticMarkup } from 'react-dom/server'
    export { handoverState, applyEvent } from './src/shared/rooms'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, jsx: 'automatic', loader: { '.css': 'empty', '.woff2': 'empty' }
})
const T = require(out)
const say = (x) => JSON.stringify(x)

/* ---- a reader ------------------------------------------------------------- */
const mul = (a, b) => { let r = 0; for (; b > 0; b >>= 1) { if (b & 1) r ^= a; a = (a << 1) ^ (a & 128 ? 0x11d : 0) } return r }
/** version: [blocks and their data bytes, check bytes in each], from the standard's table for level M. */
const SHAPE = { 1: [[16], 10], 2: [[28], 16], 3: [[44], 26], 4: [[32, 32], 18], 5: [[43, 43], 24], 6: [[27, 27, 27, 27], 16], 7: [[31, 31, 31, 31], 18], 8: [[38, 38, 39, 39], 22], 9: [[36, 36, 36, 37, 37], 22], 10: [[43, 43, 43, 43, 44], 26] }
const MID = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] }
function read(m) {
  const n = m.length, v = (n - 17) / 4, [sizes, check] = SHAPE[v]
  let f = 0
  for (const [r, c] of [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]) f = f * 2 + (m[r][c] ? 1 : 0)
  f ^= 0x5412
  if (f >> 13 !== 0) return 'not level M'
  const mask = (f >> 10) & 7
  const flip = [(r, c) => (r + c) % 2, (r) => r % 2, (_r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => (r * c) % 2 + (r * c) % 3, (r, c) => ((r * c) % 2 + (r * c) % 3) % 2, (r, c) => ((r + c) % 2 + (r * c) % 3) % 2][mask]
  const last = n - 7
  const taken = (r, c) => r === 6 || c === 6 || (r < 9 && (c < 9 || c > n - 9)) || (r > n - 9 && c < 9) ||
    (v >= 7 && ((r < 6 && c > n - 12) || (c < 6 && r > n - 12))) ||
    MID[v].some((a) => MID[v].some((b) => !(a === 6 && (b === 6 || b === last)) && !(a === last && b === 6) && Math.abs(r - a) < 3 && Math.abs(c - b) < 3))
  const bits = []
  let up = true
  for (let x = n - 1; x > 0; x -= 2) {
    if (x === 6) x = 5
    for (let k = 0; k < n; k++) for (const c of [x, x - 1]) { const r = up ? n - 1 - k : k; if (!taken(r, c)) bits.push(Number(m[r][c]) ^ (flip(r, c) === 0 ? 1 : 0)) }
    up = !up
  }
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  const blocks = sizes.map(() => [])
  let i = 0
  for (let k = 0; k < Math.max(...sizes); k++) sizes.forEach((s, b) => { if (k < s) blocks[b].push(bytes[i++]) })
  const data = blocks.flatMap((b) => [...b])
  for (let k = 0; k < check; k++) blocks.forEach((b) => b.push(bytes[i++]))
  // Every block, taken as a polynomial, is nothing at each power of two. One wrong bit anywhere and it is not.
  for (const b of blocks) for (let k = 0, x = 1; k < check; k++, x = mul(x, 2)) if (b.reduce((a, y) => mul(a, x) ^ y, 0) !== 0) return 'the check bytes do not fit'
  const stream = data.map((b) => b.toString(2).padStart(8, '0')).join(''), len = v < 10 ? 8 : 16
  if (stream.slice(0, 4) !== '0100') return 'not bytes'
  const count = parseInt(stream.slice(4, 4 + len), 2)
  return Buffer.from(Array.from({ length: count }, (_, k) => parseInt(stream.slice(4 + len + k * 8, 12 + len + k * 8), 2))).toString()
}

const main = async () => {
  const link = (n) => `https://alexs-mac.local:51234/#pair=${'aZ9_-kQ'.repeat(40)}`.slice(0, n)
  const wrong = Array.from({ length: 213 }, (_, i) => link(i + 1)).filter((t) => read(T.qrOf(t)) !== t)
  ok('one-phone-page.qr.1 every link up to 213 characters reads back as itself, check bytes and all', wrong.length === 0, say(wrong.slice(0, 3).map((t) => [t.length, read(T.qrOf(t))])))
  const longest = `https://${'a'.repeat(63)}.local:65535/#pair=${'A'.repeat(27)}`
  ok('one-phone-page.qr.2 the longest name a Mac can have still fits, and what does not fit is no code at all', read(T.qrOf(longest)) === longest && T.qrOf('x'.repeat(214)) === null, String(longest.length))
  const bent = T.qrOf(link(85)).map((r) => [...r]); bent[20][20] = !bent[20][20]
  ok('one-phone-page.qr.3 the reader notices one wrong square', read(bent) !== link(85), read(bent))

  /* ---- what the phone is told ---------------------------------------------- */
  const token = `ghp_${'a1B2c3D4e5'.repeat(4).slice(0, 36)}`
  const change = { base: 'abc', content: '1'.repeat(32) }
  const at = (n) => 1_000 + n
  const start = { kind: 'assigned', agent: 'p:a', at: at(0), by: 'lead' }, built = { kind: 'built', agent: 'p:a', at: at(1), change, said: 'SAID-BY-AGENT' }
  const room = (id, events, more = {}) => ({ id, name: id, goal: `Goal of ${id}`, team: [{ agentId: 'p:a', panelId: 'PANEL-ID' }], plan: events.map((_, i) => ({ itemId: `${id}${i}` })), handovers: events.map((e, i) => ({ itemId: `${id}${i}`, events: e })), memory: [{ id: 'm', text: 'MEMORY', by: 'you', at: 1 }], rule: 'ask', moves: [{ id: 'v', kind: 'goal', by: 'lead', why: 'LEAD-WHY', at: 1, seq: 1, changes: [] }], createdAt: 1, rev: 1, ...more })
  const quiet = room('quiet', [[], [start], [start, built]])
  const loud = room('loud', [[start], [start, { kind: 'blocked', at: at(2), why: `The merge failed: ${token}` }]], { goal: `Ship it with ${token}` })
  const ws = { workItems: [{ id: 'quiet0', title: 'First' }, { id: 'loud1', title: `Use ${token}`, detail: 'TASK-DETAIL', worktreePath: '/Users/me/lane' }], rooms: [quiet, loud] }
  const rooms = T.phoneRooms(ws, null)
  const told = say(rooms)
  ok('one-phone-page.told.1 a key pasted into a title, a goal or a reason does not leave', !told.includes(token) && rooms[0].tasks[0].title.startsWith('Use ') && rooms[0].goal.startsWith('Ship it'), told)
  ok('one-phone-page.told.2 only what is named leaves: no agent, panel, words of theirs, path, detail, memory or lead\'s move', !/PANEL-ID|SAID-BY|MEMORY|LEAD-WHY|TASK-DETAIL|\/Users|p:a|"abc"/.test(told), told)
  ok('one-phone-page.told.3 the room that waits for you is first, and in it the task that does', rooms[0].name === 'loud' && /merge failed/.test(rooms[0].tasks[0].waits), told)
  const lines = rooms[1].tasks.map(T.taskLine)
  ok('one-phone-page.told.4 work nobody has is never said to be going on', lines[0] === 'Not started' && lines[1] === 'Being built' && /^Built\. Waits/.test(lines[2]), say(lines))
  ok('one-phone-page.told.5 with nothing open there are no rooms, not an error', T.phoneRooms(undefined, null).length === 0, '')
  const live = T.phoneRooms(ws, { items: [{ id: 'x', kind: 'work', title: '', why: '', room: { id: 'quiet', name: 'quiet' } }], rooms: [{ id: 'quiet', name: '', goal: '', state: 'Ada is building' }] })
  ok('one-phone-page.told.7 when the window answered, what waits is its word and not what was last saved', live[0].id === 'quiet' && live[0].state === 'Ada is building' && live[1].state === undefined, say(live))
  ok('one-phone-page.told.6 a long text is scrubbed before it is cut, so half a key cannot slip through', !T.said(`${'x'.repeat(180)} ${token}`, 200).includes('ghp_'), T.said(`${'x'.repeat(180)} ${token}`, 200))
  ok('one-phone-page.words.1 how long ago is never in the future', T.ago(2000, 1000) === 'less than a minute ago' && T.ago(0, 120_000) === '2 minutes ago' && T.ago(0, 9e6) === '2 hours ago', '')

  /* ---- what the phone may do ------------------------------------------------ */
  let clock = 1_000_000, lists = 0, changed = () => {}, window = true
  const did = []
  const closed = { ok: false, no: 'closed', reason: 'NO-WINDOW' }
  const fake = {
    onChanged: (cb) => { changed = cb; return () => {} },
    list: async () => { lists++; return window ? { ok: true, items: [{ id: 'a', kind: 'work', title: 'T', why: 'W' }], rooms: [] } : closed },
    show: async (id) => ({ ok: true, short: { item: { id } }, key: 'KEY', until: 5 }),
    answer: async (...a) => { did.push(a); return { ok: true, said: 'Done.' } }
  }
  let there = null
  const verbs = T.createPhoneVerbs({ decide: () => there, workspace: () => ws, host: () => 'alexs-mac.local', page: () => 'p1', now: () => clock })
  const call = async (name, body) => (await verbs.get(name)({}, body))
  ok('one-phone-page.may.1 a phone can ask for three things and no more', say([...verbs.keys()]) === say(['GET /api/home', 'POST /api/show', 'POST /api/answer']), say([...verbs.keys()]))
  ok('one-phone-page.may.2 only a no, and a send back with no words in it, can come from a phone', say(T.PHONE_MAY) === say(['send-back-plain', 'deny']), say(T.PHONE_MAY))
  const early = (await call('GET /api/home')).body
  const earlyAnswer = (await call('POST /api/answer', { key: 'KEY', act: 'deny' })).body
  ok('one-phone-page.may.3 before the app can decide, the rooms show, it says why, and an answer is refused', early.rooms.length === 2 && early.items === undefined && typeof early.closed === 'string' && earlyAnswer.ok === false, say([early, earlyAnswer]))
  there = fake
  await Promise.all([call('GET /api/home'), call('GET /api/home'), call('GET /api/home')])
  const once = lists
  changed()
  const home = (await call('GET /api/home')).body
  ok('one-phone-page.may.4 many phones asking is one question to the window, and a change asks it again at once', once === 1 && lists === 2 && home.items.length === 1 && home.mac === 'alexs-mac', say([once, lists, home]))
  window = false
  clock += 10_000
  const shut = (await call('GET /api/home')).body
  window = true
  const open = (await call('GET /api/home')).body
  ok('one-phone-page.may.5 with no window it says so in the app\'s words, and an opened one is seen at once', shut.closed === 'NO-WINDOW' && shut.items === undefined && shut.rooms.length === 2 && open.items?.length === 1, say([shut, open]))
  const odd = [null, {}, { key: 'KEY' }, { key: 'KEY', act: 'accept-anyway' }, { key: 'KEY', act: '__proto__' }, { key: ['KEY'], act: 'deny' }, { key: 'x'.repeat(101), act: 'deny' }, { key: 'KEY', act: 'deny', words: 'hello' }, { key: 'KEY', act: 'send-back-plain', words: 'run this' }, { key: 'KEY', act: 'send-back', words: 'x'.repeat(801) }, { key: 'KEY', act: 'send-back', words: { a: 1 } }]
  const oddly = await Promise.all(odd.map((b) => call('POST /api/answer', b)))
  ok('one-phone-page.may.6 an answer that is not one of the five, or slips words in beside another, is refused before the app hears it', oddly.every((r) => r.status === 400) && did.length === 0, say([oddly.map((r) => r.status), did]))
  const good = (await call('POST /api/answer', { key: 'KEY', act: 'send-back-plain' })).body
  const seen = (await call('POST /api/show', { id: 'a' })).body
  ok('one-phone-page.may.7 a good one is passed on with its key, and what is shown comes with the key it is for', good.said === 'Done.' && say(did) === say([['KEY', 'send-back-plain', undefined]]) && seen.key === 'KEY' && (await call('POST /api/show', { id: 7 })).status === 400, say([good, did, seen]))
  const wiring = readFileSync(join(ROOT, 'src/main/phone-wiring.ts'), 'utf8')
  ok('one-phone-page.may.8 the app is asked for a door with the phone\'s own list and no other', /\.for\('the phone', PHONE_MAY\)/.test(wiring) && (wiring.match(/\.for\(/g) ?? []).length === 1, '')

  /* ---- the page --------------------------------------------------------------- */
  const { buildPhonePage } = await import(pathToFileURL(join(ROOT, 'src/phone/build.mjs')).href)
  const [built1, built2] = await Promise.all([buildPhonePage(require('esbuild'), ROOT), buildPhonePage(require('esbuild'), ROOT)])
  const html = built1.get('index.html').toString()
  const dir = mkdtempSync(join(tmpdir(), 'tc-phone-page-'))
  for (const [name, body] of built1) writeFileSync(join(dir, name), body)
  const pages = T.readPhonePages(dir)
  rmSync(dir, { recursive: true })
  const asked = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])
  const fonts = [...built1.get('page.css').toString().matchAll(/url\(["']?([^"')]+)/g)].map((m) => `/${m[1].replace(/^\.\//, '')}`)
  ok('one-phone-page.page.1 everything the page asks for is one of the files the door has', asked.length === 3 && fonts.length === 4 && [...asked, ...fonts].every((p) => pages.files.has(p)) && pages.files.has('/') && !pages.files.has('/id'), say([asked, fonts, [...pages.files.keys()]]))
  ok('one-phone-page.page.2 nothing is written into the page that its own rules would refuse: no script or style in the HTML', !/<script(?![^>]*\ssrc=)[^>]*>/.test(html) && !/<style|\sstyle=|\son\w+=/.test(html), html)
  ok('one-phone-page.page.3 the page carries the name the Mac calls it by, and the same source makes the same name', html.includes(`content="${pages.id}"`) && /^[0-9a-f]{16}$/.test(pages.id) && built2.get('id').equals(built1.get('id')), pages.id)

  const gh = `ghp_${'a1B2'.repeat(9)}`
  const before = ['\\n', '\\\\n', '\\u000a', '\\U0000000a', '\\012', '\\0', '\\a', '%0A', '\\u001b[32m', '\\x1b[0m', '\\033[1;31m', '\x1b[32m', '\n']
  const leaked = before.filter((x) => T.said(`a${x}${gh}`, 200).includes('a1B2'))
  ok('one-phone-page.leaves.key a key behind a colour or a line break, real or written out, does not leave', leaked.length === 0, say(leaked))
  ok('one-phone-page.leaves.plain a backslash in ordinary words is left alone', T.said('C:\\new\\table', 200) === 'C:\\new\\table', T.said('C:\\new\\table', 200))
  const t0 = performance.now()
  for (const x of ['\\', '\\u', '\x1b[', '\\x1b[', '%0', ' ']) T.said(x.repeat(200_000), 200)
  const took = performance.now() - t0
  ok('one-phone-page.leaves.time a title of any length and any make does not hold up the app', took < 2000, `${Math.round(took)} ms`)

  /* ---- what the page does with an answer --------------------------------------- */
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v) }, removeItem: (k) => { m.delete(k) } } }
  globalThis.localStorage = store()
  globalThis.sessionStorage = store()
  const sent = []
  let replies = []
  globalThis.fetch = async (path, o) => {
    sent.push([path, o.body, o.headers['x-tc-phone']])
    const [status, body] = replies.shift() ?? [0]
    if (status === 0) throw new TypeError('Failed to fetch')
    return { ok: status === 200, status, json: async () => body }
  }
  const { door } = T, waits = []
  const press = (here = () => true) => door.press('KEY', 'deny', undefined, here, async (ms) => { waits.push(ms) })
  localStorage.setItem('tc-phone', 'WORD')
  replies = [[0], [0], [200, { ok: true, said: 'Denied.' }]]
  const late = await press(), same = sent.splice(0)
  ok('one-phone-page.does.1 with no answer the same press is sent again, word for word, and only the Mac\'s own reply ends it', late.value.said === 'Denied.' && same.length === 3 && new Set(same.map(say)).size === 1 && waits.length === 2, say([late, same, waits]))
  replies = []
  const never = await press(), tries = sent.splice(0).length
  ok('one-phone-page.does.2 it gives up after four, and then says that nobody knows, not that it was done', never === null && tries === 4, say([never, tries]))
  const left = await press(() => false)
  ok('one-phone-page.does.3 nothing is sent once the person has gone from it', left === null && sent.length === 0, say(sent))
  replies = [[403, { error: 'code' }]]
  const stale = await door.pair('OLD'), kept = door.known(), withIt = sent.splice(0)
  replies = []
  const asleep = await door.pair('OLD'), keptToo = door.known()
  sent.length = 0
  ok('one-phone-page.does.4 an old code, or a Mac that is asleep, does not put out a phone that is in', stale.error === 'code' && asleep.kind === 'unreachable' && kept && keptToo && withIt[0][2] === undefined, say([stale, asleep, kept, keptToo, withIt]))
  replies = [[200, { word: 'NEW' }], [401, { error: 'not-paired' }]]
  const isIn = await door.pair('GOOD'), now = localStorage.getItem('tc-phone'), out2 = await door.home()
  ok('one-phone-page.does.5 a good code changes the key, and a phone the Mac no longer knows forgets it', isIn.kind === 'ok' && now === 'NEW' && out2.kind === 'unpaired' && !door.known(), say([isIn, now, out2]))
  localStorage.setItem('tc-phone', 'BEFORE')
  replies = [[401, { error: 'not-paired' }]]
  const slowTab = door.home()
  localStorage.setItem('tc-phone', 'AFTER')
  await slowTab
  ok('one-phone-page.does.10 an old tab that is refused does not wipe the key a new one was just given', localStorage.getItem('tc-phone') === 'AFTER', String(localStorage.getItem('tc-phone')))
  const turns = [door.outdated('b', 'a'), door.outdated('b', 'a'), door.outdated('a', 'a'), door.outdated('c', 'a')]
  ok('one-phone-page.does.6 an old page loads itself again once for each new one, never round and round', say(turns) === '[true,false,false,true]', say(turns))
  const draw = (what, props) => T.renderToStaticMarkup(T.createElement(what, props))
  const rows = ['work', 'stopped', 'request', 'question', 'plan', 'sign-in'].map((kind) => draw(T.Waits, { item: { id: 'x', kind, title: 'T', why: 'W' }, open: () => {} }).includes('<button'))
  ok('one-phone-page.does.7 a question, a plan and a sign-in are listed and cannot be opened', say(rows) === '[true,true,true,false,false,false]', say(rows))
  const proof = draw(T.Proof, { s: { item: { id: 'x', kind: 'work', title: 'T', why: 'W' }, story: [{ did: 'Ann built it', said: ['It works <b>now</b>'], saw: ['npm test passed'] }], changed: { files: 9, added: 1, removed: 0, list: [{ path: 'new.md', added: 0, removed: 0, note: 'new' }], more: 8 }, checks: [], open: ['Not tried'], can: [] } })
  ok('one-phone-page.does.8 an agent\'s words are in quotation marks and are only words, and what the app saw is not', proof.includes('<q>It works &lt;b&gt;now&lt;/b&gt;</q>') && proof.includes('<span>npm test passed</span>') && proof.includes('Not tried'), proof)
  ok('one-phone-page.does.9 a new file with no count yet says new and not nought, and the rest are counted', />new </.test(proof) && !proof.includes('+0') && proof.includes('8 more files'), proof)

  const src = readFileSync(join(ROOT, 'src/phone/main.tsx'), 'utf8') + readFileSync(join(ROOT, 'src/phone/Item.tsx'), 'utf8') + readFileSync(join(ROOT, 'src/phone/door.ts'), 'utf8')
  ok('one-phone-page.page.4 the page sets no markup from text, and asks for nothing by a full address', !/dangerouslySetInnerHTML|innerHTML|https?:\/\//.test(src), '')
}

main().catch((e) => ok('one-phone-page.run the suite ran to its end', false, String(e?.stack ?? e))).finally(() => {
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
