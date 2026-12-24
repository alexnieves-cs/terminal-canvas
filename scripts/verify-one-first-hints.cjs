/* Run with: xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-first-hints.cjs
   (macOS: npm run affected -- scripts/verify-one-first-hints.cjs)
   M1293. A whole first room, from the sentence to Accept, in the real window over scripted agents (src/web/try,
   `?first`): what is said, beside what, once, and gone when it is done. */
// suite: electron
'use strict'
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs'), { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const say = (x) => JSON.stringify(x)
const watchdog = setTimeout(() => { console.log('FAIL  first-hints.watchdog did not finish in 300s'); app.exit(1) }, 300000)

app.whenReady().then(async () => {
  const page = await openGallery('try')
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true, partition: 'first-hints' } })
  win.showInactive()
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  const js = (code) => win.webContents.executeJavaScript(`(async () => {
    const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], rest = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = async (f, n = 400) => { for (let i = 0; i < n; i++) { const v = f(); if (v) return v; await rest(50) } return null }
    const press = (t, from = '.one') => { const b = all(from + ' button').find((x) => t.test(x.textContent.trim()) && !x.disabled && x.ariaDisabled !== 'true' && x.closest('[inert]') === null && x.checkVisibility()); b?.click(); return b?.textContent.trim() }
    const hint = () => { const p = all('.one-hint'); if (p.length === 0) return null; const r = p[0].getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { n: p.length, words: p[0].textContent, at: p[0].parentElement.className, seen: p[0].contains(top), w: Math.round(r.width) } }
    ${code} })()`, true)
  const shot = async (name) => { const dir = process.env.TC_HINT_SHOTS; if (dir) { await new Promise((r) => setTimeout(r, 500)); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()) } }

  await win.loadURL(page.url('first&pace=0.35'))
  // What it takes to get a plan: one of the two sentences on the page, sent.
  const begin = (n) => `await until(() => $('.tc-try button') && $('.one .z8-prompt textarea') && $('.one-first')); all('.tc-try button')[${n}].click(); await rest(100); const goal = $('.one .z8-prompt textarea').value; const had = localStorage.getItem('tc-first-steps'); all('.one .z8-prompt button').at(-1).click(); await until(() => hint()?.seen);`
  const began = await js(`${begin(0)} return { goal, had, hint: hint(), start: !!$('.lead-plan__acts') }`)
  await shot('plan')
  ok('first-hints.1 the first plan says that nothing is built until you press Start, beside Start', began.had === null && began.hint?.n === 1 && /Nothing is built until you press Start/.test(began.hint.words) && /lead-plan__acts/.test(began.hint.at) && began.hint.seen, say(began))

  const back = await js(`press(/^Floor$/, '.one-bar__path'); await until(() => $('.one-layer[data-here] .one-floor__card')); await rest(500); const out = { hint: hint(), said: JSON.parse(localStorage.getItem('tc-first-steps')).said }; $('.one-layer[data-here] .one-floor__card').click(); await until(() => hint()?.seen); return { out, hint: hint() }`)
  ok('first-hints.9 stepping out to the floor and back is not the end of a line', back.out.hint === null && back.out.said.length === 0 && /Nothing is built/.test(back.hint?.words), say(back))

  // Every line that stood there is kept, with what it stood in.
  await js(`press(/^Start/); window.lines = []; window.shotAt = null
    const know = () => { const h = hint(); if (h && window.lines.at(-1)?.words !== h.words) window.lines.push({ ...h, at: h.at, asked: all('.room__brought .z8-brought').length }) }
    window.watching = setInterval(know, 60); return true`)
  const seen = new Set()
  for (let i = 0; i < 500; i++) {
    const now = await js(`return { h: hint(), done: all('[data-proof-of]').length > 0 }`)
    if (now.h && !seen.has(now.h.words)) { seen.add(now.h.words); await new Promise((r) => setTimeout(r, 350)); await shot(`room-${seen.size}`) }
    if (now.done) break
    await new Promise((r) => setTimeout(r, 60))
  }
  const lines = await js(`clearInterval(window.watching); return { lines: window.lines, left: hint(), stored: JSON.parse(localStorage.getItem('tc-first-steps')) }`)
  const words = lines.lines.map((l) => l.words)
  ok('first-hints.2 an agent that breaks and the work going back are each said in one line, by name', ['did not build this. Its job is to break it', 'broke it, so it went back to'].every((w) => words.some((x) => x.includes(w))) && lines.lines.every((l) => l.n === 1), say(lines))
  ok('first-hints.3 each is said once: a second go at breaking it is not explained again', new Set(words.map((w) => w.replace(/^\w+/, ''))).size === words.length && !words.some((w) => /Nothing is built/.test(w)), say(words))

  const proof = await js(`await until(() => press(/proof|Look/, '.room__brought')); await until(() => $('.proof .z8-sheet__acts')); await until(() => hint()?.seen); return { hint: hint(), buttons: all('.proof .z8-sheet__acts button').map((b) => b.textContent) }`)
  await shot('proof')
  ok('first-hints.4 the first proof says that the change is not in your project yet, over Accept', proof.hint?.n === 1 && /This change is not in your project yet/.test(proof.hint.words) && /z8-sheet__acts/.test(proof.hint.at) && proof.hint.seen, say(proof))

  const last = await js(`press(/^Accept/, '.proof'); await until(() => $('[data-proof-confirm]:not(:disabled)')); await rest(1200); $('[data-proof-confirm]').click(); await until(() => localStorage.getItem('tc-first-steps') === 'null'); await rest(300); return { hint: hint(), stored: localStorage.getItem('tc-first-steps'), standing: $('.proof__standing')?.textContent, foot: $('.proof .z8-sheet__acts')?.textContent }`)
  ok('first-hints.5 after the first Accept there is nothing more to say, and it is remembered', last.stored === 'null' && last.hint === null && /Accepted/.test(last.standing ?? ''), say(last))

  // Other rooms are here and that one is not (thrown away, or in another workspace), and what is stored in no shape at all.
  await js(`localStorage.clear(); return true`)
  await win.loadURL(page.url('pace=0.35'))
  const old = await js(`await until(() => $('.one-floor__card')); await until(() => localStorage.getItem('tc-first-steps') !== null, 60); $('.one-floor__card').click(); await until(() => $('.one-layer[data-here] .lead-plan')); await rest(600); const at = localStorage.getItem('tc-first-steps'); localStorage.setItem('tc-first-steps', '{"roomId":"gone","said":["plan"]}'); return { stored: at, hint: hint() }`)
  ok('first-hints.10 somebody whose rooms are already here is told nothing', old.stored === 'null' && old.hint === null, say(old))
  await win.loadURL(page.url('pace=0.35'))
  const gone = await js(`await until(() => $('.one-floor__card')); await rest(600); const kept = localStorage.getItem('tc-first-steps'); localStorage.setItem('tc-first-steps', '{"roomId":3'); return { card: $('.one-first') !== null, hint: hint(), kept, empty: $('.one-floor__empty') !== null }`)
  await win.loadURL(page.url('first&pace=0.35'))
  gone.broken = await js(`await until(() => $('.one .z8-prompt textarea')); await rest(400); localStorage.clear(); return { drawn: $('.one-floor__empty') !== null, hint: hint() }`)
  ok('first-hints.6 a first room that is not there, or a note about it that cannot be read, says nothing and breaks nothing', gone.hint === null && !gone.card && !gone.empty && /"said":\["plan"\]/.test(gone.kept) && gone.broken.hint === null && gone.broken.drawn, say(gone))

  await win.loadURL(page.url('first&pace=0.35'))
  win.setContentSize(1024, 640)
  const asked = await js(`${begin(1)} press(/^Start/); await until(() => /waits until you answer/.test(hint()?.words)); await until(() => hint()?.seen); await rest(400); const b = $('.room__brought').getBoundingClientRect(), h = $('.one-hint').getBoundingClientRect(); return { ...hint(), no: (() => { const n = all('.room__brought button').find((x) => /^Do not allow$/.test(x.textContent.trim())); const r = n?.getBoundingClientRect(); return !!r && n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })(), bar: (() => { const f = $('.one .z8-prompt textarea'); const r = f?.getBoundingClientRect(); return !!r && f.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) })(), under: h.top >= b.bottom - 1 && h.bottom < $('.room__talk h2').getBoundingClientRect().top }`)
  await shot('ask')
  win.setContentSize(1280, 800)
  const answered = await js(`press(/^Allow once$/); await until(() => !/waits until/.test(hint()?.words)); return { hint: hint(), said: JSON.parse(localStorage.getItem('tc-first-steps')).said }`)
  ok('first-hints.8 the first permission says that the agent waits and how to be asked less, under the question, and goes with your answer', asked?.n === 1 && /choose “Ask if risky”/.test(asked.words) && /room__talk/.test(asked.at) && asked.under && asked.seen && asked.no && asked.bar && answered.said.includes('ask'), say({ asked, answered }))
  const left = await js(`await until(() => /Its job is to break it/.test(hint()?.words)); press(/^Floor$/, '.one-bar__path'); await until(() => JSON.parse(localStorage.getItem('tc-first-steps')).said.includes('break')); return { floor: $('.one-layer[data-here] .one-floor__card') !== null, said: JSON.parse(localStorage.getItem('tc-first-steps')).said }`)
  ok('first-hints.11 a line whose thing ends while you look elsewhere has been said', left.floor && left.said.includes('break'), say(left))
  ok('first-hints.7 no error on the page', errors.length === 0, errors.slice(0, 3).join('\n'))

  clearTimeout(watchdog)
  page.close()
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  app.exit(failed.length ? 1 : 0)
}).catch((e) => { console.log(`verify-one-first-hints threw: ${e.stack}`); app.exit(1) })
