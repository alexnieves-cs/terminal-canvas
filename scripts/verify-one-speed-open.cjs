/* M1277. Opening the app straight to its floor, in the built app: what the canvas is not laid out for must not reach
   the agents. Terminals that ran on through a crash are taken up again at the size they had; they came back two
   columns wide, with no error anywhere. And a window that fails as it opens leaves its words where they can be read. The startup splash gives way to the floor.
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
  // A launch over again in the page that is open, with motion on whatever the machine says. The page writes down what its splash did.
  const splash = async (one) => {
    await app.js(`(async () => { await window.canvas.settings.set('labs.oneZoom', ${one}); localStorage.setItem('tc.reducedMotionOverride', 'false'); sessionStorage.removeItem('tc.splash.played'); window.__old = true })().then(() => true)`)
    await app.page.send('Page.reload')
    // In the frame the splash gives way: what is under the pointer, and is a plain key left alone?
    await R.waitUntil(() => app.js(`window.__old ? false : (performance.getEntriesByName('splash:start').length > 0 && (new PerformanceObserver((l) => { if (l.getEntries().some((e) => e.name === 'splash:given')) setTimeout(() => { const s = document.querySelector('.startup-splash'); window.__pressed = s === null ? 'gone' : document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== s; const k = new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }); document.body.dispatchEvent(k); window.__key = !k.defaultPrevented }, 30) }).observe({ type: 'mark', buffered: true }), true))`).catch(() => false), 15000, 10)
    const read = () => app.js(`(() => { const at = (n) => performance.getEntriesByName(n)[0]?.startTime; return window.__old ? null : { start: at('splash:start'), given: at('splash:given'), pressed: window.__pressed, key: window.__key, gone: at('splash:gone'), floor: at('one:floor') } })()`).catch(() => null)
    await R.waitUntil(async () => (await read())?.gone !== undefined, 15000, 100).catch(() => false)
    return read()
  }
  let app = launch()
  try {
    await app.ready()
    await R.openPanels(app, 2, 15000, [repo, repo])
    await R.sleep(800)
    const before = read()
    await app.js(`window.canvas.settings.set('labs.oneZoom', true).then(() => true)`)
    await R.sleep(1000)
    await app.kill()
    app = launch()
    await app.attach()
    const open = await R.waitUntil(() => app.js(`document.querySelector('.one') !== null`).catch(() => false), 15000, 100)
    // Until a terminal is taken up again it has its old size whatever the window does.
    const again = await R.waitUntil(async () => execFileSync('tmux', ['-L', socket, 'list-clients', '-F', '#{client_session}'], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).length === 2, 15000, 100)
    await R.sleep(1500)
    const after = read()
    ok('one-speed.open.1 terminals that ran on are taken up again at the size they had, under a floor nobody has left', open === true && again === true && before.split(', ').length === 2 && !/ [0-9]x/.test(before) && after === before, say({ before, after, again }))
    const now = await splash(true), old = await splash(false)
    ok('one-speed.open.3 the startup splash gives way as soon as there is a floor, lets a press and a key through to it, and without the new window it plays to its end', now?.given >= now?.floor && now.given - now.floor < 100 && now.pressed === true && now.key === true && now.gone > now.given && now.gone - now.given < 1000 && old?.gone - old?.start >= 2800 && old.given === undefined && old.floor === undefined, say({ now, old }))
  } finally { await app.kill().catch(() => {}); R.killTmux?.(socket); R.cleanup(userData, socket) }
}

/** The real host and the real start, over a window that throws at once. */
async function fails() {
  const dir = join(R.ROOT, 'out/one-speed-open')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const plant = { name: 'plant', setup: (b) => { b.onResolve({ filter: /one\/(?:OneZoom|behind)$/ }, () => ({ path: 'planted', namespace: 'p' })); b.onLoad({ filter: /.*/, namespace: 'p' }, () => ({ contents: `export default () => { throw new Error('planted') }` })) } }
  await require('esbuild').build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import { openToFloor } from '@renderer/canvas/one-first'; import { OneZoomHost } from '@renderer/canvas/OneZoomHost'
      openToFloor(); window.__root = createRoot(document.getElementById('root')); window.__root.render(<div className="app"><OneZoomHost engine={{}} /></div>)`, resolveDir: R.ROOT, loader: 'tsx' },
    outfile: join(dir, 'page.js'), bundle: true, format: 'iife', jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, alias, plugins: [plant]
  })
  const rule = /body\[data-one-zoom\] :is\([^{]*\{[^}]*\}/.exec(require('node:fs').readFileSync(join(R.ROOT, 'src/renderer/styles/theme.css'), 'utf8'))[0]
  writeFileSync(join(dir, 'index.html'), `<!doctype html><meta charset="utf-8"><style>${rule}</style><div id="root"></div><script src="page.js"></script>`)
  writeFileSync(join(dir, 'main.cjs'), `const { app, BrowserWindow } = require('electron'); app.whenReady().then(async () => { const w = new BrowserWindow({ show: false }); await w.loadFile(${say(join(dir, 'index.html'))}); await new Promise((r) => setTimeout(r, 800)); console.log('SEEN ' + JSON.stringify(await w.webContents.executeJavaScript("(() => { const a = document.querySelector('[role=alert]'); return { words: a?.textContent.slice(0, 32), seen: a?.checkVisibility() === true } })()"))); console.log('LEFT ' + await w.webContents.executeJavaScript("(async () => { document.body.dataset.oneZoom = ''; window.__root.unmount(); await new Promise((r) => setTimeout(r, 100)); return 'oneZoom' in document.body.dataset })()")); app.exit(0) })`)
  const env = { ...process.env }
  delete env.ELECTRON_RUN_AS_NODE
  const out = execFileSync(process.versions.electron === undefined ? require('electron') : process.execPath, [...(process.platform === 'linux' ? ['--no-sandbox'] : []), join(dir, 'main.cjs')], { encoding: 'utf8', env, timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'] })
  const seen = JSON.parse(/SEEN (.*)/.exec(out)[1])
  ok('one-speed.open.2 a window that fails as the app opens says so where it can be read, at once', seen.seen && /stopped: planted/.test(seen.words), say(seen))
  ok('one-speed.open.4 switched off before the new window was there, the app is not left out of the page', /LEFT false/.test(out), /LEFT.*/.exec(out)?.[0])
}

;(async () => {
  if (!existsSync(join(R.ROOT, 'out/main/index.js'))) throw new Error('no build: run npm run build first')
  await fails()
  await sizes()
  const failed = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - failed}/${results.length} passed`)
  process.exit(failed === 0 ? 0 : 1)
})().catch((e) => { console.error('FAIL  one-speed.open threw', e); process.exit(1) })
