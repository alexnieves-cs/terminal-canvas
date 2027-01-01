/* Run with: xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-answer-panel.cjs
   (macOS: npm run affected -- scripts/verify-one-answer-panel.cjs)
   M1232. The answer above the prompt bar, in a real window over src/web/one-lead/?scene=answers.
   What a source check cannot see: a question that starts work, a sentence whose source opens
   nothing, an answer that covers what you went to look at, one that is out of date. */
// suite: electron
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const say = (x) => JSON.stringify(x), eq = require('node:util').isDeepStrictEqual
const watchdog = setTimeout(() => { console.log('FAIL  answer.panel.watchdog did not finish in 90s'); app.exit(1) }, 90000)

app.whenReady().then(async () => {
  const page = await openGallery('one-lead')
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  const js = (code) => win.webContents.executeJavaScript(`(async () => {
    const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)], wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = async (f) => { for (let i = 0; i < 160; i++) { const v = f(); if (v) return v; await wait(25) } return null }
    const button = (t) => all('button').find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t)
    const press = async (t) => { const b = await until(() => button(t)); if (!b) throw new Error('no button: ' + t); b.click(); await wait(60) }
    const box = () => $('.z8-prompt textarea')
    const write = async (t) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box()), 'value').set.call(box(), t); box().dispatchEvent(new Event('input', { bubbles: true })); await wait(60) }
    const send = () => all('.z8-prompt button').pop()
    const ready = () => until(() => all('.lead-plan__steps li').length === 3 && /Ada is fixing/.test($('.lead-plan').textContent))
    const answered = () => until(() => $('.answer-panel .answer'))
    const ask = async (t) => { await write(t); box().focus(); send().click(); await answered() }
    const text = (s) => $(s)?.textContent.replace(/\\s+/g, ' ').trim()
    const key = (el, k) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }))
    ${code} })()`, true)
  const open = async (q = '') => { await win.loadURL(page.url(`scene=answers${q}`)); await js('await ready()') }

  await open()
  const typed = await js(`await write('Put a print button there too'); const work = { send: send().textContent, choice: $('.answer-ask') !== null }
    await write('What changed today?'); const q = { send: send().textContent, on: $('.answer-ask [aria-checked="true"], .answer-ask [aria-pressed="true"]')?.textContent }; const plans = leadLog.plans.length
    box().focus(); send().click(); await answered(); return { work, q, left: box().value, focus: document.activeElement === box(), plans: leadLog.plans.length - plans, asked: leadLog.asked.length, says: text('.answer'), cards: all('.answer-card').length }`)
  ok('answer.panel.1 a question is asked and not started as work, at once and with no planner, and the keyboard stays in the bar', typed.work.send === 'Add' && !typed.work.choice && typed.q.send === 'Ask' && typed.q.on === 'Ask the lead' && typed.left === '' && typed.focus && typed.plans === 0 && typed.asked === 0 && /1 task was merged/.test(typed.says) && typed.cards === 2, say(typed))

  // Every way in, on every one of the six, goes to a place or opens what was printed.
  const ways = await js(`const bad = [], went = []
    for (const q of ['What changed today?', 'Why did this fail?', 'What did this cost?', 'Who is stuck?', 'What is waiting for me?', 'Is it safe to accept?']) {
      await ask(q); const n = all('.answer__name, .answer__from > button, .answer-card__way button, .answer-card__parts button').length
      if (n === 0) bad.push(q + ': nothing to press')
      for (const p of all('.answer__say')) if (!p.querySelector('.answer__name, .answer__from > button, .answer__here')) { /* A cost's rows are its sources, and a room you stand in is where to look. */ if (!$('.answer-card__parts button') && !/^(?:Nobody|Nothing) .* in Web app/.test(p.textContent)) bad.push('no source: ' + p.textContent) }
      for (let i = 0; i < n; i++) {
        const el = all('.answer__name, .answer__from > button, .answer-card__way button, .answer-card__parts button')[i], what = (el.getAttribute('aria-label') ?? el.textContent)
        el.click(); await wait(30)
        if ($('.answer__out')) { went.push('printed'); $('.answer__out').querySelector('header button').click(); await wait(30); continue }
        const at = $('.lead').dataset.level; went.push(at); if ($('.answer-aside') === null) bad.push(what + ': went nowhere')
        await press('Web app'); $('.answer-aside button').click(); await answered()
      } }
    return { bad, went: [...new Set(went)].sort(), n: went.length }`)
  ok('answer.panel.2 every sentence has a way to check it, and every one of them goes somewhere', ways.bad.length === 0 && ways.went.join() === 'printed,proof,screen' && ways.n > 15, say(ways))

  const deep = await js(`await ask('What changed today?'); await wait(400); const card = () => $('.answer-card'), at = () => card().dataset.depth, lines = (el) => el.innerText.split(String.fromCharCode(10)).map((l) => l.trim()).filter((l) => l !== ''), got = [at()], len = [], twice = []
    const look = async () => { await wait(700); got.push(at()); len.push(lines(card().querySelector('.zd__stage')).length); for (const c of all('.answer-card')) { const over = lines(c.querySelector('.zd__line')); twice.push(...lines(c.querySelector('.zd__stage')).filter((l) => over.includes(l))) } }
    const marks = () => card().querySelector('.zd__marks'), go = (k) => { marks().focus(); key(marks(), k); return look() }
    await go('End'); await go('Home'); await go('+'); marks().querySelector('[data-mark="full"]').click(); await look(); await go('-'); card().querySelector('.zd__more').click(); await look()
    const kept = []; await press('Close the answer'); await ask('What changed today?'); await wait(100); kept.push(at())
    card().querySelector('.answer-card__way button').click(); await wait(60); await press('Web app'); $('.answer-aside button').click(); await answered(); kept.push(at())
    await ask('Why did this fail?'); await wait(100); const over = lines(card().querySelector('.zd__line')), under = lines(card().querySelector('.zd__stage')); twice.push(...under.filter((l) => over.includes(l)))
    return { got, len, twice, kept }`)
  ok('answer.panel.21 a card is at three depths by key, mark and press, says no line twice, and is as far open when you come back to it or ask again', deep.got.join() === 'short,full,line,short,full,short,full' && deep.twice.length === 0 && deep.len[1] === 0 && deep.len[0] > deep.len[2] && deep.kept.join() === 'full,full', say(deep))
  const lost = await js(`button('Read what it printed: npm test').focus(); await press('Read what it printed: npm test'); await until(() => $('.answer__out pre')); const m = $('.answer-card .zd__marks'); m.focus(); key(m, 'Home'); await wait(700); $('.answer__out').focus(); key($('.answer__out'), 'Escape'); await wait(60)
    const on = document.activeElement.className; key(document.activeElement, 'Escape'); await wait(60); return { on, gone: $('.answer-panel') === null }`)
  ok('answer.panel.22 Escape still closes the answer after the button that opened what was printed is gone', lost.on === 'answer' && lost.gone, say(lost))

  const out = await js(`await ask('Why did this fail?'); key($('.answer-card .zd__marks'), 'End'); await wait(700); key($('.answer-card .zd__marks'), 'ArrowLeft'); await wait(700); await press('Read what it printed: npm test'); await until(() => $('.answer__out pre')); const pre = $('.answer__out pre'), end = Math.abs(pre.scrollTop + pre.clientHeight - pre.scrollHeight) < 2, on = document.activeElement.className
    await wait(500) /* It slides in: where it stops is what counts. */; const seen = $('.answer__out').getBoundingClientRect().bottom <= $('.answer-panel__body').getBoundingClientRect().bottom + 1; const t = pre.textContent
    key($('.answer__out'), 'Escape'); await wait(60); return { t, end, on, seen, exit: true, closed: $('.answer__out') === null, still: $('.answer-panel') !== null }`)
  ok('answer.panel.3 what the run printed opens here, at its end and with no token in it, and Escape closes that and not the answer', /AssertionError/.test(out.t) && !/ghp_/.test(out.t) && out.end && out.seen && out.on === 'answer__out' && out.closed && out.still, say(out))

  const aside = await js(`await ask('What is waiting for me?'); $('.answer__name').click(); await wait(80); const a = { level: $('.lead').dataset.level, panel: $('.answer-panel') !== null, back: text('.answer-aside button') }
    const looks = leadLog.refreshed.length; $('.answer-aside button').click(); await answered(); await wait(60); const again = text('.answer'), on = document.activeElement.className, read = leadLog.refreshed.length - looks; box().focus(); key(box(), 'Escape'); await wait(60); return { a, again, on, read, gone: $('.answer-panel') === null && $('.answer-aside') === null }`)
  ok('answer.panel.4 looking at a source puts the answer aside, one press brings it back with the keyboard on it and its folder read again, and Escape in the bar closes it', aside.a.level === 'proof' && !aside.a.panel && aside.a.back === 'Back to “What is waiting for me?”' && /waits for your answer/.test(aside.again) && aside.on === 'answer-panel' && aside.read > 0 && aside.gone, say(aside))

  const live = await js(`await press('Web app'); await ask('What is waiting for me?'); const before = text('.answer')
    await leadPlay((room, tell) => { const n = room.plan.findIndex((w) => room.handovers.find((h) => h.itemId === w.itemId)?.events.some((e) => e.kind === 'read') && !room.handovers.find((h) => h.itemId === w.itemId)?.events.some((e) => e.kind === 'accepted')); return tell(room, n, { kind: 'sent-back', by: 'you', words: 'Say it shorter' }) })
    await until(() => /Nothing in Web app|Nothing/.test(text('.answer'))); return { before, after: text('.answer') }`)
  ok('answer.panel.5 an open answer follows the record', /waits for your answer/.test(live.before) && /Nothing.*is waiting for you/.test(live.after), say(live))

  await open()
  const kept = await js(`await ask('What is waiting for me?'); await press('Keep it in Web app'); const on = button('Kept in Web app')?.getAttribute('aria-pressed'), row = text('.answer-kept li'); await press('Close the answer')
    const stored = Object.keys(localStorage).filter((k) => k.startsWith('tc-answers:')).map((k) => localStorage.getItem(k)).join()
    $('.answer-kept__row button').click(); await until(() => $('.answer-kept .answer')); const says = text('.answer-kept .answer'); $('.answer-kept .answer__name').click(); await wait(60); const at = $('.lead').dataset.level; await press('Web app'); return { on, row, says, at, stored }`)
  const later = await js(`await press('Take “What is waiting for me?” off this room'); return { left: $('.answer-kept') !== null, focus: document.activeElement.tagName, stored: Object.keys(localStorage).filter((k) => k.startsWith('tc-answers:')).map((k) => JSON.parse(localStorage.getItem(k)).kept.length) }`)
  ok('answer.panel.6 one kept in the room is answered again from the record, its names go where they say, and it can be taken off', kept.on === 'true' && /What is waiting for me\?/.test(kept.row) && /waits for your answer/.test(kept.says) && kept.at === 'proof' && !/waits for your/.test(kept.stored) && !later.left && later.stored.join() === '0' && later.focus !== 'BODY', say({ kept, later }))

  const judge = await js(`await write('Should I be worried about the export?'); send().click(); const slow = await until(() => $('.answer__thinking')); const busy = $('.answer-panel__body').getAttribute('aria-busy'); await answered(); return { slow: slow !== null, busy, says: text('.answer'), told: text('.answer-heard'), q: leadLog.asked[0], paid: Object.keys(localStorage).filter((k) => k.startsWith('tc-answers:')).map((k) => JSON.parse(localStorage.getItem(k)).spent) }`)
  const has = (id, words) => words.test(judge.q.facts.find((f) => f.id === id)?.line ?? '')
  ok('answer.panel.7 one that needs judgment says it is thinking, then says when it was written and what would tell more, and its cost is kept', judge.slow && judge.busy === 'true' && /The lead wrote this just now/.test(judge.says) && /What would tell you:/.test(judge.says) && judge.q.facts.length > 0 && has('c1', /missing: .*No second agent has tried/) && has('c8', /\$3\.97/) && has('c5', /Ada.*working/) && has('c6', /Bram.*idle/) && eq(judge.q.facts[0].ran, { passed: [], failed: ['npm test'] }) && judge.told.startsWith('The Export button came back broken') && judge.q.facts.every((f) => typeof f.line === 'string' && f.line.length <= 600) && judge.paid[0] === 0.02, say(judge))
  await open('&mute')
  const mute = await js(`await write('Should I be worried about the export?'); send().click(); await until(() => $('.answer__refused')); return { says: text('.answer__refused'), again: button('Ask again') !== undefined, role: $('.answer__refused').getAttribute('role') }`)
  ok('answer.panel.8 when the planner cannot answer it says why, and can be asked again', /Claude Code was not found/.test(mute.says) && mute.again && mute.role === 'alert', say(mute))

  const other = await js(`await press('Close the answer'); await write('What is waiting for me?'); button('Add it as work').click(); await wait(60); const n = leadLog.plans.length; const label = send().textContent; await write('Why did this fail?'); const again = send().textContent; await write('What is waiting for me?'); button('Add it as work').click(); await wait(60); send().click(); await until(() => leadLog.plans.length > n); const made = leadLog.plans.length - n, panel = $('.answer-panel') !== null
    await press('A screen'); await write('Is it safe to accept?'); const screen = send().textContent; send().click(); await until(() => leadLog.sent.length > 0); return { label, again, made, panel, screen, sent: leadLog.sent }`)
  ok('answer.panel.9 a question can be made work instead, and on a screen it goes to that agent unless you say otherwise', other.label === 'Add' && other.again === 'Ask' && other.made === 1 && !other.panel && other.screen === 'Send' && other.sent[0] === 'Is it safe to accept?', say(other))

  await open()
  const sheet = await js(`await press('What the lead has been doing'); const chips = all('.answer-starters button').map((b) => b.textContent); all('.answer-starters button')[0].click(); await answered(); return { chips, sheet: $('.lead-sheet') !== null, h: text('.answer-panel h2'), focus: document.activeElement === box() }`)
  ok('answer.panel.10 the lead offers what there is to ask, and answers it', sheet.chips.length === 5 && sheet.h === sheet.chips[0] && !sheet.sheet && sheet.focus, say(sheet))

  await open()
  win.webContents.focus()
  const names = await js(`const marks = () => all('.z8-prompt__marks mark').map((m) => m.dataset.kind + ':' + m.textContent), at = async (word) => { const i = box().value.indexOf(word) + 1; box().focus(); await wait(40); box().setSelectionRange(i, i); await wait(80); await until(() => $('.z8-prompt__open')) }
    await write('Ask Ada to put an Export button on the recipes page in Web app, see src/export/csv.ts'); const seen = marks(); await write('It is like Next.js'); const tool = marks()
    await write('Look at src/export/csv.ts and Bram'); await at('csv.ts'); const offers = text('.z8-prompt__open'); $('.z8-prompt__open')?.click(); await wait(60); await at('Bram'); $('.z8-prompt__open')?.click(); await wait(60)
    const words = box().value, level = $('.lead').dataset.level; await press('Web app'); await write('Read missing.ts'); await at('missing'); $('.z8-prompt__open').click(); await until(() => $('.lead__now[data-trouble]')); return { seen, tool, offers, opened: leadLog.opened, words, level, trouble: text('.lead__now span') }`)
  ok('answer.panel.13 a name or a file is tinted as it is typed and can be opened, and the words stay', names.seen.join() === 'agent:Ada,work:put an Export button on the recipes page,room:Web app,file:src/export/csv.ts' && names.tool.length === 0 && /^Open src\/export\/csv.ts, a file/.test(names.offers) && names.opened[0] === '/Users/me/code/recipes/src/export/csv.ts' && names.words === 'Look at src/export/csv.ts and Bram' && names.level === 'screen' && names.trouble === 'There is no file there', say(names))

  await open()
  const more = await js(`await ask('What changed today?'); await wait(60); const heard = text('.answer-heard'), marks = all('.answer-card').map((c) => c.dataset.state).join(); await write('Then print it too'); await press('Add a task from this'); const both = box().value, does = send().textContent
    const r = await leadSay('What did this cost?'), none = await leadSay(' '); return { heard, marks, both, does, r, none, live: all('.answer-panel [aria-live]').length }`)
  ok('answer.panel.15 what is heard is the sentences and no more, what was half written is kept, and the lead answers without a bar', /^1 task was merged/.test(more.heard) && !/Open the proof|lines added/.test(more.heard) && more.live === 0 && more.marks === 'done,need' && /What changed today\?[^]*Then print it too/.test(more.both) && more.does === 'Add' && more.r.kind === 'answer' && /\$3\.97|\$3\.99/.test(more.r.said) && more.r.cards.length === 1 && more.none.kind === 'refused', say(more))

  await open()

  // Its own workspace storage is cleared: what was told is told once ever.
  await js(`localStorage.clear(); return 1`); await open()
  const spoke = await js(`const line = () => text('.lead__now[data-spoken] > span'), told = () => Object.keys(localStorage).filter((k) => k.startsWith('tc-answers:')).flatMap((k) => JSON.parse(localStorage.getItem(k)).told)
    const first = await until(line), lines = all('.lead__now').length; await write('Put'); const typing = line(); await write(''); const back = await until(line); await ask('What changed today?'); const under = line(); $('.answer__name').click(); await wait(60); await press('Web app'); const beside = await until(line); await press('Close the answer'); await press('Show me'); await wait(60); const at = $('.lead').dataset.level, gone = line(); await press('Web app'); return { first, lines, typing, under, beside, back, at, gone, after: line(), told: told().length }`)
  ok('answer.panel.14 the lead says first what waits for you, one line, not while you write, and not again once you went to look', /waits for your answer/.test(spoke.first) && spoke.lines === 1 && !spoke.typing && !spoke.under && spoke.beside === spoke.first && spoke.back === spoke.first && spoke.at === 'proof' && !spoke.gone && !spoke.after && spoke.told === 1, say(spoke))
  await js(`localStorage.clear(); return 1`); await open()
  const away = await js(`const line = () => text('.lead__now[data-spoken] > span'), first = await until(line); await press('Not now'); const gone = line(), focus = document.activeElement === box(), told = Object.keys(localStorage).filter((k) => k.startsWith('tc-answers:')).flatMap((k) => JSON.parse(localStorage.getItem(k)).told).length; await press('A screen'); await press('Web app'); return { first, gone, focus, told, after: line() }`)
  ok('answer.panel.16 Not now puts the line away for good, and the keyboard back in the bar', /waits for your answer/.test(away.first) && !away.gone && away.focus && away.told === 1 && !away.after, say(away))
  const choice = await js(`await write('What is waiting for me?'); button('Add it as work').click(); await wait(60); const chosen = send().textContent; await write(''); await write('What did this cost?'); const next = send().textContent
    const said = () => $('.answer-heard span'); await ask('What changed today?'); await until(said); const one = said(); await ask('What changed today?'); await until(() => said() !== one); return { chosen, next, again: said() !== one && said()?.textContent === one.textContent }`)
  ok('answer.panel.17 what you chose goes with the sentence, and the same question asked twice is heard twice', choice.chosen === 'Add' && choice.next === 'Ask' && choice.again, say(choice))

  win.setContentSize(720, 520)
  await new Promise((r) => setTimeout(r, 200))
  const small = await js(`await ask('What did this cost?'); await wait(700); const p = $('.answer-panel').getBoundingClientRect(), b = $('.z8-prompt').getBoundingClientRect(); return { top: p.top, bottom: p.bottom, bar: b.top, wide: document.documentElement.scrollWidth <= innerWidth && $('.answer-panel__body').scrollWidth <= $('.answer-panel__body').clientWidth }`)
  ok('answer.panel.11 in a small window it stays on the screen, above the bar', small.top >= 0 && small.bottom <= small.bar && small.wide, say(small))
  ok('answer.panel.12 nothing went wrong on the way', errors.length === 0, say(errors))

  clearTimeout(watchdog)
  page.close()
  const bad = results.filter((r) => !r.pass).length
  console.log(`\n${results.length - bad}/${results.length} passed`)
  app.exit(bad === 0 ? 0 : 1)
}).catch((e) => { console.log('FAIL  answer.panel.crash', e); app.exit(1) })
