// suite: electron
/* M1223. What agents say to each other in a room (src/renderer/one/room/Between.tsx, src/renderer/one/room/view.ts), at two
   depths. Silent when wrong: a line that leaves something out and does not say so, a feed that stops following. */
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { buildDepthPage } = require('./lib/one-depth-page.cjs')
const say = (x) => JSON.stringify(x)
app.on('window-all-closed', () => {})
setTimeout(() => { console.log('FAIL  room.watchdog did not finish in 60s'); app.exit(1) }, 60_000).unref()

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { backgroundThrottling: false } })
  await win.loadFile(buildDepthPage('one-depth-room'))
  win.showInactive()
  const run = (code) => win.webContents.executeJavaScript(`(async () => { const $ = (q) => document.querySelector(q), all = (q) => [...document.querySelectorAll(q)], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), f = $('.room__feed'), gap = () => Math.round(f.scrollHeight - f.scrollTop - f.clientHeight); const rest = async () => { await sleep(120); for (let i = 0; i < 90 && $('[data-moving]') !== null; i += 1) await sleep(50); await sleep(60) }; const mark = async (id, d) => { $('[data-depth-of="' + id + '"] [data-mark="' + d + '"]').click(); await rest() }; ${code} })()`)
  await run('await sleep(400)')
  const first = await run(`return { cards: all('[data-depth]').map((c) => [c.dataset.depthOf, c.dataset.depth]), plain: all('.room__feed > ol > li').filter((l) => l.querySelector('[data-depth]') === null).length, said: f.innerText, gap: gap(), names: new Set(all('.zd__marks').map((m) => m.getAttribute('aria-label'))).size }`)
  ok('room.start.1 only a line that leaves something out can be opened, and it starts as it was', say(first.cards) === say(['14', '16', '18', '20', '22'].map((i) => [`r/w/${i}`, 'line'])) && first.plain === 13 && first.names === 5 && first.said.includes('Made it.') && !first.said.includes('verdict') && !first.said.includes('THE END') && first.said.includes('And 2 more.') && first.gap <= 1, say(first))
  const breaks = `all('.room__feed > ol > li').filter((l) => l.textContent.includes('Breaks a rule you made')).length`
  const before = await run(`return ${breaks}`)
  const top = await run(`const c = $('[data-depth-of="r/w/16"]'); c.scrollIntoView({ block: 'start' }); await sleep(80); const was = c.getBoundingClientRect().top; await mark('r/w/16', 'full'); return [was, c.getBoundingClientRect().top]`)
  const open = await run(`const c = $('[data-depth-of="r/w/16"]'), n = all('.room__found > li'); return { end: c.textContent.includes('THE END OF IT.'), all: c.textContent.includes('The heading is missing.'), code: c.querySelector('pre')?.textContent, n: n.length, side: n.every((l) => l.getBoundingClientRect().width > 200), inner: [...c.querySelectorAll('.room__found ol > li')].map((l) => Math.round(l.getBoundingClientRect().height)), breaks: ${breaks}, out: f.scrollWidth <= f.clientWidth }`)
  ok('room.full.1 opened, it is all they found in their own words, laid out as words', open.end && open.all && open.code?.includes('lock.take') && open.n === 3 && open.side && open.inner.length === 2 && open.inner.every((h) => h < 40) && open.out, say(open))
  ok('room.full.2 a broken rule is said at every depth, and what was opened did not move', before === 1 && open.breaks === 1 && Math.abs(top[0] - top[1]) <= 2, say([before, open.breaks, top]))
  const up = await run(`const was = f.scrollTop; more('Something new'); await sleep(200); return [was, f.scrollTop, gap()]`)
  ok('room.feed.1 reading what was opened, a new line does not pull you away', up[0] === up[1] && up[2] > 40, say(up))
  const back = await run(`await mark('r/w/16', 'line'); f.scrollTop = 1e6; await sleep(100); more('Newer'); await sleep(200); return [gap(), f.innerText.includes('Newer')]`)
  ok('room.feed.2 back at the end, it follows the newest again', back[0] <= 1 && back[1], say(back))
  const kept = await run(`const has = []; for (const i of ['14', '16', '20', '22']) { const id = 'r/w/' + i; await mark(id, 'full'); has.push($('[data-depth-of="' + id + '"]').innerText); await mark(id, 'line') } return has`)
  ok('room.full.3 words as long as the room keeps say there may be more, and others do not', kept[0].includes('as much as the room keeps') && !kept[1].includes('room keeps'), say(kept[0].slice(-120)))
  ok('room.full.4 what somebody added to "I could not break it" and to "I would keep it" is there', kept[2].includes('One is slow.') && kept[2].includes('I could not break it') && kept[3].includes('Short and clear.'), say(kept.slice(2)))
  const less = await run(`await mark('r/w/16', 'full'); f.scrollTop = 1e6; await sleep(100); document.documentElement.style.setProperty('--tall', '480px'); await sleep(200); more('After it got smaller'); await sleep(200); const g = gap(); document.documentElement.style.removeProperty('--tall'); await mark('r/w/16', 'line'); return g`)
  ok('room.feed.4 a room that gets smaller goes on following, also with something open further up', less <= 1, say(less))
  const near = await run(`f.scrollTop = 1e6; await sleep(80); $('[data-depth-of="r/w/18"] [data-mark="full"]').click(); await sleep(60); more('While it opens'); await rest(); const c = $('[data-depth-of="r/w/18"]').getBoundingClientRect(), b = f.getBoundingClientRect(); return { depth: $('[data-depth-of="r/w/18"]').dataset.depth, seen: c.bottom > b.top && c.top < b.bottom }`)
  ok('room.feed.3 a new line while one opens does not stop it or take it away', near.depth === 'full' && near.seen, say(near))
  const bad = results.filter((r) => !r.pass).length
  console.log(`${results.length - bad}/${results.length} passed`)
  app.exit(bad === 0 ? 0 : 1)
}).catch((e) => { console.log(`FAIL  room.crash ${e?.stack ?? e}`); app.exit(1) })
