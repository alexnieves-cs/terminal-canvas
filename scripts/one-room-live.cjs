/* M1110 in the running app, with REAL agents: one task is built, broken, fixed
   and read by the claude on this machine while nobody presses anything.
   Run with: npm run build && node scripts/one-room-live.cjs
   Headless: xvfb-run -a node scripts/one-room-live.cjs

   Not a verify: suite, as soak is not: it needs a built app, a display, a
   signed-in claude and several minutes, and what an agent says differs every
   time. verify-one-room-runner.cjs is the check; this is the proof that the
   same runner works through the app's own doors.

   It makes a small real repository, writes a room (three hired teammates, one
   planned task with one check) into a throwaway profile, turns the One zoom
   switch on and only watches. TC_LIVE_QUIT=<event kind> quits the app at that
   moment, waits, and opens it again: `assigned` (an agent is at work), `built`
   or `found`. TC_LIVE_RULE is the room's rule, TC_LIVE_MINUTES the longest it
   waits, TC_LIVE_SHOT a file for a picture at the end. The agents' model is
   the CLI's own default unless ANTHROPIC_MODEL says otherwise, or unless
   TC_LIVE_ENGINES chooses per agent (M1250), as JSON:
   {"ann":{"model":"..."},"bob":{"backend":"codex","model":"..."}}. */
'use strict'
const { mkdirSync, writeFileSync, readFileSync, existsSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')

const MINUTES = Number(process.env.TC_LIVE_MINUTES || 20)
const RULE = process.env.TC_LIVE_RULE || 'ask-risky'
const QUIT = process.env.TC_LIVE_QUIT || ''
const ENGINES = JSON.parse(process.env.TC_LIVE_ENGINES || '{}')
const SOCKET = `tc-live-${process.pid}`

const userData = R.scratchUserData('one-room')
const repo = join(userData, 'code', 'durations')
mkdirSync(repo, { recursive: true })
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' })
writeFileSync(join(repo, 'README.md'), '# durations\n\nSmall helpers for lengths of time. `npm test` runs the tests.\n')
writeFileSync(join(repo, 'package.json'), JSON.stringify({ name: 'durations', version: '1.0.0', type: 'commonjs', scripts: { test: 'node --test' } }, null, 2) + '\n')
writeFileSync(join(repo, 'parse.js'), "'use strict'\n\n/** '90s' -> 90. Only seconds, so far. */\nfunction parse(text) {\n  return Number(text.replace('s', ''))\n}\n\nmodule.exports = { parse }\n")
writeFileSync(join(repo, 'parse.test.js'), "'use strict'\nconst test = require('node:test')\nconst assert = require('node:assert')\nconst { parse } = require('./parse')\n\ntest('seconds', () => { assert.equal(parse('90s'), 90) })\n")
git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Live run'); git('config', 'user.email', 'live@example.invalid')
git('add', '.'); git('commit', '-qm', 'first')

const T0 = Date.now()
const say = (...a) => console.log(`${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s`, ...a)
const mate = (id, name) => ({ id, name, brief: '', places: [repo], services: [], memory: id, chats: [], messaging: false, scheduling: false, ...(ENGINES[id] === undefined ? {} : { engine: { ...ENGINES[id], by: 'you', at: 1 } }) })
const layoutFile = join(userData, 'layout.json')
const launch = () => R.launchApp({ userData, socket: SOCKET, env: { TC_FULL: '' } })

/* The room as it is on disk: what a reopened app would read. */
const stored = () => { try { return JSON.parse(readFileSync(layoutFile, 'utf8')).workspaces.flatMap((w) => w.rooms ?? []).find((r) => r.id === 'live') } catch { return undefined } }

let app = null
async function open() {
  app = launch()
  await app.ready()
}

/* What each agent is asking, for the person watching this run. */
const runs = () => app.js(`window.canvas.agentSession.list().then((l) => l.map((s) => [s.teammateId, s.backend ?? 'claude', s.agentOptions?.model ?? '-', s.model ?? '-'].join(' ')))`).catch(() => [])
const asks = () => app.js(`(async () => { const out = []; for (const s of await window.canvas.agentSession.list()) for (const p of (s.pending ?? [])) out.push(s.id + ' ' + p.toolName + ' ' + JSON.stringify(p.input).slice(0, 2000)); return out })()`).catch(() => [])

;(async () => {
  // Once, plainly, so that the app writes its own file; then the room is put in it.
  await open()
  const wrote = await R.waitUntil(async () => {
    await app.js(`Promise.all(${JSON.stringify([mate('ann', 'Ann'), mate('bob', 'Bob'), mate('cat', 'Cat')])}.map((t) => window.canvas.teammate.save(t))).then(() => true)`)
    return existsSync(layoutFile)
  }, 20000, 500)
  if (!wrote) throw new Error('the app never wrote its layout')
  await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
  await R.sleep(1500)
  await app.quit()

  const at = Date.now()
  const move = (id, kind, extra) => ({ id, kind, at, by: 'lead', ...extra })
  const file = JSON.parse(readFileSync(layoutFile, 'utf8'))
  const w = file.workspaces.find((x) => x.id === file.activeWorkspaceId) ?? file.workspaces[0]
  w.workItems = [{
    id: 'task', source: 'typed', title: 'Read minutes, hours and mixed lengths', state: 'todo', createdAt: at, updatedAt: at,
    brief: "parse() in parse.js only reads '90s'. Make it read '5m', '2h' and mixed lengths such as '1h30m' and '1h 30m 5s' as a number of seconds. Text that is not a length must throw a TypeError, never return NaN. Add tests to parse.test.js.",
    checks: ['npm test']
  }]
  w.rooms = [{
    id: 'live', name: 'Durations', goal: 'Read any length of time', plan: [{ itemId: 'task' }],
    team: ['ann', 'bob', 'cat'].map((a) => ({ agentId: `t:${a}` })), handovers: [], memory: [], rule: RULE, moves: [], createdAt: at, rev: 0
  }]
  writeFileSync(layoutFile, JSON.stringify(file))

  await open()
  say('the app is open; nothing is pressed from here on')
  let seen = 0, asked = '', quit = QUIT === '', last = null, moved = Date.now()
  const until = Date.now() + MINUTES * 60000
  while (Date.now() < until) {
    await R.sleep(2000)
    const h = stored()?.handovers.find((x) => x.itemId === 'task')
    for (const e of (h?.events ?? []).slice(seen)) {
      const { at: when, kind, ...rest } = e
      say(kind, JSON.stringify(rest).slice(0, 700))
      last = kind
      moved = Date.now()
      if (!quit && kind === QUIT) {
        quit = true
        // A moment into the turn, so that there is a turn to lose.
        await R.sleep(kind === 'assigned' ? 12000 : 500)
        say('QUITTING the app'); await app.quit(); await R.sleep(3000)
        await open(); say('opened again')
      }
    }
    seen = h?.events.length ?? seen
    const now = (await asks()).join('\n')
    if (now !== '' && now !== asked) say('asking:', now)
    asked = now
    // Read and nobody given it: it is the person's now. Quiet for this long: it waits for them, or it is stuck.
    if (last === 'blocked' || last === 'accepted' || (last !== 'assigned' && Date.now() - moved > 10000) || Date.now() - moved > 6 * 60000) break
  }
  for (const line of await runs()) console.log('      ran on:', line)
  if (process.env.TC_LIVE_SHOT) {
    const { data } = await app.page.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(process.env.TC_LIVE_SHOT, Buffer.from(data, 'base64'))
  }
  const events = stored()?.handovers.find((x) => x.itemId === 'task')?.events ?? []
  say('ended:', events.map((e) => e.kind).join(' '))
  for (const line of git('log', '--all', '--format=%h %an %s').split('\n').filter(Boolean)) console.log('     ', line)
  console.log('      profile and repository:', userData)
  await app.quit()
  R.killTmux(SOCKET)
  const read = events.filter((e) => e.kind === 'read').pop()
  process.exit(last === 'read' && read.clean ? 0 : 1)
})().catch(async (e) => { console.error(e); if (app) { console.error(app.out().slice(-1500)); await app.kill() } R.killTmux(SOCKET); process.exit(1) })
