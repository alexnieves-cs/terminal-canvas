// suite: electron
/* M1271. The 7.x app while the One zoom window covers it, in the real page: none of it is drawn, but a web page
   open in it goes on, because an agent may be reading that page; and a chat that got longer meanwhile is found at
   its end again, or where the person had scrolled to. Run with: npm run build, then this file under Electron. */
let runPanelsSuite
try { ({ runPanelsSuite } = require('./panels-harness.cjs')) } catch (error) { console.error('FAIL  harness failed to load:', error); process.exit(1) }
const http = require('node:http')
const { tmpdir } = require('node:os')
const { webContents } = require('electron')

const WATCHDOG_MS = 90000 // about 15 s alone in the cloud container; the Mac runner has not been measured yet
/** Counts its own timers and frames, as a page that is working does. */
const PAGE = `<body><script>let t=0,f=0;setInterval(()=>t++,50);(function s(){f++;requestAnimationFrame(s)})();window.counts=()=>({t,f,seen:document.visibilityState})</script>a page</body>`

runPanelsSuite('speedapp', WATCHDOG_MS, async (ctx) => {
  const { IPC_EVENTS, attachPtyLifecycle, ok, ptyManager, settle, sleep, waitUntil, wc, win, layoutStore, flushLayoutStore, reloadWithin } = ctx
  attachPtyLifecycle(win, () => ptyManager.detachAll())
  const js = (code) => wc.executeJavaScript(code)
  const say = (x) => JSON.stringify(x)
  const setOne = async (on) => {
    await js(`window.canvas.settings.set('labs.oneZoom', ${on})`)
    wc.send(IPC_EVENTS.SETTINGS_CHANGED, 'labs.oneZoom')
    return waitUntil(async () => (await js(`document.querySelector('.one') !== null`)) === on, 8000)
  }
  const hidden = (sel) => js(`getComputedStyle(document.querySelector('${sel}')).contentVisibility === 'hidden'`)

  /* ── A chat ── */
  await js(`window.__m73Chat(${say(tmpdir())})`)
  const chat = await waitUntil(() => js(`document.querySelector('.panel[data-panel-kind="chat"]')?.dataset.panelId ?? null`), 8000)
  let n = 0
  const turns = (many) => { for (let i = 0; i < many; i += 1) { n += 1; wc.send(IPC_EVENTS.AGENT_EVENT, { id: chat, type: 'turn', turn: { id: `t${n}`, messageId: `m${n}`, role: n % 2 ? 'assistant' : 'user', at: Date.now(), blocks: [{ type: 'text', text: `line ${n} `.repeat(80) }] } }) } }
  const well = () => js(`(() => { const e = [...document.querySelectorAll('.panel[data-panel-id="${chat}"] *')].find((x) => x.scrollHeight > x.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(x).overflowY)); return e === undefined ? null : { top: Math.round(e.scrollTop), left: Math.round(e.scrollHeight - e.clientHeight - e.scrollTop), long: e.scrollHeight } })()`)
  // The event too: a window that is not in front draws no frame, and the page sends it with one.
  const scroll = (to) => js(`(() => { const e = [...document.querySelectorAll('.panel[data-panel-id="${chat}"] *')].find((x) => x.scrollHeight > x.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(x).overflowY)); e.scrollTop = ${to}; e.dispatchEvent(new Event('scroll')) })()`)
  turns(20)
  const before = await waitUntil(async () => { const w = await well(); return w !== null && w.left < 4 ? w : null }, 5000)
  await setOne(true); await settle()
  ok('one-speed.app.1 covered, the app is not drawn', await hidden('.app'))
  const lines = () => js(`document.querySelectorAll('.panel[data-panel-id="${chat}"] [data-chat-row]').length`)
  const drawn = await lines()
  turns(10); await sleep(1300)
  const covered = await lines()
  await setOne(false); await sleep(300)
  // A transcript only gets longer: fifteen of them drawn unseen, once a second, stopped the window within minutes.
  ok('one-speed.app.6 its new lines are drawn when the cover goes, and not before', drawn === 20 && covered === 20 && (await lines()) === 30, say([drawn, covered, await lines()]))
  const after = await well()
  ok('one-speed.app.2 a chat that was at its end is at its new end when the cover goes', before !== null && after !== null && after.long > before.long + 200 && after.left < 4, say([before, after]))
  // Only the well around it got smaller, and no line is new.
  await setOne(true); await settle()
  wc.send(IPC_EVENTS.AGENT_EVENT, { id: chat, type: 'permission-request', requestId: 'r1', toolName: 'Bash', input: { command: 'ls' } })
  await sleep(1300); await setOne(false); await sleep(300)
  const asked = await well()
  ok('one-speed.app.7 one that asked something meanwhile is at its end too, above the question', asked !== null && asked.left < 4 && asked.top > after.top, say([after, asked]))
  wc.send(IPC_EVENTS.AGENT_EVENT, { id: chat, type: 'permission-dropped', requestId: 'r1' }); await sleep(200)
  await scroll(200); await sleep(200)
  await setOne(true); await settle(); turns(4); await sleep(1300); await setOne(false); await sleep(300)
  const kept = await well()
  ok('one-speed.app.3 one the person had scrolled up in stays where it was', kept !== null && kept.top === 200 && kept.long > after.long, say(kept))

  /* ── A web page ── */
  const server = http.createServer((_q, r) => { r.setHeader('content-type', 'text/html'); r.end(PAGE) })
  await new Promise((r) => { server.listen(0, '127.0.0.1', r) })
  flushLayoutStore()
  layoutStore.save({ panels: [{ id: 'page', kind: 'browser', x: 60, y: 60, w: 720, h: 420, z: 1, url: `http://127.0.0.1:${server.address().port}/` }], camera: { x: 0, y: 0, scale: 1 }, selectedId: null, focusedId: null })
  flushLayoutStore(); await reloadWithin(wc); await settle()
  const guest = await waitUntil(() => js(`(() => { const p = document.querySelector('.panel[data-panel-id="page"]'); return p?.getAttribute('data-browser-live') === 'yes' ? Number(p.getAttribute('data-browser-wc')) : null })()`), 20000)
  const page = webContents.fromId(guest)
  await js(`window.__m73Chat(${say(tmpdir())})`)
  await setOne(true); await sleep(800)
  const a = await page.executeJavaScript('window.counts()'); await sleep(1000)
  const b = await page.executeJavaScript('window.counts()')
  ok('one-speed.app.4 a web page open in the covered app goes on: it is seen, its timers run and it draws', b.seen === 'visible' && b.t - a.t >= 8 && b.f - a.f >= 8, say({ seen: b.seen, timers: b.t - a.t, frames: b.f - a.f }))
  ok('one-speed.app.5 and beside it the other panels are still not drawn', await hidden('.panel[data-panel-kind="chat"]') && !(await hidden('.panel[data-panel-id="page"]')))
  await setOne(false)
  server.close()
})
