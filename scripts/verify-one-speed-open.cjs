/* M1277. Opening the app straight to its floor, in the built app: what the canvas is not laid out for must not reach
   the agents. Terminals that ran on through a crash are taken up again at the size they had; they came back two
   columns wide, with no error anywhere. And a window that fails as it opens leaves its words where they can be read.
   Run with: npm run build && xvfb-run -a node scripts/verify-one-speed-open.cjs */
// suite: electron
'use strict'
const { execFileSync } = require('node:child_process')
const { existsSync, mkdirSync, rmSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')
const R = require('./lib/real-app.cjs')
const W = require('./lib/first-run-walk.cjs')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const say = (x) => JSON.stringify(x)
const alias = { '@shared': join(R.ROOT, 'src/shared'), '@renderer': join(R.ROOT, 'src/renderer') }

async function sizes() {
  const machine = W.cleanMachine('one-speed-open'), { userData, repo } = machine, socket = `tc-open-${process.pid}`
  const launch = () => R.launchApp({ userData, socket, env: W.walkEnv(machine, { TC_FULL: '1', SHELL: '/bin/bash', LANG: 'C.UTF-8' }) })
  const read = () => execFileSync('tmux', ['-L', socket, 'list-panes', '-a', '-F', '#{session_name} #{pane_width}x#{pane_height}'], { encoding: 'utf8' }).trim().split('\n').sort().join(', ')
  // When the splash left, by the page's clock, and how long after there was a floor. Only a real launch plays it, and none does under Reduce Motion.
  const splash = () => app.js(`new Promise((r) => { const q = '.startup-splash', look = () => { const s = document.querySelector(q), f = performance.getEntriesByName('one:floor')[0]?.startTime; if (s !== null) { window.__splash ??= performance.now(); if (f !== undefined) window.__through ??= getComputedStyle(s).pointerEvents } if (s === null && (window.__splash !== undefined || performance.now() > 6000)) r({ seen: window.__splash !== undefined, gone: performance.now(), floor: f, through: window.__through }); else setTimeout(look, 8) }; look() })`)
  let app = launch()
  try {
    await app.attach()
    const old = await splash()
    await app.ready()
    await R.openPanels(app, 2, 15000, [repo, repo])
    await R.sleep(800)
    const before = read()
    await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
    await R.sleep(1000)
    await app.kill()
    app = launch()
    await app.attach()
    const now = await splash()
    const open = await R.waitUntil(() => app.js(`document.querySelector('.one') !== null`).catch(() => false), 15000, 100)
    // Until a terminal is taken up again it has its old size whatever the window does.
    const again = await R.waitUntil(async () => execFileSync('tmux', ['-L', socket, 'list-clients', '-F', '#{client_session}'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).length === 2, 15000, 100)
    await R.sleep(1500)
    const after = read()
    ok('one-speed.open.1 terminals that ran on are taken up again at the size they had, under a floor nobody has left', open === true && again === true && before.split(', ').length === 2 && !/ [0-9]x/.test(before) && after === before, say({ before, after, again }))
    ok('one-speed.open.3 the startup splash leaves as soon as there is a floor, lets a press through to it, and without the new window plays to its end', old.seen && now.seen && now.gone - now.floor < 700 && now.through === 'none' && old.floor === undefined && old.gone > 2800, say({ old, now }))
  } finally { await app.kill().catch(() => {}); R.killTmux?.(socket); R.cleanup(userData, socket) }
}

/** The real host and the real start, over a window that throws at once. */
async function fails() {
  const dir = join(R.ROOT, 'out/one-speed-open')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const plant = { name: 'plant', setup: (b) => { b.onResolve({ filter: /one\/OneZoom$/ }, () => ({ path: 'planted', namespace: 'p' })); b.onLoad({ filter: /.*/, namespace: 'p' }, () => ({ contents: `export default () => { throw new Error('planted') }` })) } }
  await require('esbuild').build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import { openToFloor } from '@renderer/canvas/one-first'; import { OneZoomHost } from '@renderer/canvas/OneZoomHost'
      openToFloor(); createRoot(document.getElementById('root')).render(<div className="app"><OneZoomHost engine={{}} /></div>)`, resolveDir: R.ROOT, loader: 'tsx' },
    outfile: join(dir, 'page.js'), bundle: true, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, alias, plugins: [plant]
  })
  const rule = /body\[data-one-zoom\] :is\([^{]*\{[^}]*\}/.exec(require('node:fs').readFileSync(join(R.ROOT, 'src/renderer/styles/theme.css'), 'utf8'))[0]
  writeFileSync(join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><style>${rule}</style><div id="root"></div><script src="page.js"></script>`)
  writeFileSync(join(dir, 'main.cjs'), `const { app, BrowserWindow } = require('electron'); app.whenReady().then(async () => { const w = new BrowserWindow({ show: false }); await w.loadFile(${say(join(dir, 'index.html'))}); await new Promise((r) => setTimeout(r, 800)); console.log('SEEN ' + JSON.stringify(await w.webContents.executeJavaScript("(() => { const a = document.querySelector('[role=alert]'); return { words: a?.textContent.slice(0, 32), seen: a?.checkVisibility() === true } })()"))); app.exit(0) })`)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const out = execFileSync(process.versions.electron === undefined ? require('electron') : process.execPath, [...(process.platform === 'linux' ? ['--no-sandbox'] : []), join(dir, 'main.cjs')], { encoding: 'utf8', env, timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] })
  const seen = JSON.parse(/SEEN (.*)/.exec(out)[1])
  ok('one-speed.open.2 a window that fails as the app opens says so where it can be read, at once', seen.seen && /stopped: planted/.test(seen.words), say(seen))
}

;(async () => {
  if (!existsSync(join(R.ROOT, 'out/main/index.js'))) throw new Error('no build: run npm run build first')
  await fails()
  await sizes()
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed === 0 ? 0 : 1)
})().catch((e) => { console.error('FAIL  one-speed.open threw', e); process.exit(1) })
