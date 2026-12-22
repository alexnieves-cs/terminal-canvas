/* Run with: node scripts/verify-demo.cjs
   Lane N (M565–M569): the browser demo (docs/streams/bold.md). Plain node:
   the fake bridge is bundled with esbuild and driven in fake time, so no
   browser, Electron or network is touched. The browser half (does the page
   mount) is scripts/demo-smoke.cjs, run by pages.yml; demo.pages.* pins that.
   Every check reports even when its module fails to load. */
const { readFileSync, existsSync } = require('node:fs')
const { join, resolve } = require('node:path')
const ROOT = resolve(__dirname, '..')
const { ok, results } = require('./lib/checks.cjs').createChecks()

const load = require('./lib/load-ts.cjs').createLoader('demo')
const check = (id, loaded, test) => {
  if (loaded.mod === undefined) { ok(id, false, loaded.error); return }
  try {
    const r = test(loaded.mod)
    ok(id, r.pass, JSON.stringify(r.detail).slice(0, 400))
  } catch (error) { ok(id, false, error.message) }
}
const read = (rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : '')

const layout = load('src/web/demo-layout.ts', 'layout')
const bridgeMod = load('src/web/fake-bridge.ts', 'bridge')
const doors = load('src/web/stub-door.ts', 'doors')
const script = load('src/web/demo-script.ts', 'script')
const sampleWorld = load('scripts/fixtures/rd-sample/world-sim.ts', 'sample-world')
const cast = JSON.parse(read('scripts/fixtures/rd-sample/workspace.json') || '{"tasks":[]}')
const loader = require('./fixtures/rd-sample/load.cjs')
const { bridgeShapes } = require('./lib/bridge-shapes.cjs')
let shapes = {}
let shapesError = null
try { shapes = bridgeShapes(ROOT) } catch (error) { shapesError = error.message }

/* Fake time: a heap of timers the check advances by hand. */
function fakeClock() {
  let now = 0
  let nextId = 1
  const timers = new Map()
  return {
    timers: {
      now: () => now,
      setTimeout: (fn, ms) => { const id = nextId++; timers.set(id, { at: now + ms, fn }); return id },
      clearTimeout: (id) => { timers.delete(id) },
      random: () => 0.5
    },
    advance(ms) {
      const end = now + ms
      for (;;) {
        let next = null
        for (const [id, t] of timers) if (t.at <= end && (next === null || t.at < next[1].at)) next = [id, t]
        if (next === null) break
        timers.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = end
    }
  }
}

function demo(extra = {}) {
  const notices = []
  const clock = fakeClock()
  const made = bridgeMod.mod.createDemoBridge({ cast, shapes, notice: (d) => notices.push(d), appVersion: '9.9.9', timers: clock.timers, ...extra })
  return { ...made, notices, clock }
}

// M565 — demo.layout.1. The web port of the fixture loader is the loader:
//        load.cjs feeds `TC_FIXTURE=rd-sample npm run dev`, and a demo that
//        drifted from it would show a canvas the app never does.
check('demo.layout.1 the demo canvas is byte-for-byte the layout TC_FIXTURE=rd-sample writes for the same cast', layout, (L) => {
  const web = JSON.stringify(L.sampleLayout(cast, '/Users/you/fernhill'))
  const app = JSON.stringify(loader.sampleLayout(cast, '/Users/you/fernhill'))
  return { pass: web === app && web.length > 100, detail: { webLength: web.length, appLength: app.length } }
})

// demo.layout.2. Read back through parseLayout (main's own parser), every
//        cast panel and task survives, so the parser did not drop the cast.
check('demo.layout.2 the canvas layout.load answers keeps every cast panel and task through parseLayout', layout, (L) => {
  const { canvas } = L.demoCanvas(cast, '/Users/you/fernhill')
  const castPanels = cast.tasks.flatMap((t) => t.panels.map((p) => p.id))
  const ids = canvas.panels.map((p) => p.id)
  return {
    pass: castPanels.length > 0 && castPanels.every((id) => ids.includes(id)) && (canvas.workItems ?? []).length === cast.tasks.length,
    detail: { panels: ids.length, cast: castPanels.length, workItems: (canvas.workItems ?? []).length }
  }
})

// demo.bridge.1. The doors boot() awaits agree with each other: every panel
//        on the canvas has a live session (so it restores reattachable, not
//        dormant) and the one workspace lists the same ids.
;(async () => {
  if (bridgeMod.mod === undefined) {
    ok('demo.bridge.1 layout.load, pty.list and workspace.list name the same panels', false, bridgeMod.error)
  } else {
    try {
      const { bridge } = demo()
      const canvas = await bridge.layout.load()
      const live = (await bridge.pty.list()).map((s) => s.panelId).sort()
      const rows = await bridge.workspace.list()
      const ids = canvas.panels.map((p) => p.id).sort()
      const pass = ids.length > 0 && JSON.stringify(ids) === JSON.stringify(live) && rows.length === 1 && JSON.stringify([...rows[0].panelIds].sort()) === JSON.stringify(ids)
      ok('demo.bridge.1 layout.load, pty.list and workspace.list name the same panels', pass, JSON.stringify({ ids: ids.length, live: live.length, rows: rows.length }))
    } catch (error) { ok('demo.bridge.1 layout.load, pty.list and workspace.list name the same panels', false, error.message) }
  }

  // demo.bridge.2. The scalars boot reads directly: telemetry OFF (a true
  //        here would import Sentry and try to send from a public page),
  //        a version, and no namespace proxy where a value belongs.
  if (bridgeMod.mod !== undefined) {
    const { bridge } = demo()
    const pass = bridge.telemetry.enabled === false && bridge.appVersion === '9.9.9' && bridge.platform === 'darwin' && bridge.boot === undefined && typeof bridge.home === 'string'
    ok('demo.bridge.2 telemetry is off, and the scalar fields are values rather than stubs', pass, JSON.stringify({ telemetry: bridge.telemetry, appVersion: bridge.appVersion, boot: bridge.boot }))
  } else ok('demo.bridge.2 telemetry is off, and the scalar fields are values rather than stubs', false, bridgeMod.error)

  // M566 — demo.world.1. The scripts open on the cast's own frame: the
  //        same tally the World room shot asks of the fixture
  //        (sampleWorldTally), so the first thing a visitor sees is the mockup.
  if (bridgeMod.mod !== undefined && sampleWorld.mod !== undefined && script.mod !== undefined) {
    const { bridge, clock, stop } = demo()
    const events = []
    bridge.world.onEvents((batch) => events.push(...batch))
    clock.advance(2000)
    const latest = new Map()
    for (const e of events) if (e.type === 'status') latest.set(e.agentId, e)
    const opening = sampleWorld.mod.sampleWorldTally([...latest.values()])
    const expected = sampleWorld.mod.sampleWorldTally(sampleWorld.mod.sampleWorldEvents(cast.tasks))
    stop()
    ok('demo.world.1 the scripted agents open on the cast frame the World room shot uses', JSON.stringify(opening) === JSON.stringify(expected) && expected.working > 0, JSON.stringify({ opening, expected }))
  } else ok('demo.world.1 the scripted agents open on the cast frame the World room shot uses', false, bridgeMod.error ?? sampleWorld.error ?? script.error)

  // demo.world.2. "Scripted agents work, wait and finish": over one loop
  //        every Claude and Codex agent is working, waiting for you, and idle
  //        at some point, and the panel's state word follows its status.
  if (bridgeMod.mod !== undefined) {
    const { bridge, clock, stop } = demo()
    const seen = new Map()
    const states = new Map()
    bridge.world.onEvents((batch) => {
      for (const e of batch) if (e.type === 'status') { const s = seen.get(e.agentId) ?? new Set(); s.add(e.payload); seen.set(e.agentId, s) }
    })
    bridge.agent.onState((u) => { const s = states.get(u.panelId) ?? new Set(); s.add(u.state); states.set(u.panelId, s) })
    clock.advance(90000)
    stop()
    const agents = cast.tasks.flatMap((t) => t.panels).filter((p) => p.agent === true && (p.engine === 'claude' || p.engine === 'codex') && p.world !== 'error')
    const missing = agents.filter((p) => {
      const s = seen.get(p.id) ?? new Set()
      const st = states.get(p.id) ?? new Set()
      return !(s.has('working') && s.has('waiting_approval') && s.has('idle') && st.has('busy') && st.has('wants-you') && st.has('idle'))
    }).map((p) => p.id)
    ok('demo.world.2 every agent works, waits for you and finishes within a loop, and its panel state follows', agents.length > 0 && missing.length === 0, JSON.stringify({ agents: agents.length, missing }))
  } else ok('demo.world.2 every agent works, waits for you and finishes within a loop, and its panel state follows', false, bridgeMod.error)

  // M567 — demo.recording.1. A terminal attached late still gets its
  //        history (the backlog), opener first, then its agent's own lines,
  //        and never another panel's.
  if (bridgeMod.mod !== undefined) {
    const { bridge, clock, stop } = demo()
    bridge.world.onEvents(() => {})
    clock.advance(30000)
    const chunks = []
    bridge.pty.onData((c) => chunks.push(c))
    await bridge.pty.create({ panelId: 'claude-recipe', cwd: '/', args: [], cols: 80, rows: 24 })
    await new Promise((r) => setTimeout(r, 0))
    clock.advance(5000)
    stop()
    const mine = chunks.filter((c) => c.panelId === 'claude-recipe').map((c) => c.data).join('')
    const others = chunks.filter((c) => c.panelId !== 'claude-recipe').length
    const pass = mine.indexOf('Claude Code') >= 0 && mine.indexOf('Claude Code') < mine.indexOf('●') && others === 0
    ok('demo.recording.1 a terminal attached late replays its opener and its own agent lines, and no other panel\'s', pass, JSON.stringify({ length: mine.length, others, head: mine.slice(0, 60) }))
  } else ok('demo.recording.1 a terminal attached late replays its opener and its own agent lines, and no other panel\'s', false, bridgeMod.error)

  // demo.doors.1. Doors that would spawn or write say "in the app"; the
  //        renderer's own background writes (autosave, acknowledge) stay
  //        silent; a read never notices; a subscription is an unsubscribe.
  if (bridgeMod.mod !== undefined) {
    const { bridge, notices } = demo()
    const spawn = await bridge.preset.spawnById('claude')
    await bridge.agentSession.create({})
    await bridge.review.commit({})
    await bridge.github.publish({})
    await bridge.pty.write({ panelId: 'claude-recipe', data: 'ls' })
    await bridge.layout.save({})
    await bridge.agent.acknowledge('claude-recipe')
    const usage = await bridge.ledger.usage(0)
    const root = await bridge.git.root('/x')
    const off = bridge.routine.onFire(() => {})
    const confirmed = await bridge.dialog.confirm({})
    const pass = spawn === null && Array.isArray(usage) && usage.length === 0 && root === null && typeof off === 'function' && confirmed === false &&
      JSON.stringify(notices) === JSON.stringify(['preset.spawnById', 'agentSession.create', 'review.commit', 'github.publish', 'pty.write', 'dialog.confirm'])
    ok('demo.doors.1 spawn and write doors say "in the app", background writes and reads stay silent, a confirm declines', pass, JSON.stringify({ notices, usage, root, confirmed }))
  } else ok('demo.doors.1 spawn and write doors say "in the app", background writes and reads stay silent, a confirm declines', false, bridgeMod.error)

  // demo.doors.2. The verb test is a camelCase boundary, not a prefix:
  //        `use` writes and `usage` reads, `set` and `setDefault` write and
  //        `settings` does not, `share` writes and `shares` reads.
  check('demo.doors.2 the write-verb test stops at the camelCase boundary', doors, (D) => {
    const writes = ['use', 'set', 'setDefault', 'share', 'spawnById', 'openPr', 'exportHandoff', 'commit']
    const reads = ['usage', 'settings', 'shares', 'status', 'list', 'recentUsed', 'transcript', 'opener']
    const wrong = [...writes.filter((n) => !D.WRITE_VERB.test(n)), ...reads.filter((n) => D.WRITE_VERB.test(n))]
    return { pass: wrong.length === 0, detail: { wrong } }
  })

  // demo.doors.3. Every method the contract declares under the doors that
  //        start work is classed a write, read off ipc-contract.ts's
  //        CanvasBridge text, so a new spawn door added there is not served
  //        as a silent read in the demo.
  check('demo.doors.3 every method on the spawning namespaces of CanvasBridge that starts work is a write', doors, (D) => {
    const src = read('src/shared/ipc-contract.ts')
    const body = src.slice(src.indexOf('export interface CanvasBridge {'))
    const methodsOf = (ns) => {
      const start = body.indexOf(`\n  ${ns}: {`)
      if (start < 0) return []
      const end = body.indexOf('\n  }', start)
      return [...body.slice(start, end).matchAll(/\n {4}([a-zA-Z]+)\??\(/g)].map((m) => m[1])
    }
    const spawning = { preset: ['spawnById'], agentSession: ['create', 'send', 'answer', 'interrupt', 'terminate'], tonight: ['start'], routine: ['run'], watcher: ['create', 'run'], spawn: ['sheet'] }
    const declared = Object.fromEntries(Object.keys(spawning).map((ns) => [ns, methodsOf(ns)]))
    const missing = Object.entries(spawning).flatMap(([ns, names]) => names.filter((n) => !declared[ns].includes(n)).map((n) => `${ns}.${n} undeclared`))
    const silent = Object.entries(spawning).flatMap(([ns, names]) => names.filter((n) => !D.WRITE_VERB.test(n) && n !== 'sheet').map((n) => `${ns}.${n}`))
    return { pass: missing.length === 0 && silent.length === 0, detail: { missing, silent } }
  })

  // demo.shapes.1. Every door of CanvasBridge has a shape the parser
  //        recognised, and the parser reads the doors it must: a known door
  //        of each shape, so a parse that quietly classed everything as one
  //        shape is red. The critic's two blank-page doors are named here.
  {
    const want = {
      'scrollback.tail': 'list', 'scrollback.search': 'record', 'sharedCanvas.shares': 'refusal', 'preset.spawnById': 'nullable',
      'pty.onData': 'subscribe', 'file.pathForFile': 'sync', 'layout.save': 'void', 'git.status': 'refusal', 'agentSession.grants': 'list'
    }
    const known = new Set(['subscribe', 'sync', 'list', 'nullable', 'void', 'boolean', 'number', 'string', 'refusal', 'record'])
    const wrong = Object.entries(want).filter(([k, v]) => shapes[k] !== v).map(([k, v]) => `${k}: ${shapes[k]} not ${v}`)
    const unknown = Object.entries(shapes).filter(([, v]) => !known.has(v)).map(([k]) => k)
    ok('demo.shapes.1 the contract parser reads every door and classes the known ones correctly', !shapesError && Object.keys(shapes).length > 200 && wrong.length === 0 && unknown.length === 0,
      JSON.stringify({ error: shapesError, doors: Object.keys(shapes).length, wrong, unknown }))
  }

  // demo.shapes.2. A read whose shape is a plain record (or a synchronous
  //        member) has no stand-in a stub could give, so fake-bridge.ts
  //        answers each one by hand. A new record-shaped read in the
  //        contract is red here until the demo answers it, rather than a
  //        rejection inside some render the smoke test never reaches.
  if (bridgeMod.mod !== undefined && doors.mod !== undefined) {
    const { bridge } = demo()
    const unanswered = Object.entries(shapes)
      .filter(([path, shape]) => (shape === 'record' || shape === 'sync') && !doors.mod.WRITE_VERB.test(path.split('.')[1]))
      .filter(([path]) => { const [ns, m] = path.split('.'); return !(m in bridge[ns]) })
      .map(([path]) => path)
    ok('demo.shapes.2 every record-shaped or synchronous read is answered by fake-bridge.ts, not a stub', unanswered.length === 0, JSON.stringify({ unanswered }))
  } else ok('demo.shapes.2 every record-shaped or synchronous read is answered by fake-bridge.ts, not a stub', false, bridgeMod.error ?? doors.error)

  // demo.shapes.3. A stub answers in its door's shape: a list read is [],
  //        a union read is its "not here" member with a reason, a nullable
  //        write is null (after the notice), and a record write rejects.
  if (bridgeMod.mod !== undefined) {
    const { bridge, notices } = demo()
    const tail = await bridge.scrollback.tail({ panelId: 'x', lines: 10 })
    const shares = await bridge.sharedCanvas.shares()
    const github = await bridge.github.list()
    const search = await bridge.scrollback.search('x')
    const saved = await bridge.teammate.save({}).then(() => 'resolved', () => 'rejected')
    const pass = Array.isArray(tail) && tail.length === 0 && shares.kind !== 'ok' && typeof shares.reason === 'string' && github.kind !== 'items' &&
      Array.isArray(search.hits) && saved === 'rejected' && notices.includes('teammate.save')
    ok('demo.shapes.3 stubs answer in the declared shape: [] for a list, a reasoned refusal for a union, a rejection for a record write', pass, JSON.stringify({ tail, shares: shares.kind, github: github.kind, hits: search.hits, saved, notices }))
  } else ok('demo.shapes.3 stubs answer in the declared shape: [] for a list, a reasoned refusal for a union, a rejection for a record write', false, bridgeMod.error)

  // demo.entry.1. ORDER IS THE CONTRACT (src/web/main.ts): the bridge is
  //        installed before the renderer's main.tsx, which reads it at module scope.
  {
    const entry = read('src/web/main.ts')
    const bridgeAt = entry.indexOf("import './install-bridge'")
    const rendererAt = entry.indexOf("import '../renderer/main'")
    ok('demo.entry.1 the demo entry installs the bridge before the renderer evaluates', bridgeAt >= 0 && rendererAt > bridgeAt, JSON.stringify({ bridgeAt, rendererAt }))
  }

  // M568 — demo.pages.1. The workflow builds and smoke-tests on every PR,
  //        deploys only from a push to main, and the deploy job alone holds
  //        the Pages write permission.
  {
    const wf = read('.github/workflows/pages.yml')
    const deploy = wf.slice(wf.indexOf('\n  deploy:'))
    const build = wf.slice(wf.indexOf('\n  build:'), wf.indexOf('\n  deploy:'))
    const pass = wf !== '' && /pull_request:/.test(wf) && /branches: \[main\]/.test(wf) && /npm run build:web/.test(build) && /node scripts\/demo-smoke\.cjs/.test(build) &&
      /refs\/heads\/main/.test(deploy) && /actions\/deploy-pages@/.test(deploy) && /pages: write/.test(deploy) && !/pages: write/.test(build) && /^permissions:\n {2}contents: read/m.test(wf)
    ok('demo.pages.1 pages.yml builds and smoke-tests every PR and deploys only from main, with Pages write on the deploy job alone', pass)
  }

  // demo.pages.2. The scripts the workflow names exist.
  {
    const pkg = JSON.parse(read('package.json'))
    const pass = /vite\.web\.config\.ts/.test(pkg.scripts['build:web'] ?? '') && existsSync(join(ROOT, 'vite.web.config.ts')) && existsSync(join(ROOT, 'scripts/demo-smoke.cjs'))
    ok('demo.pages.2 build:web, its config and the smoke script exist', pass)
  }

  // demo.site.1. The Pages site is the landing page at the root with the
  //        demo under /demo/: pages.yml assembles it after the demo's smoke
  //        test and uploads out/site, not out/web (which would put the demo
  //        back at the root and the landing page nowhere).
  {
    const wf = read('.github/workflows/pages.yml')
    const pkg = JSON.parse(read('package.json'))
    const smokeAt = wf.indexOf('node scripts/demo-smoke.cjs')
    const siteAt = wf.indexOf('npm run build:site')
    const pass = /build-site\.cjs/.test(pkg.scripts['build:site'] ?? '') && existsSync(join(ROOT, 'scripts/build-site.cjs')) &&
      smokeAt >= 0 && siteAt > smokeAt && /path: out\/site/.test(wf) && !/path: out\/web/.test(wf)
    ok('demo.site.1 pages.yml assembles the landing page and the demo into out/site and uploads that', pass)
  }

  // demo.site.2. The landing page's three jobs: open the demo, get the app,
  //        give feedback. Each is a link to a place that exists.
  {
    const html = read('site/index.html')
    const pass = html.includes('href="./demo/"') && html.includes('/releases/latest') &&
      html.includes('template=feedback.yml') && existsSync(join(ROOT, '.github/ISSUE_TEMPLATE/feedback.yml'))
    ok('demo.site.2 the landing page links the demo, the latest release and the feedback form', pass)
  }

  // demo.site.3. The landing page carries one script and no more: site/landing.js
  //        from its own origin (M825, ST1), which picks the download and adds
  //        copy buttons. Nothing inline, nothing remote, no innerHTML, and the
  //        page still works without it (the button's own href is the release page).
  {
    const html = read('site/index.html')
    const csp = (/Content-Security-Policy" content="([^"]+)"/.exec(html) ?? [])[1] ?? ''
    const scripts = html.match(/<script\b[^>]*>/gi) ?? []
    const js = read('site/landing.js')
    const pass = /default-src 'none'/.test(csp) && /script-src 'self'/.test(csp) && !/unsafe-inline|unsafe-eval|https?:/.test(csp) &&
      scripts.length === 1 && scripts[0] === '<script src="./landing.js" defer>' && /<\/script>/.test(html) &&
      js !== '' && !/innerHTML|eval\(|new Function/.test(js) &&
      /id="download" href="https:\/\/github\.com\/alexnieves-cs\/terminal-canvas\/releases\/latest"/.test(html)
    ok('demo.site.3 the landing page loads only its own landing.js (no inline, no remote, no innerHTML) and its download button works without it', pass, JSON.stringify({ csp, scripts }))
  }

  // M825 (ST1) — demo.landing.1. The landing page's "works with" strip is the
  //        app's own agent table (src/shared/agent-support.ts, AG1) as text,
  //        filled in at build time, never typed into the page; the version
  //        comes from package.json; landing.js only ever points the button at
  //        the two stable .dmg names release.yml uploads; and the brew line
  //        is the one the install guide gives.
  {
    const html = read('site/index.html')
    const js = read('site/landing.js')
    const { agentNames } = require('./site-landing.cjs')
    const names = agentNames(ROOT)
    const typed = names.filter((n) => html.includes(`>${n}</li>`))
    const dmgs = [...js.matchAll(/releases\/latest\/download\/([\w.-]+)/g)].map((m) => m[1]).sort()
    const release = read('.github/workflows/release.yml')
    const brew = (/<pre class="brew__line"><code>([^<]+)<\/code>/.exec(html) ?? [])[1]?.replace(/&amp;/g, '&') ?? ''
    const pass = names.length >= 3 && names.includes('Claude Code') && typed.length === 0 &&
      html.includes('<!-- tc:works-with -->') && html.includes('<!-- tc:version -->') && !/<img[^>]+works/i.test(html) &&
      dmgs.join() === 'Terminal-Canvas-arm64.dmg,Terminal-Canvas-x64.dmg' && /cp "Terminal-Canvas-\$\{TAG#v\}-\$arch\.dmg" "Terminal-Canvas-\$arch\.dmg"/.test(release) && /for arch in arm64 x64/.test(release) &&
      brew !== '' && read('docs/guide/install.md').includes(brew.split(' && ')[1])
    ok('demo.landing.1 the works-with strip and version are filled from their sources at build time, and the download and brew lines name real assets', pass,
      JSON.stringify({ names, typed, dmgs, brew }))
  }

  // M632 — demo.docs.1. The user guide is published. build-site.cjs renders
  //        docs/guide/*.md into /docs/ and names every page it publishes. A
  //        file with no row in its list is appended by the script itself
  //        (M800), so what this comparison still catches is a ROW whose file
  //        is gone: that fails the BUILD, but only on the Pages job, so the
  //        same comparison is made here where every suite runs.
  //        The landing page links the guide, and a guide page carries no
  //        script, because the frame's CSP would refuse it without a word.
  {
    const { readdirSync } = require('node:fs')
    const { PAGES } = require('./build-site.cjs')
    const onDisk = readdirSync(join(ROOT, 'docs/guide')).filter((f) => f.endsWith('.md')).sort()
    const named = PAGES.map((p) => p[0]).sort()
    const scripted = onDisk.filter((f) => /<script/i.test(read(`docs/guide/${f}`)))
    const required = ['install.md', 'first-task.md', 'keyboard.md', 'agents.md', 'overnight.md', 'review.md', 'faq.md', 'compare.md']
    const absent = required.filter((f) => !onDisk.includes(f))
    ok('demo.docs.1 every docs/guide page is published under /docs/, the landing page links it, and no guide page carries a script',
      onDisk.join() === named.join() && absent.length === 0 && scripted.length === 0 && read('site/index.html').includes('href="./docs/"'),
      JSON.stringify({ onDisk: onDisk.length, named: named.length, absent, scripted }))
  }

  // M820 (ST3) — demo.changelog.1. /changelog/ and its Atom feed are built
  //        from docs/release-notes, one entry per notes file, each dated in
  //        dates.json. The Pages job is the only place build-site runs, so a
  //        release whose notes have no date would first go red there; the same
  //        build runs here into a scratch folder, where every suite runs.
  {
    const md = load('src/shared/markdown.ts', 'markdown')
    let detail = md.error ?? ''
    let pass = false
    try {
      const { mkdtempSync, readdirSync } = require('node:fs')
      const OUT = mkdtempSync(join(require('node:os').tmpdir(), 'tc-changelog-'))
      const { PAGES, normalize } = require('./build-site.cjs')
      const count = require('./site-changelog.cjs').buildChangelog({ ROOT, OUT, REPO: 'https://github.com/alexnieves-cs/terminal-canvas', pages: PAGES, parseMarkdown: md.mod.parseMarkdown, normalize })
      const notes = readdirSync(join(ROOT, 'docs/release-notes')).filter((f) => /^\d+\.\d+\.\d+\.md$/.test(f)).length
      const feed = readFileSync(join(OUT, 'changelog/feed.xml'), 'utf8')
      const entries = (feed.match(/<entry>/g) ?? []).length
      const pageSections = (readFileSync(join(OUT, 'changelog/index.html'), 'utf8').match(/<section class="release"/g) ?? []).length
      pass = count === notes && entries === notes && pageSections === notes && /<feed xmlns="http:\/\/www\.w3\.org\/2005\/Atom">/.test(feed) &&
        read('site/index.html').includes('href="./changelog/"')
      detail = JSON.stringify({ notes, count, entries, pageSections })
    } catch (error) { detail = error.message }
    ok('demo.changelog.1 every release note is a dated entry on /changelog/ and in its Atom feed, and the landing page links it', pass, detail)
  }

  // M822 (GD5) — demo.guide.1. The guide's search and copy buttons are one
  //        script from the site's own origin: the frame allows `script-src
  //        'self'` and nothing inline or remote, the landing page loads only
  //        its own landing.js (demo.site.3), and pages.yml runs the browser smoke
  //        (scripts/site-smoke.cjs) on the assembled site.
  {
    const build = read('scripts/build-site.cjs')
    const wf = read('.github/workflows/pages.yml')
    const csp = (/Content-Security-Policy" content="([^"]+)"/.exec(build) ?? [])[1] ?? ''
    const pass = /script-src 'self'/.test(csp) && !/unsafe-inline|unsafe-eval|https?:/.test(csp) && /<script src="\.\.\/guide\.js" defer><\/script>/.test(build) &&
      existsSync(join(ROOT, 'site/guide.js')) && !/innerHTML/.test(read('site/guide.js')) &&
      wf.indexOf('node scripts/site-smoke.cjs') > wf.indexOf('npm run build:site')
    ok('demo.guide.1 the guide loads one same-origin script (no inline, no remote, no innerHTML) and pages.yml smoke-tests it after assembling the site', pass, csp)
  }

  // M826 (ST6) — demo.for.1. The pages by use: Claude Code, Codex and
  //        overnight runs, each pointing at a guide page that exists and at a
  //        recipe that is a heading in docs/guide/recipes.md (the build checks
  //        the same against the rendered guide), each linked from the landing
  //        page, and no em dash in their copy.
  {
    const { USES } = require('./site-for.cjs')
    const recipes = read('docs/guide/recipes.md')
    const landing = read('site/index.html')
    const bad = USES.filter((u) => !existsSync(join(ROOT, 'docs/guide', `${u.setup.page}.md`)) || !recipes.includes(`## ${u.recipe}\n`) || !landing.includes(`href="./for/${u.slug}/"`))
    const dashed = USES.filter((u) => /\u2014/.test(JSON.stringify(u)))
    ok('demo.for.1 each page by use links a real setup page and a real recipe, and the landing page links it',
      USES.map((u) => u.slug).join() === 'claude-code,codex,overnight' && bad.length === 0 && dashed.length === 0 && /buildForPages\(/.test(read('scripts/build-site.cjs')),
      JSON.stringify({ bad: bad.map((u) => u.slug), dashed: dashed.map((u) => u.slug) }))
  }

  // M823 (ST4) — demo.meta.1. Every page the site build writes names itself
  //        to a crawler and a link preview (canonical URL, title, description,
  //        social card) through site-meta.cjs, a sitemap lists them, and
  //        pages.yml prints Lighthouse scores with a floor (site-lighthouse.cjs).
  {
    const build = read('scripts/build-site.cjs')
    const wf = read('.github/workflows/pages.yml')
    const landing = read('site/index.html')
    const pass = /meta\.head\(/.test(build) && /meta\.writeSitemap\(/.test(build) && /site-meta\.cjs'\)\.head\(/.test(read('scripts/site-changelog.cjs')) &&
      /rel="canonical"/.test(landing) && /og:image/.test(landing) &&
      wf.indexOf('node scripts/site-lighthouse.cjs') > wf.indexOf('npm run build:site') && /const BUDGET = \{[^}]*accessibility: \d+/.test(read('scripts/site-lighthouse.cjs'))
    ok('demo.meta.1 every site page carries its own canonical URL, description and social card, the build writes a sitemap, and pages.yml runs Lighthouse with a budget', pass)
  }

  // M823 (ST4) — demo.side.1. The side list is in groups, and a page no group
  //        names lands in "More" rather than vanishing; previous and next walk
  //        the same order, so every page is reachable from the first by Next.
  {
    const { PAGES } = require('./build-site.cjs')
    const extras = require('./site-guide-extras.cjs')
    const fake = [...PAGES, ['zz-new.md', 'zz-new', 'A page no group names']]
    const nav = extras.sideNav(fake, 'index')
    const listed = fake.filter(([, page]) => nav.includes(`href="./${page === 'index' ? '' : `${page}.html`}"`))
    const order = extras.inSideOrder(fake)
    const walk = order.every((p, i) => i === order.length - 1 || extras.prevNext(fake, p[1]).includes(`href="./${order[i + 1][1] === 'index' ? '' : `${order[i + 1][1]}.html`}" rel="next"`))
    ok('demo.side.1 every guide page is in the grouped side list (an unnamed one under More) and Next walks them all in that order',
      listed.length === fake.length && order.length === fake.length && walk && nav.includes('>More<'), JSON.stringify({ listed: listed.length, of: fake.length, walk }))
  }

  // M827 (ST2) — demo.review.1. The demo has one reviewable change, and it
  //        is the size the cast's own Changes panel prints, so the canvas and
  //        the review a visitor (or the tour) opens agree. Every other panel
  //        stays never-started, and a diff of a listed file has lines.
  if (bridgeMod.mod !== undefined) {
    try {
      const { bridge } = demo()
      const mine = await bridge.review.panel('claude-recipe')
      const other = await bridge.review.panel('codex-recipe')
      const base = await bridge.review.baseline('claude-recipe')
      const diff = mine.kind === 'changes' ? await bridge.review.diff({ repoRoot: mine.root, baselineSha: base?.sha ?? '', path: mine.files[0].path, untracked: false }) : { kind: 'none' }
      const printed = (/(\d+) files · \+(\d+) [-\u2212](\d+)/.exec(JSON.stringify(cast)) ?? []).slice(1).map(Number)
      const pass = mine.kind === 'changes' && other.kind === 'never-started' && base !== null && diff.kind === 'diff' && diff.lines.some((l) => l.kind === 'add' && typeof l.newNo === 'number') &&
        JSON.stringify([mine.files.length, mine.added, mine.removed]) === JSON.stringify(printed)
      ok('demo.review.1 one panel has a reviewable change the size the Changes panel prints, with a diff, and the rest never started', pass,
        JSON.stringify({ kind: mine.kind, files: mine.files?.length, added: mine.added, removed: mine.removed, printed, other: other.kind, diff: diff.kind }))
    } catch (error) { ok('demo.review.1 one panel has a reviewable change the size the Changes panel prints, with a diff, and the rest never started', false, error.message) }
  } else ok('demo.review.1 one panel has a reviewable change the size the Changes panel prints, with a diff, and the rest never started', false, bridgeMod.error)

  // M827 (ST2) — demo.tour.1. The demo opens with a one-minute tour that
  //        shows an agent asking, a finished task's receipt with its diff, the
  //        canvas and a jump (the app's own ⌘J), and ends at Install. It lives in
  //        src/web ONLY: nothing under src/renderer names it, because that
  //        code is the Mac app's too. Captions carry no em dash.
  {
    const tour = read('src/web/demo-tour.ts')
    const install = read('src/web/install-bridge.ts')
    const { readdirSync, statSync } = require('node:fs')
    const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p] })
    const leaked = walk(join(ROOT, 'src/renderer')).filter((f) => /tc-tour|demo-tour|demo-review/.test(readFileSync(f, 'utf8')))
    const captions = [...tour.matchAll(/text: '([^']*(?:\\'[^']*)*)'/g)].map((m) => m[1]).filter(Boolean)
    const pass = /'KeyJ'/.test(tour) && /data-receipt-file/.test(tour) && /data-decisions-section="asks"/.test(tour) && /\[data-seg="canvas"\]/.test(tour) && /RELEASES_URL/.test(tour) && /'\.\.\/#install'/.test(tour) &&
      /isTrusted/.test(tour) && /tc-tour/.test(tour) && /createTour\(/.test(install) && /tourWanted\(\)/.test(install) && /Replay tour/.test(install) &&
      leaked.length === 0 && captions.length >= 5 && captions.every((c) => !/\u2014/.test(c))
    ok('demo.tour.1 the demo opens with a tour (an ask, a receipt with a diff, the canvas and a ⌘J jump, then Install) that lives in src/web only', pass,
      JSON.stringify({ captions: captions.length, leaked: leaked.map((f) => f.slice(ROOT.length + 1)) }))
  }

  // demo.feedback.1. The demo's strip links the feedback form too.
  ok('demo.feedback.1 the demo strip links the feedback form', /FEEDBACK_URL\}/.test(read('src/web/demo-chrome.ts')) && read('src/web/demo-chrome.ts').includes('template=feedback.yml'))

  // M569 — demo.readme.1. The README links the published demo.
  ok('demo.readme.1 the README links the live demo', read('README.md').includes('https://alexnieves-cs.github.io/terminal-canvas/'))

  console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`)
  if (results.some((r) => !r.pass)) process.exitCode = 1
})()
