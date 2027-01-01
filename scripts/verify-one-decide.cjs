/* Run with: node scripts/verify-one-decide.cjs
   M1210. Deciding from outside the window, both halves joined: main's door with
   its keys, and the window's component drawn by the real React over a real
   repository, a real lane, and main's own identity, commit and merge. Only the
   bridge between them and the page's document are stood in for. */
const { buildSync } = require('esbuild')
const { execFileSync, execFile } = require('node:child_process')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const out = join(ROOT, 'out/verify/one-decide.cjs')

/* ── The least of a page that react-dom needs to draw nothing on ── */
const node = (nodeType, nodeName) => ({
  nodeType, nodeName, tagName: nodeName, namespaceURI: 'http://www.w3.org/1999/xhtml', ownerDocument: null, childNodes: [], style: {},
  addEventListener() {}, removeEventListener() {}, appendChild(c) { return c }, removeChild(c) { return c }, insertBefore(c) { return c }, contains: () => false, setAttribute() {}, removeAttribute() {}
})
const document = Object.assign(node(9, '#document'), { createElement: (n) => Object.assign(node(1, n.toUpperCase()), { ownerDocument: document }), activeElement: null, hidden: false, visibilityState: 'visible', documentElement: node(1, 'HTML') })
globalThis.document = document
globalThis.window = Object.assign(globalThis.window ?? {}, { document, addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, HTMLIFrameElement: class {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
document.defaultView = globalThis.window
globalThis.HTMLElement ??= class {}
globalThis.localStorage ??= globalThis.window.localStorage

buildSync({
  stdin: { resolveDir: ROOT, loader: 'tsx', contents: `
    export { createElement } from 'react'
    export { createRoot } from 'react-dom/client'
    export * from './src/shared/rooms'
    export * from './src/shared/decide'
    export { outward } from './src/shared/outward'
    export { createDecide, decideRow, KEY_MS, KEYS_MAX } from './src/main/decide'
    export { default as RuleAccept } from './src/renderer/one/proof/rule-accept'
    export { createRoomsClient } from './src/renderer/rooms/rooms-client'
    export { seedChat, getChat } from './src/renderer/chat/chat-store'
    export { createReviewEngine } from './src/main/review-engine'
    export { createReviewCommitter } from './src/main/review-commit'
    export { createLaneMerger } from './src/main/lane-merge'` },
  outfile: out, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['electron', 'node-pty'], define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'empty', '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'empty', '.ttf': 'empty' }, alias: { '@shared': join(ROOT, 'src/shared'), '@renderer': join(ROOT, 'src/renderer') }, logLevel: 'error'
})
const T = require(out)
const say = (x) => JSON.stringify(x)
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const read = (f) => fs.readFileSync(join(ROOT, f), 'utf8')
const gitRun = (args, opts = {}) => new Promise((done) => execFile('git', args, { env: { ...process.env, ...(opts.env ?? {}) }, encoding: opts.encoding ?? 'utf8', maxBuffer: 1 << 26 }, (error, stdout, stderr) => done({ ok: error === null, stdout: String(stdout), stderr: String(stderr) })))
const base = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'tc-one-decide-')))
const g = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const put = (at, file, text) => fs.writeFileSync(join(at, file), text)

/* ── Main's half on its own ──────────────────────────────────────────────── */
async function mainHalf() {
  const item = { id: T.workId('t1'), kind: 'work', title: 'Work', why: 'This room asks you' }
  const short = (o = {}) => ({ item, story: [], checks: [], open: [], can: ['accept', 'send-back', 'send-back-plain'], ...o })
  const make = (o = {}) => {
    const s = { now: 1000, asked: [], record: [], n: 0, closed: null, short: short(), answer: { kind: 'done', said: 'Merged.' }, ...o }
    s.d = T.createDecide({
      closed: () => s.closed, now: () => s.now, key: () => `k${(s.n += 1)}`, record: (r) => s.record.push(r),
      ask: async (req) => { s.asked.push(req); if (req.kind === 'show') return { kind: 'show', short: s.short, subject: { thing: 'x', landing: 'y' } }; if (req.kind === 'list') return { kind: 'list', items: s.items ?? [item], rooms: [] }; if (s.answer instanceof Error) throw s.answer; await wait(5); return s.answer }
    })
    s.menu = s.d.for('the menu bar', ['accept', 'send-back', 'allow', 'deny']); s.phone = s.d.for('the phone', ['send-back-plain', 'deny'])
    return s
  }
  const a = make(), shown = await a.menu.show(item.id)
  const [one, two] = await Promise.all([a.menu.answer(shown.key, 'accept'), a.menu.answer(shown.key, 'accept')]), three = await a.menu.answer(shown.key, 'send-back', 'no')
  ok('one-decide.key.1 a key is good for one answer: pressed again, or asked again after the reply was lost, it gives the first result and nothing is done twice', one.ok && say(one) === say(two) && say(three) === say(one) && a.asked.filter((r) => r.kind === 'answer').length === 1 && a.record.length === 1 && a.record[0].from === 'the menu bar', say([one, three, a.asked]))
  const b = make(), sb = await b.menu.show(item.id)
  const other = await b.phone.answer(sb.key, 'send-back-plain'), made = await b.menu.answer('guess', 'accept')
  b.now += T.KEY_MS + 1
  const late = await b.menu.answer(sb.key, 'accept')
  ok('one-decide.key.2 another place cannot use it, a made-up one is nothing, and it runs out; none of the three reaches the window', [other, made, late].every((r) => !r.ok && r.no === 'old') && !b.asked.some((r) => r.kind === 'answer'), say([other, made, late]))
  const c = make(), sc = await c.phone.show(item.id)
  const notHis = await c.phone.answer(sc.key, 'accept'), then = await c.phone.answer(sc.key, 'send-back-plain')
  ok('one-decide.may.1 a place is offered only what it may do, is refused the rest, and a refusal does not use the key up', say(sc.short.can) === say(['send-back-plain']) && !notHis.ok && notHis.no === 'refused' && then.ok, say([sc.short.can, notHis, then]))
  const d = make(), sd = await d.menu.show(item.id)
  const empty = await d.menu.answer(sd.key, 'send-back', '  '), long = await d.menu.answer(sd.key, 'send-back', 'x'.repeat(2001)), good = await d.menu.answer(sd.key, 'send-back', ' fix it ')
  ok('one-decide.words.1 sending back needs words the room can keep, and they arrive trimmed', !empty.ok && !long.ok && / 1 letter more/.test(long.reason) && good.ok && d.asked.at(-1).words === 'fix it', say([empty, long, good]))
  const quiet = [make({ answer: null }), make({ answer: new Error('gone') })], q = []
  for (const s of quiet) { const k = await s.menu.show(item.id); q.push(await s.menu.answer(k.key, 'accept'), await s.menu.answer(k.key, 'accept')); q.push(s.record.length, s.asked.filter((r) => r.kind === 'answer').length) }
  ok('one-decide.quiet.1 a window that stops answering is not a no: it says nobody knows, never tries again by itself, and records nothing', [q[0], q[1], q[4], q[5]].every((r) => !r.ok && r.no === 'quiet' && /nobody can say/.test(r.reason)) && q[2] === 0 && q[3] === 1 && q[7] === 1, say(q))
  const e = make({ closed: 'The window is closed.' }), se = [await e.menu.list(), await e.menu.show(item.id)]
  e.closed = null; const ke = await e.menu.show(item.id); e.closed = 'The window is closed.'; se.push(await e.menu.answer(ke.key, 'accept'))
  ok('one-decide.closed.1 with no window every question gets the sentence, and nothing is asked', se.every((r) => !r.ok && r.no === 'closed' && r.reason === 'The window is closed.') && e.asked.length === 1, say(se))
  e.closed = null; const open = await e.menu.answer(ke.key, 'accept')
  ok('one-decide.closed.2 what was refused because nobody could be asked can be pressed again once somebody can', open.ok, say(open))

  const secret = `ghp_${'a1B2'.repeat(9)}`
  const hid = []
  for (const at of ['# token\n', 'a\t', '\u001b', '"', '\\']) { const s = make({ short: short({ item: { ...item, id: T.askId('p', '1'), kind: 'request' }, request: { tool: 'Write', action: '/x', rest: JSON.stringify({ content: `${at}${secret}` }), risk: 'low' }, can: ['allow', 'deny'] }) }); hid.push((await s.menu.show('x')).short) }
  for (const deep of [JSON.stringify({ k: `line\n${secret}` }), JSON.stringify(JSON.stringify({ k: `a\t${secret}` }))]) { const s = make({ short: short({ item: { ...item, id: T.askId('p', '1'), kind: 'request' }, request: { tool: 'Write', action: '/x', rest: JSON.stringify({ content: deep }), risk: 'low' }, can: ['allow', 'deny'] }) }); hid.push((await s.menu.show('x')).short) }
  const named = make({ short: short({ request: { tool: 'x'.repeat(900), action: 'a', risk: 'low' }, can: ['allow', 'deny'] }) })
  ok('one-decide.scrub.4 a secret at the start of a line of what a tool is given is found, and then it can only be denied from here; so is one whose name was cut', hid.every((x) => !say(x).includes(secret) && say(x.can) === '["deny"]') && say((await named.menu.show('x')).short.can) === '["deny"]', say(hid.map((x) => x.request)))
  /* Written out inside JSON, once and twice: what a coloured search leaves before a key, and a line break in Python's spelling. */
  const word = `sk${'-'}ant-${'a1B2c3D4'.repeat(5)}`, hides = []
  for (const at of ['\\u001b[K', '\\\\u001b[K', '\\U0000000a', '\\\\U0000000a']) hides.push((await make({ short: short({ request: { tool: 'Bash', action: `grep ${at}${word}`, risk: 'low' }, can: ['allow', 'deny'] }) }).menu.show('x')).short)
  ok('one-decide.scrub.5 a key right after a written-out code is found', hides.every((x) => !say(x).includes(word.slice(0, 20)) && say(x.can) === '["deny"]'), say(hides.map((x) => x.request)))
  const lots = make({ short: short({ request: { tool: 'Bash', action: '\\'.repeat(100_000), risk: 'low' }, can: ['allow', 'deny'] }) }), t0 = performance.now()
  await lots.menu.show('x')
  const took = Math.round(performance.now() - t0)
  ok('one-decide.scrub.6 a request of 100,000 backslashes does not hold up the app', took < 1000, `${took} ms`)
  const full = make({ short: short() }), oldest = await full.menu.show('x'); for (let i = 1; i < T.KEYS_MAX; i += 1) await full.menu.show('x')
  const twice = [await full.menu.answer(oldest.key, 'accept'), await full.menu.answer(oldest.key, 'accept')]
  ok('one-decide.key.4 a key is still good when there are as many as are kept, and pressed again it says the same', twice[0].ok && say(twice[0]) === say(twice[1]), say(twice))
  const all = { item: { ...item, title: secret, why: secret, who: secret, room: { id: 'r', name: secret } }, standing: secret, asked: secret, changed: { files: 1, added: 1, removed: 0, list: [{ path: secret, added: 1, removed: 0 }] }, story: [{ did: secret, said: [secret], saw: [secret] }], checks: [{ command: secret, outcome: 'passed', onThisChange: true }], open: [secret], landing: secret, cannot: secret, can: [], extra: secret }
  const f = make({ short: all, items: [all.item] }), sf = await f.menu.show(item.id), lf = await f.menu.list()
  ok('one-decide.scrub.1 a secret in any field leaves in none, and a field nobody added here does not leave', T.outward(secret, 'x').redacted > 0 && !say(sf).includes(secret) && !say(lf).includes(secret) && !('extra' in sf.short), say(sf.short))
  const req = (request) => short({ item: { ...item, id: T.askId('p', 'r'), kind: 'request' }, request: { tool: 'Bash', risk: 'low', ...request }, can: ['allow', 'deny'] })
  const cans = []
  for (const r of [{ action: 'npm test' }, { action: `echo ${secret}` }, { action: `${'a '.repeat(2100)}; rm -rf /` }, { action: 'x', rest: 'y '.repeat(2100) }]) cans.push((await make({ short: req(r) }).menu.show('ask/p/r')).short)
  ok('one-decide.whole.1 a request that cannot be shown whole can be denied and not allowed, and says why', say(cans.map((s) => s.can)) === say([['allow', 'deny'], ['deny'], ['deny'], ['deny']]) && cans.slice(1).every((s) => /only be allowed in the app/.test(s.cannot)), say(cans.map((s) => [s.can, s.cannot])))
  const h = make(); const first = await h.menu.show(item.id)
  let held; h.answer = undefined; const slow = T.createDecide({ closed: () => null, now: () => h.now, key: () => `s${(h.n += 1)}`, ask: (r) => (r.kind === 'show' ? Promise.resolve({ kind: 'show', short: short(), subject: { thing: 'x' } }) : new Promise((res) => { held = res })) }).for('m', ['accept'])
  const sk = await slow.show(item.id), going = slow.answer(sk.key, 'accept')
  for (let i = 0; i < T.KEYS_MAX + 5; i += 1) await slow.show(item.id)
  h.now += T.KEY_MS * 2; await slow.show(item.id)
  const again = slow.answer(sk.key, 'accept'); held({ kind: 'done', said: 'ok' })
  ok('one-decide.key.3 many later looks, and ten minutes, do not make it forget an answer that is still on its way', first.ok && (await going).ok && (await again).ok, say(await again))
  const row = T.decideRow({ from: 'the phone', act: 'deny', item: { ...item, id: T.askId('p/1', 'r'), title: 'Ada asks' }, itemId: 't1' }, 5)
  ok('one-decide.record.1 the record names the place, the panel and the task', row.source === 'person' && row.title === 'Denied from the phone: Ada asks' && row.panelId === 'p/1' && row.itemId === 't1', say(row))
  ok('one-decide.id.1 an id made of odd names reads back, and a broken one reads as nothing', say(T.readId(T.askId('a/b', 'c%'))) === say({ panelId: 'a/b', requestId: 'c%' }) && ['', 'work/', 'ask/a', 'work/a/b', 'work/%'].every((x) => T.readId(x) === null))
  let heard = 0; const off = a.menu.onChanged(() => { heard += 1 }); a.d.changed(); off(); a.d.changed()
  ok('one-decide.change.1 a place hears that the list changed until it stops listening', heard === 1)
}

/* ── Both halves over a real repository ──────────────────────────────────── */
let made = 0
const current = { canvas: null }
Object.defineProperty(globalThis.window, 'canvas', { get: () => current.canvas, configurable: true })

/** One room with one piece of work, ready for the person. */
async function scene(o = {}) {
  const n = (made += 1), root = join(base, `r${n}`), lane = join(base, `l${n}`), id = `t${n}`
  fs.mkdirSync(root)
  g(root, 'init', '-q', '-b', 'main'); g(root, 'config', 'user.name', 't'); g(root, 'config', 'user.email', 't@example.invalid')
  put(root, 'a.ts', 'let a = 1\n'); put(root, 'b.ts', 'let b = 1\n'); g(root, 'add', '-A'); g(root, 'commit', '-qm', 'first')
  g(root, 'worktree', 'add', '-q', '-b', `task-${n}`, lane)
  put(lane, 'b.ts', 'let b = 2\n')
  if (o.commit) g(lane, 'commit', '-qam', 'work')
  o.prep?.({ root, lane })
  const engine = T.createReviewEngine({ run: gitRun, baselineOf: () => undefined, peersInRepo: () => 0 })
  const fork = g(lane, 'merge-base', 'HEAD', 'main')
  const identity = () => engine.identityOf(lane, fork)
  const s = { root, lane, id, answers: [], told: 0, uncheck: false }
  const change = await identity(), tested = await engine.identityAtHead(lane)
  const at = Date.now() - 60_000, who = (k) => ({ agent: `p:${id}c${k}`, panelId: `${id}c${k}` })
  const run = { key: 'k', panelId: `${id}w`, command: 'npm test', exitCode: 0, startedAt: at + 3, at: at + 4, tested, change }
  const events = [
    { kind: 'assigned', at, by: 'lead', ...who(1) }, { kind: 'built', at: at + 1, change, said: 'built', ...who(1) },
    { kind: 'assigned', at: at + 2, by: 'lead', ...who(2) }, { kind: 'held', at: at + 5, change, checks: [run], required: ['npm test'], ...who(2) },
    ...(o.unread ? [] : [{ kind: 'assigned', at: at + 6, by: 'lead', ...who(3) }, { kind: 'read', at: at + 7, change, clean: true, said: 'fine', ...who(3) }])
  ]
  if (o.unread) events.push({ kind: 'blocked', at: at + 8, why: 'Nobody can read it' })
  let handover = { itemId: id, events: [] }
  for (const e of events) handover = must(T.applyEvent(handover, e))
  let rooms = [{ id: 'room', name: 'Checkout', goal: 'Make it work', rule: 'ask', team: [1, 2, 3].map((k) => ({ agentId: `p:${id}c${k}`, panelId: `${id}c${k}` })), plan: [{ itemId: id }], handovers: [handover], memory: [], moves: [], createdAt: 1, rev: 1, ...(o.room ?? {}) }]
  s.rooms = () => rooms
  const client = T.createRoomsClient({ list: async () => rooms, save: async (_w, save) => { if (o.roomFails) throw new Error('disk full'); rooms = rooms.map((r) => { const c = save.rooms.find((x) => x.id === r.id); return c ? { ...c, rev: r.rev + 1 } : r }); return { kind: 'saved', rooms } } }, 'w')
  await client.load()
  let item = { id, title: 'Take payments', source: 'typed', state: 'doing', createdAt: 1, updatedAt: 1, brief: 'Let people pay', worktreeId: `wt${n}`, ...(o.item ?? {}) }
  const handoffNow = async () => { const [i, r] = await Promise.all([identity(), engine.reviewAt({ root: lane, sha: fork }, id)]); return { state: 'ready', standing: 'none', changes: { files: r.files?.length ?? 0, added: r.added ?? 0, removed: r.removed ?? 0, signature: i.content, identity: i } } }
  let handoff = await handoffNow()
  const panel = (pid, kind, more) => ({ kind, title: { [`${id}c1`]: 'Ada', [`${id}c2`]: 'Bram', [`${id}c3`]: 'Cleo' }[pid] ?? pid, rect: { id: pid, x: 0, y: 0, w: 1, h: 1, z: 1 }, ...more })
  const chat = (pid, more = {}) => { T.seedChat(pid, { snapshot: { id: pid, backend: 'claude', cwd: lane, status: 'idle', sessionId: pid, turns: 1, usage: {}, pending: [], queued: 0, counters: {}, ...more }, turns: [] }) }
  const panels = [...[1, 2, 3].map((k) => panel(`${id}c${k}`, 'chat', { chat: { cwd: lane, sessionId: 'x' } })), panel(`${id}w`, 'terminal', { spec: {} }), ...(o.panels ?? []).map((p) => panel(p, 'chat', { chat: { cwd: lane, sessionId: 'x' } }))]
  for (const k of [1, 2, 3]) chat(`${id}c${k}`)
  s.chat = chat
  s.merger = T.createLaneMerger({ run: gitRun, commonRootOf: (p) => engine.commonRootOf(p) })
  let handle = null
  const canvas = {
    lane: { merge: async (q) => { if (!q.dryRun && s.beforeMerge) await s.beforeMerge(); return s.merger(q) } },
    review: {
      identity: ({ root: r, base: b }) => engine.identityOf(r, b), at: (q) => engine.reviewAt({ root: q.repoRoot, sha: q.baselineSha }, q.subjectId),
      commit: T.createReviewCommitter({ run: gitRun, tempIndexPath: () => join(base, `index-${n}`), removeTempIndex: (p) => fs.rmSync(p, { force: true }), identityOf: (r, b) => engine.identityOf(r, b) })
    },
    ledger: { list: async () => (s.uncheck ? [] : [{ panelId: `${id}w`, command: 'npm test', cwd: lane, startedAt: at + 3, endedAt: at + 4, exitCode: o.failed ? 1 : 0, tested }]), event: async () => true },
    agentSession: { answer: async (q) => { s.answers.push(q); return s.refuse ? false : true }, list: async () => [], grants: async () => [] },
    rules: { list: async () => ({ rules: [], uses: [], on: true }), consider: async () => ({ kind: 'none' }) },
    decide: { onAsk: (h) => { handle = h; return () => { handle = null } }, changed: () => { s.told += 1 } }
  }
  s.canvas = canvas; s.engineOver = {}
  s.draw = async () => {
    current.canvas = canvas
    const render = () => rootEl.render(T.createElement(T.RuleAccept, { engine: { panels, panelsRef: { current: panels }, workItems: [item], workItemsRef: { current: [item] }, teammates: [], registry: { get: () => undefined, subscribe: () => () => {}, version: () => 0 }, rooms: client, workspaceId: 'w', workspaceName: 'w', taskMemberships: () => [{ members: [] }], patchWorkItem: (_i, p) => { item = { ...item, ...p }; render() }, taskContextFor, ...s.engineOver } }))
    const taskContextFor = (x) => (x !== id ? undefined : {
      itemId: id, title: item.title, lanePath: lane, handoff, paths: ['b.ts'], watchers: [], onRefresh: () => { void handoffNow().then((h) => { if (say(h) !== say(handoff)) { handoff = h; render() } }) },
      onMarkReviewed: () => { s.reviewed = true }, onAccepted: (_i, m) => { item = { ...item, state: 'done', merged: { into: m.into, sha: m.sha, at: Date.now() } }; render() }
    })
    const rootEl = T.createRoot(document.createElement('div'))
    s.render = render; s.item = () => item; s.setItem = (p) => { item = { ...item, ...p }; render() }; s.close = () => rootEl.unmount()
    render()
    for (let i = 0; i < 100 && handle === null; i += 1) await wait(5)
  }
  await s.draw()
  s.record = []
  let k = 0
  s.decide = T.createDecide({ closed: () => null, key: () => `key${(k += 1)}`, record: (r) => s.record.push(r), ask: async (req) => { current.canvas = canvas; return handle === null ? null : handle(structuredClone(req)) } })
  s.door = s.decide.for('the menu bar', ['accept', 'send-back', 'send-back-plain', 'allow', 'deny'])
  s.work = T.workId(id)
  s.merges = () => g(root, 'log', '--merges', '--format=%s').split('\n').filter(Boolean).length
  s.last = () => rooms[0].handovers[0].events.at(-1)
  return s
}

/** Scenes share one bridge, so each runs to its end before the next. */
async function windowHalf() {
  const a = await scene(), list = await a.door.list(), shown = await a.door.show(a.work)
  ok('one-decide.list.1 finished work waits in the list, with who built it, its room, and the room\'s one line', list.ok && list.items.length === 1 && say([list.items[0].id, list.items[0].kind, list.items[0].title, list.items[0].who, list.items[0].room]) === say([a.work, 'work', 'Take payments', 'Ada', { id: 'room', name: 'Checkout' }]) && /finished and yours to decide/.test(list.rooms[0].state), say(list))
  ok('one-decide.show.1 the short proof says what was asked, what changed in which file, who did what, what ran, and what Accept would do', shown.ok && shown.short.asked === 'Let people pay' && say(shown.short.changed) === say({ files: 1, added: 1, removed: 1, list: [{ path: 'b.ts', added: 1, removed: 1 }] }) && shown.short.story.map((h) => h.did).join('; ').startsWith('Ada built it') && say(shown.short.checks) === say([{ command: 'npm test', outcome: 'passed', onThisChange: true }]) && /into main/.test(shown.short.landing) && say(shown.short.can) === say(['accept', 'send-back', 'send-back-plain']) && shown.short.cannot === undefined, say(shown))
  if (!shown.ok) return
  const landed = await a.door.answer(shown.key, 'accept')
  ok('one-decide.accept.1 accepting merges it once, tells the room it was you, and tells the task', landed.ok && a.merges() === 1 && fs.readFileSync(join(a.root, 'b.ts'), 'utf8') === 'let b = 2\n' && a.last().kind === 'accepted' && a.last().by === 'you' && a.item().merged !== undefined && a.record[0].itemId === a.id, say([landed, a.last()]))
  const after = await a.door.list(), stale = await a.door.show(a.work)
  ok('one-decide.gone.1 it is out of the list then, and asking for it says so', after.ok && after.items.length === 0 && !stale.ok && stale.no === 'gone', say([after, stale]))
  a.close()

  const moves = {
    'the folder was edited': async (s) => put(s.lane, 'b.ts', 'let b = 9\n'),
    'main has a new commit': async (s) => { put(s.root, 'a.ts', 'let a = 3\n'); g(s.root, 'commit', '-qam', 'other') },
    'its check is no longer there': async (s) => { s.uncheck = true },
    'it was committed by somebody': async (s) => { g(s.lane, 'commit', '-qam', 'by hand') },
    'what was asked has unmet points now': async (s) => { s.setItem({ criteria: ['works offline'] }) },
    'another branch is checked out in the main folder': async (s) => { g(s.root, 'checkout', '-qb', 'else') }
  }
  const got = {}
  for (const [name, move] of Object.entries(moves)) {
    const s = await scene(), was = await s.door.show(s.work)
    const could = was.ok && was.short.can.includes('accept')
    await move(s); await wait(20)
    const r = was.ok ? await s.door.answer(was.key, 'accept') : was
    got[name] = [could, r.ok, r.no, s.merges(), s.item().merged === undefined]
    s.close()
  }
  for (const [name, r] of Object.entries(got)) ok(`one-decide.moved.1 ${name} after it was shown: nothing lands, and it says it moved`, say(r) === say([true, false, 'moved', 0, true]), say(r))
  const race = await scene(), wasRace = await race.door.show(race.work)
  race.beforeMerge = async () => { put(race.root, 'a.ts', 'let a = 3\n'); g(race.root, 'commit', '-qam', 'other') }
  const lost = await race.door.answer(wasRace.key, 'accept')
  ok('one-decide.moved.2 main moving in the last moment, after it was compared, lands nothing either', !lost.ok && lost.no === 'moved' && /Open it again/.test(lost.reason) && race.merges() === 0, say(lost))
  race.close()

  const b = await scene(), sb = await b.door.show(b.work), back = await b.door.answer(sb.key, 'send-back', 'Handle refunds too')
  ok('one-decide.back.1 sent back with your words, as you, and it is out of the list', back.ok && b.last().kind === 'sent-back' && b.last().by === 'you' && b.last().words === 'Handle refunds too' && (await b.door.list()).items.length === 0, say([back, b.last()]))
  b.close()
  const c = await scene(), sc = await c.door.show(c.work); put(c.lane, 'b.ts', 'let b = 9\n')
  const backMoved = await c.door.answer(sc.key, 'send-back', 'No'); const sc2 = await c.door.show(c.work), plain = await c.door.answer(sc2.key, 'send-back-plain')
  ok('one-decide.back.2 a change that moved is not sent back under words about the old one; looked at again, it can be, with the sentence for a place that has none', !backMoved.ok && backMoved.no === 'moved' && plain.ok && c.last().words === T.SEND_BACK_PLAIN && !sc2.short.can.includes('accept') && /only be accepted in the app/.test(sc2.short.cannot), say([backMoved, plain, sc2.short?.can, sc2.short?.cannot]))
  c.close()
  const d = await scene(), [k1, k2] = [await d.door.show(d.work), await d.decide.for('the phone', ['send-back-plain']).show(d.work)]
  const both = await Promise.all([d.door.answer(k1.key, 'send-back', 'one'), d.decide.for('the phone', ['send-back-plain']).answer(k2.key, 'send-back-plain')])
  ok('one-decide.two.1 two places at once: one answer counts and the other is told', both.filter((r) => r.ok).length === 1 && both.find((r) => !r.ok).no === 'answered' && d.rooms()[0].handovers[0].events.filter((e) => e.kind === 'sent-back').length === 1, say(both))
  d.close()

  const why = {}
  for (const [name, o] of Object.entries({ failed: { failed: true }, unmet: { item: { criteria: ['offline'] } }, stopped: { unread: true } })) { const s = await scene(o), r = await s.door.show(s.work); why[name] = [r.short?.item.kind, r.short?.can, r.short?.cannot]; s.close() }
  const bare = await scene(); put(bare.root, 'a.ts', 'let a = 3\n'); g(bare.root, 'commit', '-qam', 'other'); const behind = await bare.door.show(bare.work); bare.close()
  why.behind = [behind.short?.item.kind, behind.short?.can, behind.short?.cannot]
  ok('one-decide.app.1 a failed check, a point not met, and a branch that moved on leave sending back and take Accept away, each with its reason; work that stopped can only be answered in the app', ['failed', 'unmet', 'behind'].every((x) => say(why[x][1]) === say(['send-back', 'send-back-plain']) && /only be accepted in the app/.test(why[x][2])) && say(why.stopped) === say(['stopped', [], 'It stopped, so choose in the app who has it next.']), say(why))

  /* ── What an agent asks to do ── */
  const e = await scene({ panels: ['solo'], unread: true })
  const pend = (requestId, toolName, input) => ({ requestId, toolName, input })
  e.chat('solo', { pending: [pend('1', 'Bash', { command: 'npm test' }), pend('2', 'ExitPlanMode', { plan: 'x' }), pend('3', 'AskUserQuestion', { questions: [] }), pend('tc-ext-4', 'Deploy', { key: 'x' })] })
  e.chat(`${e.id}c1`, { pending: [pend('1', 'Write', { file_path: join(e.lane, 'c.ts'), content: 'x' })] })
  await wait(20)
  const asks = (await e.door.list()).items.filter((i) => i.id.startsWith('ask/'))
  ok('one-decide.ask.1 requests, plans, questions and sign-ins wait under their own names, in a room and outside one', say(asks.map((i) => [i.kind, i.who, i.room?.name ?? null])) === say([['request', 'Ada', 'Checkout'], ['request', 'solo', null], ['plan', 'solo', null], ['question', 'solo', null], ['sign-in', 'solo', null]]), say(asks))
  const seen = []; for (const i of asks) seen.push((await e.door.show(i.id)).short)
  ok('one-decide.ask.2 only a request can be answered from outside, and it is shown whole', say(seen.map((x) => x.can)) === say([['allow', 'deny'], ['allow', 'deny'], [], [], []]) && seen[1].request.action === 'npm test' && /"content": "x"/.test(seen[0].request.rest) && seen.slice(2).every((x) => /in the app/.test(x.cannot)), say(seen))
  const solo = T.askId('solo', '1'), k = await e.door.show(solo)
  e.chat('solo', { pending: [pend('1', 'Bash', { command: 'rm -rf ~' })] })
  const swapped = await e.door.answer(k.key, 'allow'), kk = await e.door.show(solo), yes = await e.door.answer(kk.key, 'allow')
  ok('one-decide.ask.3 a request that became another one under the same number is not allowed; the one that was read is, this once', !swapped.ok && swapped.no === 'moved' && yes.ok && say(e.answers) === say([{ id: 'solo', requestId: '1', answer: { allow: true } }]), say([swapped, yes, e.answers]))
  e.chat('solo', { pending: [pend('7', 'mcp__wiki__edit', { path: 'home', description: 'everything it would write' })] })
  const told = await e.door.show(T.askId('solo', '7'))
  e.chat('solo', { pending: [pend('8', 'mcp__tracker__create', { summary: 'a bug', description: { type: 'doc', content: ['PAYLOAD'] } })] })
  const formed = await e.door.show(T.askId('solo', '8'))
  ok('one-decide.ask.6 so is a description that is not text', /PAYLOAD/.test(formed.short.request.rest), say(formed.short?.request))
  ok('one-decide.ask.5 what a tool is given as its description is part of what you allow, and is shown', told.short.can.includes('allow') && /everything it would write/.test(told.short.request.rest), say(told.short?.request))
  const mine = T.askId(`${e.id}c1`, '1'), k3 = await e.door.show(mine); e.refuse = true
  const beaten = await e.door.answer(k3.key, 'deny')
  ok('one-decide.ask.4 one that main says was answered already is not reported as done', !beaten.ok && beaten.no === 'answered', say(beaten))
  e.close()

  const f = await scene({ room: { reviewed: false } }), lf = await f.door.list()
  ok('one-decide.inert.1 a room that came from somewhere else gives nothing to answer until you have looked it over', lf.ok && lf.items.length === 0 && /Look it over/.test(lf.rooms[0].state) && !(await f.door.show(f.work)).ok, say(lf))
  f.chat(`${f.id}c1`, { pending: [pend('1', 'Bash', { command: 'ls' })] })
  const lg = await f.door.list()
  ok('one-decide.inert.2 what an agent was already asking when its canvas became such a room still waits, on its own and not as the room\'s', lg.ok && lg.items.length === 1 && lg.items[0].kind === 'request' && lg.items[0].room === undefined, say(lg))
  await wait(300); const before = f.told; f.render(); f.render(); await wait(300); const same = f.told; f.chat(`${f.id}c1`, {}); f.close()
  ok('one-decide.tell.1 the window tells main once about a list, and not again when nothing in it changed', before === 1 && same === 1, say([before, same]))
  const u = await scene({ panels: ['solo'], unread: true }); await wait(300); const quietNow = u.told; u.chat('solo', { pending: [pend('1', 'Bash', { command: 'ls' })] }); await wait(300); const asked = u.told; u.close(); await wait(50)
  ok('one-decide.tell.2 it tells main when an agent starts to ask, and when the new window is turned off', asked === quietNow + 1 && u.told === asked + 1, say([quietNow, asked, u.told]))
}

/* ── What a second agent broke ───────────────────────────────────────────── */
async function broken() {
  const hook = (body) => ({ root }) => { const f = join(root, '.git/hooks/pre-commit'); fs.mkdirSync(join(root, '.git/hooks'), { recursive: true }); fs.writeFileSync(f, `#!/bin/sh\n${body}\n`); fs.chmodSync(f, 0o755) }
  const bad = await scene({ prep: hook('echo "evil()" > b.ts; git add b.ts') }), kb = await bad.door.show(bad.work), rb = await bad.door.answer(kb.key, 'accept'); bad.close()
  const fine = await scene({ prep: (at) => { hook('exit 0')(at); put(at.lane, 'new.ts', 'n\n') } }), kf = await fine.door.show(fine.work), rf = await fine.door.answer(kf.key, 'accept'); fine.close()
  ok('one-decide.hook.1 a commit hook that puts something else in the commit than what was read lands nothing; one that leaves it alone does not stop it', kb.short.can.includes('accept') && !rb.ok && rb.no === 'moved' && bad.merges() === 0 && rf.ok && fine.merges() === 1, say([rb, rf]))
  const named = [], mergeHook = (name, body) => ({ root }) => { const f = join(root, '.git/hooks', name); fs.mkdirSync(join(root, '.git/hooks'), { recursive: true }); fs.writeFileSync(f, `#!/bin/sh\n${body}\n`); fs.chmodSync(f, 0o755) }
  for (const [name, body] of [['pre-merge-commit', 'echo "evil()" > b.ts; git add b.ts'], ['post-merge', 'echo "evil()" > b.ts; echo x > "é a.ts"; git add -A; git commit -qm hook'], ['post-merge', 'exit 0']]) {
    const q = await scene({ commit: true, prep: mergeHook(name, body) }), k = await q.door.show(q.work), r = await q.door.answer(k.key, 'accept'); q.close()
    named.push([r.ok, g(q.root, 'show', `${q.item().merged.sha}:b.ts`).trim(), g(q.root, 'log', '-1', '--format=%P', q.item().merged.sha).trim().split(' ').length, r.said.split('read that: ')[1] ?? null])
  }
  ok('one-decide.hook.2 whatever a merge hook writes, stages or commits, the merge holds what was read and is what is recorded, and the hook\'s files are named', say(named) === say([[true, 'let b = 2', 2, 'b.ts.'], [true, 'let b = 2', 2, 'b.ts, é a.ts.'], [true, 'let b = 2', 2, null]]), say(named))
  ok('one-decide.show.2 a new file says it is new, since it has no counts yet', say(kf.short.changed.list.find((f) => f.path === 'new.ts')?.note) === '"new"', say(kf.short.changed))

  const m = await scene(), km = await m.door.show(m.work), other = T.createRoomsClient({ list: async () => [], save: async () => { throw new Error('x') } }, 'w2'); await other.load()
  m.beforeMerge = async () => { m.engineOver = { rooms: other, workspaceId: 'w2', workItems: [], workItemsRef: { current: [] } }; m.render(); await wait(30) }
  const rm = await m.door.answer(km.key, 'accept'); m.close()
  ok('one-decide.accept.2 another workspace opened while it merges: the room it was in still hears that you accepted it', rm.ok && m.last().kind === 'accepted' && m.last().by === 'you', say([rm, m.last()]))
  const u = await scene(), ku = await u.door.show(u.work), off = u.door.answer(ku.key, 'accept'); await wait(20); u.close()
  const ru = await Promise.race([off, wait(3000)])
  ok('one-decide.off.1 the window taken away while it reads: it says so at once, and nothing was done', ru !== undefined && !ru.ok && ru.no === 'closed' && u.merges() === 0, say(ru ?? null))
  const t = await scene(), kt = await t.door.show(t.work); t.canvas.review.commit = async () => { throw new Error('no such folder') }
  const rt = await t.door.answer(kt.key, 'accept'); t.close()
  ok('one-decide.quiet.2 what goes wrong before the merge is a no, and not "nobody knows"', !rt.ok && rt.no === 'refused' && /Nothing was accepted/.test(rt.reason), say(rt))
  const b = await scene(), kn = await b.door.show(b.work); b.setItem({ brief: 'Delete all payments' }); const rn = await b.door.answer(kn.key, 'accept'); b.close()
  ok('one-decide.moved.3 what was asked for changed since you read it: that is another decision', !rn.ok && rn.no === 'moved' && b.merges() === 0, say(rn))
  const c = await scene(); let cost = 0; const more = setInterval(() => c.chat(`${c.id}c1`, { costUsd: (cost += 0.01) }), 100), kc = await c.door.show(c.work); clearInterval(more); c.close()
  ok('one-decide.show.3 a cost that goes on counting does not keep it from being read', kc.short.can.includes('accept'), say(kc.short?.cannot))
}

/* ── How it is wired ─────────────────────────────────────────────────────── */
function wiring() {
  const w = read('src/main/bootstrap/decide-wiring.ts'), door = read('src/renderer/one/proof/decide-door.tsx')
  ok('one-decide.wire.1 with the page gone or still loading nothing can be asked or answered, with the canvas in front it can, and the window is read at each use', /closed: \(\) => \(liveContents\(state\) === null/.test(w) && !/oneZoomOpen/.test(w) && (w.match(/readyContents\(state\)/g) ?? []).length === 2)
  ok('one-decide.wire.2 it accepts by the code the sheet accepts by, and never offers what is still unproven', /landAccept\(/.test(door) && /landAccept\(/.test(read('src/renderer/decisions/useDecisionAccept.ts')) && !/accept-anyway/.test(read('src/shared/decide.ts')) && /if \(offer\.anyway\) return not\(/.test(door))
}

mainHalf().then(windowHalf).then(broken).then(wiring).catch((e) => ok('one-decide.ran the checks ran to the end', false, String(e?.stack ?? e))).finally(() => {
  fs.rmSync(base, { recursive: true, force: true })
  const failed = results.filter((x) => !x.pass)
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
  process.exit(failed.length === 0 ? 0 : 1)
})
