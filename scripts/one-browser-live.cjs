/* M1201 in the running app, with a REAL agent: it builds a small page, starts its server, and tests the page in the
   browser the app gave it. Nobody presses anything. Run with: npm run build && node scripts/one-browser-live.cjs
   Headless: xvfb-run -a node scripts/one-browser-live.cjs

   Not a verify: suite, for the reasons one-room-live.cjs gives; the profile, the room and the reading of the record are
   done its way. TC_LIVE_MINUTES is the longest it waits. It ends with 0 when the agent opened its own page, clicked in
   it and took a picture, and all of that stands in the record. */
'use strict'
const { mkdirSync, writeFileSync, readFileSync, existsSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')

const MINUTES = Number(process.env.TC_LIVE_MINUTES || 8)
const SOCKET = `tc-browse-${process.pid}`

const userData = R.scratchUserData('one-browser')
const repo = join(userData, 'code', 'counter')
mkdirSync(repo, { recursive: true })
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' })
writeFileSync(join(repo, 'README.md'), '# counter\n\n`node serve.js` serves index.html and prints its address.\n')
writeFileSync(join(repo, 'serve.js'), "'use strict'\nconst http = require('node:http'), fs = require('node:fs')\nconst s = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync('index.html')) })\ns.listen(Number(process.env.PORT || 0), '127.0.0.1', () => console.log('http://localhost:' + s.address().port))\n")
writeFileSync(join(repo, 'index.html'), '<!doctype html><title>Counter</title><h1>Counter</h1>\n')
git('init', '-q', '-b', 'main'); git('config', 'user.name', 'Live run'); git('config', 'user.email', 'live@example.invalid')
git('add', '.'); git('commit', '-qm', 'first')

const J = JSON.stringify
const T0 = Date.now()
const say = (...a) => console.log(`${String(Math.round((Date.now() - T0) / 1000)).padStart(4)}s`, ...a)
const mate = (id, name) => ({ id, name, brief: '', places: [repo], services: [], memory: id, chats: [], messaging: false, scheduling: false })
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
const asks = () => app.js(`(async () => { const out = []; for (const s of await window.canvas.agentSession.list()) for (const p of (s.pending ?? [])) out.push(s.id + ' ' + p.toolName + ' ' + JSON.stringify(p.input).slice(0, 160)); return out })()`).catch(() => [])

;(async () => {
  // Once, plainly, so that the app writes its own file; then the room is put in it.
  await open()
  const wrote = await R.waitUntil(async () => {
    await app.js(`Promise.all(${JSON.stringify([mate('ann', 'Ann')])}.map((t) => window.canvas.teammate.save(t))).then(() => true)`)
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
    id: 'task', source: 'typed', title: 'A counter with two buttons', state: 'todo', createdAt: at, updatedAt: at,
    brief: 'index.html is empty. Add a number that starts at 0, a button "Add one", a button "Start again", and a field "Step" that says how much is added. Then start the server, test the page in your own browser: click both buttons, change the step, read the number back, and take a picture. Stop the server when you are done.'
  }]
  w.rooms = [{
    id: 'live', name: 'Counter', goal: 'A page that counts', plan: [{ itemId: 'task' }],
    team: [{ agentId: 't:ann' }], handovers: [], memory: [], rule: 'go', moves: [], createdAt: at, rev: 0
  }]
  writeFileSync(layoutFile, JSON.stringify(file))

  await open()
  say('the app is open; nothing is pressed from here on')
  const rows = () => { try { return readFileSync(join(userData, 'runs.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((r) => String(r.runId).startsWith('browser:')) } catch { return [] } }
  let seen = 0, asked = '', done = false, still = 0
  const until = Date.now() + MINUTES * 60000
  while (Date.now() < until && !done) {
    await R.sleep(1500)
    const all = rows()
    for (const r of all.slice(seen)) say(r.title, '|', String(r.detail).replace(/\n/g, ' | '))
    seen = all.length
    const now = (await asks()).join('\n')
    if (now !== '' && now !== asked) say('asking:', now)
    asked = now
    // Its turn is over, and it has used the browser or never will.
    const busy = await app.js(`window.canvas.agentSession.list().then((l) => l.some((s) => s.status !== 'ready' && s.status !== 'exited'))`).catch(() => true)
    still = busy || Date.now() - T0 < 40000 ? 0 : still + 1
    done = still > 4
  }
  const all = rows()
  const did = (re) => all.some((r) => re.test(r.title) && !String(r.detail).includes('\n'))
  const pictures = all.flatMap((r) => r.paths ?? []).filter((p) => existsSync(p))
  say('events:', JSON.stringify(stored()?.handovers.flatMap((h) => h.events)).slice(0, 900))
  const turns = await app.js(`window.canvas.agentSession.list().then(async (l) => (await Promise.all(l.map((s) => window.canvas.agentSession.transcript(s.id)))))`).catch((e) => String(e))
  writeFileSync(join(userData, 'transcript.json'), JSON.stringify(turns, null, 1))
  console.log('      profile and repository:', userData)
  await app.quit()
  R.killTmux(SOCKET)
  const ok = did(/^Opened/) && did(/^Clicked/) && pictures.length > 0
  console.log(ok ? 'PASS' : 'FAIL', J({ rows: all.length, pictures: pictures.length, itemIds: [...new Set(all.map((r) => r.itemId))] }))
  process.exit(ok ? 0 : 1)
})().catch(async (e) => { console.error(e); if (app) { console.error(app.out().slice(-1500)); await app.kill() } R.killTmux(SOCKET); process.exit(1) })
