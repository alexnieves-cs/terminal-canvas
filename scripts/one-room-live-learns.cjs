/* M1241 in the running app, with REAL agents: a room is corrected once, you say yes to the rule, and the next piece of
   work is watched. Run with: npm run build && xvfb-run -a node scripts/one-room-live-learns.cjs
   TC_LIVE_PLAIN=1 gives the same second task to a room that was never corrected, to compare with.

   Not a verify: suite, for the reasons in one-room-live.cjs, which this borrows from. The three things a person does
   here (send back, say yes, plan the next task) are made with the room's own moves while the app is closed: there is
   no screen for them yet. */
'use strict'
const { mkdirSync, writeFileSync, readFileSync, existsSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')
const { mod: M, error } = require('./lib/load-ts.cjs').createLoader('one-room-live-learns')('src/shared/rooms/index.ts', 'rooms')
if (error) throw new Error(error)

const PLAIN = process.env.TC_LIVE_PLAIN === '1', MINUTES = Number(process.env.TC_LIVE_MINUTES || 25), SOCKET = `tc-learns-${process.pid}`
const SENT_BACK = process.env.TC_LIVE_WORDS || 'The README does not say a word about this. Whoever uses this only ever reads the README, so what a function takes and gives back has to be shown there with an example.'
const userData = R.scratchUserData('one-room-learns'), repo = join(userData, 'code', 'durations'), layoutFile = join(userData, 'layout.json')
mkdirSync(repo, { recursive: true })
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' })
writeFileSync(join(repo, 'README.md'), '# durations\n\nSmall helpers for lengths of time. `npm test` runs the tests.\n')
writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'durations', version: '1.0.0', type: 'commonjs', scripts: { test: 'node --test' } }, null, 2) + '\n')
writeFileSync(join(repo, 'parse.js'), "'use strict'\n\n/** '90s' -> 90. Only seconds, so far. */\nfunction parse(text) {\n  return Number(text.replace('s', ''))\n}\n\nmodule.exports = { parse }\n")
writeFileSync(join(repo, 'parse.test.js'), "'use strict'\nconst test = require('node:test')\nconst assert = require('node:assert')\nconst { parse } = require('./parse')\n\ntest('seconds', () => { assert.equal(parse('90s'), 90) })\n")
git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Live run'); git('config', 'user.email', 'live@example.invalid'); git('add', '.'); git('commit', '-qm', 'first')

const T0 = Date.now(), say = (...a) => console.log(`${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s`, ...a)
const TASKS = {
  one: { title: 'Read minutes and hours', brief: "parse() in parse.js only reads '90s'. Make it read '5m' and '2h' too, as a number of seconds. Text that is not a length must throw a TypeError. Add tests to parse.test.js." },
  two: { title: 'Write a length as text', brief: "Add format() in format.js: it takes a whole number of seconds and gives '1h 30m 5s', leaving out what is zero, and '0s' for 0. Anything that is not a whole number from 0 up must throw a TypeError. Add tests in format.test.js." }
}
const ONLY = PLAIN ? 'two' : 'one', from = Date.now()
const item = (id) => ({ id, source: 'typed', state: 'todo', createdAt: from, updatedAt: from, checks: ['npm test'], ...TASKS[id] })
const stored = () => { try { return JSON.parse(readFileSync(layoutFile, 'utf8')).workspaces.flatMap((w) => w.rooms ?? []).find((r) => r.id === 'live') } catch { return undefined } }
const events = (id) => stored()?.handovers.find((h) => h.itemId === id)?.events ?? []

let app = null, moves = 0
const open = async () => { app = R.launchApp({ userData, socket: SOCKET, env: { TC_FULL: '' } }); await app.ready() }
/** What you do, between two openings of the app. */
async function you(change) {
  await app.quit(); await R.sleep(1500)
  const file = JSON.parse(readFileSync(layoutFile, 'utf8')), w = file.workspaces.find((x) => x.rooms?.some((r) => r.id === 'live')) ?? file.workspaces.find((x) => x.id === file.activeWorkspaceId) ?? file.workspaces[0]
  change(w); writeFileSync(layoutFile, JSON.stringify(file)); await open()
}
const must = (r) => { if (!r.ok) throw new Error(r.reason); return r.value }
const move = (w, act) => { w.rooms = must(M.makeMove(w.rooms, { roomId: 'live', ...act }, { id: `you${(moves += 1)}`, at: Date.now(), by: 'you' })) }

/** Until `id` has been read and found right, `reads` times. */
async function done(id, reads) {
  const until = Date.now() + MINUTES * 60000
  let seen = events(id).length, asked = ''
  for (;;) {
    const all = events(id)
    for (const { at, kind, ...rest } of all.slice(seen)) say(id, kind, JSON.stringify(rest).slice(0, 900))
    seen = Math.max(seen, all.length)
    const last = all.at(-1)
    // The room's rule may accept it at once, between two looks.
    if ((last?.kind === 'accepted' || (last?.kind === 'read' && last.clean)) && all.filter((e) => e.kind === 'read' && e.clean).length >= reads) return
    if (last?.kind === 'blocked' || Date.now() > until) throw new Error(`${id} stopped: ${last?.why ?? 'out of time'}`)
    await R.sleep(2000)
    const now = (await app.js(`(async () => { const out = []; for (const s of await window.canvas.agentSession.list()) for (const p of (s.pending ?? [])) out.push(p.toolName + ' ' + JSON.stringify(p.input).slice(0, 600)); return out })()`).catch(() => [])).join('\n')
    if (now !== '' && now !== asked) say('asking:', now)
    asked = now
  }
}
/** What the task's branch changed, and what its README says of it. */
function came(id) {
  const branch = git('for-each-ref', '--format=%(refname:short) %(committerdate:unix)', 'refs/heads').split('\n').filter((l) => l !== '' && !l.startsWith('main ')).sort((a, b) => Number(b.split(' ')[1]) - Number(a.split(' ')[1]))[0]?.split(' ')[0]
  console.log(`      ${id} changed:`, git('diff', '--stat', `main...${branch}`).trim().replace(/\n/g, '\n      '))
  console.log('      its README:\n' + git('show', `${branch}:README.md`).replace(/^/gm, '        | '))
}

;(async () => {
  await open()
  const mate = (id, name) => ({ id, name, brief: '', places: [repo], services: [], memory: id, chats: [], messaging: false, scheduling: false })
  const wrote = await R.waitUntil(async () => { await app.js(`Promise.all(${JSON.stringify([mate('ann', 'Ann'), mate('bob', 'Bob'), mate('cat', 'Cat')])}.map((t) => window.canvas.teammate.save(t))).then(() => true)`); return existsSync(layoutFile) }, 20000, 500)
  if (!wrote) throw new Error('the app never wrote its layout')
  await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`); await R.sleep(1500)
  await you((w) => {
    w.workItems = [item(ONLY)]
    w.rooms = [{ id: 'live', name: 'Durations', goal: 'Read and write lengths of time', plan: [{ itemId: ONLY }], team: ['ann', 'bob', 'cat'].map((a) => ({ agentId: `t:${a}` })), handovers: [], memory: [], rule: 'ask-risky', moves: [], createdAt: from, rev: 0 }]
  })
  say('the first task is with the agents'); await done(ONLY, 1); came(ONLY)
  if (!PLAIN) {
    await you((w) => { w.rooms = [must(M.recordHandover(w.rooms[0], 'one', { kind: 'sent-back', by: 'you', at: Date.now(), words: SENT_BACK }, []))] })
    say('you sent it back:', SENT_BACK); await done('one', 2)
    await you((w) => {
      const s = M.suggestionsOf(w.rooms[0]).find((x) => x.by === 'you')
      say('the room suggests:', JSON.stringify(s)); move(w, { kind: 'learn', noteId: 'rule1', text: s.text, key: s.key })
      w.workItems.push(item('two')); move(w, { kind: 'plan', work: [{ itemId: 'two' }] })
    })
    say('you said yes, and planned the next task'); await done('two', 1); came('two')
    const room = stored(); say('the life of the rule:', JSON.stringify(M.lifeOf([room], room.memory.find((n) => n.id === 'rule1'), Date.now())))
  }
  console.log('      profile and repository:', userData)
  await app.quit(); R.killTmux(SOCKET); process.exit(0)
})().catch(async (e) => { console.error(e); if (app) { console.error(app.out().slice(-1500)); await app.kill() } R.killTmux(SOCKET); process.exit(1) })
