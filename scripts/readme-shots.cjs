/* Re-take the README's demo pictures: docs/assets/screens/{decisions,canvas,sessions,palette}.png and watch.jpg.

   Run with:  npm run build:web && node_modules/.bin/electron scripts/readme-shots.cjs
   (unset ELECTRON_RUN_AS_NODE first if your shell sets it; on Linux, under xvfb-run -s '-screen 0 2000x1400x24',
   or the window is cut to the default screen.)

   It serves the built browser demo (out/web) on a loopback port, opens it in
   Electron's own Chromium at 1600×1000 in the dark theme, lets the scripted
   agents run past the opening frame, and writes five pictures: Decisions on
   the task whose every check passed (the page the app opens on), the canvas
   fitted to the first task, the Sessions page, and the palette searching for
   "recipe", and the back of the window. The demo's
   own strip at the foot of the page is hidden so it does not cover the
   canvas; nothing else on the page is touched. README_SHOTS_DIR changes
   where the files go.

   The other pictures in that folder come from elsewhere; docs/assets/CAPTURE.md
   lists each one and how to re-take it. Not a verify suite: it needs a
   display and a built out/web. */
'use strict'
const { app, BrowserWindow, nativeTheme } = require('electron')
const { createServer } = require('node:http')
const { readFile, writeFile, mkdir } = require('node:fs/promises')
const { existsSync } = require('node:fs')
const { join, extname, normalize, resolve } = require('node:path')

const ROOT = resolve(__dirname, '..')
const WEB = join(ROOT, 'out/web')
const OUT = process.env.README_SHOTS_DIR || join(ROOT, 'docs/assets/screens')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm' }
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

app.commandLine.appendSwitch('force-device-scale-factor', '1')

app.whenReady().then(async () => {
  // The demo follows the system theme; the README shows it dark.
  nativeTheme.themeSource = 'dark'
  if (!existsSync(join(WEB, 'index.html'))) {
    console.error('out/web/index.html is missing: run `npm run build:web` first')
    app.exit(1)
    return
  }
  await mkdir(OUT, { recursive: true })
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
    const file = join(WEB, path.endsWith('/') ? `${path}index.html` : path)
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))

  const win = new BrowserWindow({ width: 1600, height: 1000, useContentSize: true,
    // The Mac runner's screen is 1024 wide, and macOS shrinks a window to its screen without this.
    enableLargerThanScreen: true, webPreferences: { backgroundThrottling: false } })
  const js = (code) => win.webContents.executeJavaScript(code)
  const shot = async (name) => {
    const image = await win.webContents.capturePage()
    await writeFile(join(OUT, `${name}.png`), image.toPNG())
    console.log(`wrote ${join(OUT, `${name}.png`)}`)
  }
  const click = (selector, text) => js(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)})); if (el) el.click(); return !!el })()`)

  try {
    await win.loadURL(`http://127.0.0.1:${server.address().port}/?tc-splash=off&tc-tour=off`)
    // Long enough for every scripted agent to leave the cast's opening frame.
    await wait(16000)
    await js(`(() => { const s = document.createElement('style'); s.textContent = '.tc-demo-strip{display:none!important}'; document.head.appendChild(s) })()`)
    // Its agent asks something now and then; the picture is of the finished state.
    for (let i = 0; i < 60 && !(await js(`!!document.querySelector('[data-decisions-section="ready"] [data-decision-row="task:mobile"]') && !!document.querySelector('[data-decisions-section="asks"]')`)); i++) await wait(500)
    if (!(await click('[data-decision-row="task:mobile"]', ''))) throw new Error('no finished task on Decisions')
    await wait(1200)
    if (!(await click('[data-receipt-file] button', ''))) throw new Error('no file on the receipt')
    await wait(600)
    await shot('decisions')
    if (!(await click('[data-seg="canvas"]', ''))) throw new Error('no Canvas segment')
    await wait(1500)
    if (!(await click('button', 'Fit task'))) throw new Error('no Fit task button')
    await wait(2500)
    await shot('canvas')

    if (!(await click('[data-view-page="sessions"]', ''))) throw new Error('no Sessions row in the View menu')
    await wait(2000)
    await shot('sessions')

    await click('.shell__center-name', 'Canvas')
    await wait(1500)
    if (!(await click('button', 'Find or run anything'))) throw new Error('no find box')
    await wait(800)
    const typed = await js(`(() => { const i = document.activeElement; if (!i || i.tagName !== 'INPUT') return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'recipe'); i.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
    if (!typed) throw new Error('the palette did not take focus')
    await wait(1200)
    await shot('palette')

    // Last: the back of the window, once the turn is over and the plate has settled.
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))`)
    await js(`document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))`)
    await wait(800)
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyO', key: 'O', metaKey: true, shiftKey: true, bubbles: true, cancelable: true }))`)
    for (let i = 0; i < 120 && !(await js(`!!document.querySelector('[data-movement-ready]')`)); i++) await wait(500)
    if (!(await js(`!!document.querySelector('[data-movement="scene"][data-movement-on] [data-movement-ready]')`))) throw new Error('the window did not turn over')
    // Software drawing is slow: long enough for the lights to reach their colours and the controls to fade in.
    await wait(15000)
    // A JPEG: the lit metal is a photograph, four times the size as a PNG.
    await writeFile(join(OUT, 'watch.jpg'), (await win.webContents.capturePage()).toJPEG(90))
    console.log(`wrote ${join(OUT, 'watch.jpg')}`)
  } catch (error) {
    console.error(String(error))
    process.exitCode = 1
  } finally {
    server.close()
    app.quit()
  }
})
