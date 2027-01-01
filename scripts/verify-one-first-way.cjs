/* Run with: xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-first-way.cjs
   (macOS: npm run affected -- scripts/verify-one-first-way.cjs)
   M1291. The first card on the real floor, over src/web/one-first/: who sees it,
   what it says for each kind of computer, and what one press does. */
// suite: electron
'use strict'
const { app, BrowserWindow } = require('electron')
const { execFileSync } = require('node:child_process')
const { join } = require('node:path')
const fs = require('node:fs'), os = require('node:os')
const { buildSync } = require('esbuild')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const ROOT = join(__dirname, '..')
const say = (x) => JSON.stringify(x)
const watchdog = setTimeout(() => { console.log('FAIL  first-way.watchdog did not finish in 120s'); app.exit(1) }, 120000)
const load = (from, name) => { const out = join(ROOT, 'out/verify', name); buildSync({ entryPoints: [join(ROOT, from)], outfile: out, bundle: true, platform: 'node', format: 'cjs', logLevel: 'silent', alias: { '@shared': join(ROOT, 'src/shared') } }); return require(out) }

app.whenReady().then(async () => {
  const page = await openGallery('one-first')
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  const js = (code) => win.webContents.executeJavaScript(`(async () => {
    const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)]
    const until = async (f) => { for (let i = 0; i < 120; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 25)) } return null }
    const button = (t) => all('.one-first button').find((b) => b.textContent.trim() === t)
    const rest = (ms) => new Promise((r) => setTimeout(r, ms))
    const card = () => ({ title: $('.one-first h1')?.textContent, line: $('.one-first__line')?.textContent, note: $('.one-first__note')?.textContent, cost: $('.one-first__cost')?.textContent, buttons: all('.one-first__do button').map((b) => b.textContent.trim()) })
    const settled = () => until(() => $('.one-first') && firstLog.reports.length > 0 && !/^Looking/.test($('.one-first__note').textContent))
    ${code} })()`, true)
  const open = (q) => win.loadURL(page.url(q))
  const shot = async (name) => { const dir = process.env.TC_HINT_SHOTS; if (dir) { await new Promise((r) => setTimeout(r, 500)); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()) } }

  await open('have=ready')
  const ready = await js(`await settled(); await rest(300); return { ...card(), agents: firstLog.plans.length + firstLog.prepared.length, floor: getComputedStyle($('.one-floor__empty')).visibility, sees: $('.one-first').getBoundingClientRect().bottom < $('.z8-prompt').getBoundingClientRect().top, img: $('.one-first img').naturalWidth }`)
  ok('first-way.1 a new person sees one thing to do, the floor does not talk over it, and nothing has started', ready.title === 'Make your first change.' && ready.buttons[0] === 'Ask for it' && ready.agents === 0 && ready.floor === 'hidden' && ready.sees && ready.img > 0 && /Claude Code 2\.1\.357 is here and signed in/.test(ready.note) && /^Asking uses a little of your Claude plan or key.*Nothing is built until you say yes to a plan\.$/.test(ready.cost), say(ready))

  const { SKYLINE_FILES } = load('src/main/practice-repo.ts', 'first-way-repo.cjs'), { SKYLINE_BEFORE } = load('src/renderer/one/first/skyline-before.ts', 'first-way-before.cjs')
  const tmp = fs.mkdtempSync(join(os.tmpdir(), 'tc-first-way-'))
  fs.writeFileSync(join(tmp, 'skyline.sh'), SKYLINE_FILES['skyline.sh'])
  const drawn = execFileSync('/bin/sh', ['skyline.sh', 'Ada Byron'], { cwd: tmp, encoding: 'utf8' }).trim()
  fs.rmSync(tmp, { recursive: true, force: true })
  ok('first-way.2 the picture on the card is what the project really draws before the change', drawn === SKYLINE_BEFORE && drawn.length > 1000)

  const went = await js(`const b = button('Ask for it'); b.click(); b.click(); await until(() => firstLog.places.length > 0); await until(() => $('.lead-plan__tasks li'))
    return { prepared: firstLog.prepared, plans: firstLog.plans, places: firstLog.places, card: $('.one-first') !== null, had: localStorage.getItem('tc-first-room'), tasks: all('.lead-plan__tasks li').length, steps: all('.lead-plan__steps li').length }`)
  ok('first-way.3 one press makes one project and one room, asks the lead for a plan there and takes you to it; the plan waits for you', went.prepared.length === 1 && went.prepared[0] === 'skyline' && went.plans.length === 1 && went.plans[0].goal === 'Write the name under the skyline' && went.plans[0].cwd.endsWith('/skyline') && went.places.length === 1 && went.places[0].level === 'room' && !went.card && went.had !== null && went.tasks > 0 && went.steps === 0, say(went))

  await open('have=missing')
  const missing = await js(`await until(() => $('.one-first__line')); const first = { ...card(), prepared: firstLog.prepared.length }; firstLog.have = 'ready'; window.dispatchEvent(new Event('focus')); await until(() => button('Ask for it')); return { first, then: card(), reports: firstLog.reports }`)
  ok('first-way.4 without Claude Code it is one line to paste that installs it and signs in, with no start to press; coming back from Terminal looks again by itself', missing.first.line === 'curl -fsSL https://claude.ai/install.sh | bash && ~/.local/bin/claude auth login' && !missing.first.buttons.includes('Ask for it') && missing.first.buttons.includes('Use my own project') && missing.then.buttons[0] === 'Ask for it' && missing.reports.length === 2 && missing.reports[1] === true, say(missing))

  await open('have=signed-out')
  const signed = await js(`await until(() => $('.one-first__line')); const first = card(); button('I am signed in').click(); await until(() => button('Ask for it')); return { first, then: card() }`)
  ok('first-way.5 no sign-in found is a guess: it gives the line, and a way past for somebody who is signed in', signed.first.line === '~/.local/bin/claude auth login' && signed.then.buttons[0] === 'Ask for it', say(signed))

  await open('have=missing')
  const practice = await js(`await until(() => button('See a practice room')); button('See a practice room').click(); await rest(50); return { opened: firstLog.practice, prepared: firstLog.prepared.length }`)
  await open('have=ready')
  practice.ready = await js(`await settled(); return button('See a practice room') === undefined`)
  ok('first-way.16 with nothing to work with yet the card offers a practice room, by that name; with an agent here it offers the real thing', practice.opened === 1 && practice.prepared === 0 && practice.ready, say(practice))

  await open('have=codex')
  const codex = await js(`await until(() => $('.one-first__line')); return $('.one-first__words p').textContent`)
  await open('have=silent')
  const silent = await js(`await settled(); return card()`)
  await open('have=slow')
  const slow = await js(`await until(() => $('.one-first')); await rest(200); button('Ask for it').click(); await rest(200); return { ...card(), prepared: firstLog.prepared.length }`)
  ok('first-way.6 another agent on this computer is named, a computer that does not answer is never called empty, and nothing starts while it is still looking', /You have Codex/.test(codex) && silent.buttons[0] === 'Ask for it' && /did not say/.test(silent.note) && /^Looking/.test(slow.note) && slow.prepared === 0, say({ codex, silent, slow }))

  await open('have=ready&git=none')
  const refused = await js(`await settled(); button('Ask for it').click(); await until(() => $('.one-first__trouble').textContent !== ''); const t = $('.one-first__trouble').textContent; firstLog.git = 'yes'; button('Ask for it').click(); await until(() => firstLog.places.length > 0); return { t, places: firstLog.places.length }`)
  ok('first-way.7 a project that could not be made is said on the card, and pressing again works', /git was not found/.test(refused.t) && refused.places === 1, say(refused))

  await open('have=ready')
  const own = await js(`await settled(); button('Use my own project').click(); await rest(100); return { on: document.activeElement === $('.z8-prompt textarea'), note: card().note, cost: card().cost, prepared: firstLog.prepared.length }`)
  ok('first-way.8 your own project is one press: the keyboard is in the bar, and the card says when it asks for the folder, that your files are safe, and still what asking uses', own.on && /which folder/.test(own.note) && /your files stay as they are until you accept/.test(own.note) && /^Asking uses/.test(own.cost) && own.prepared === 0, say(own))

  const absent = []
  for (const q of ['panels=1', 'tasks=1', 'rooms=1', 'rooms=late']) { await open(`have=ready&${q}`); absent.push(await js(`await until(() => $('.z8-prompt')); await rest(300); return { card: $('.one-first') !== null, asked: firstLog.reports.length }`)) }
  await js(`localStorage.setItem('tc-first-room', '1')`)
  await open('have=ready&keep=1')
  absent.push(await js(`await until(() => $('.z8-prompt')); await rest(300); return { card: $('.one-first') !== null, asked: firstLog.reports.length }`))
  ok('first-way.9 somebody with panels, with tasks, with a room, with rooms not read yet, or with a first room behind them never sees it, and their computer is not looked through', absent.every((a) => !a.card && a.asked === 0), say(absent))

  await open('have=ready')
  const away = await js(`await settled(); $('[aria-label="Not now"]').click(); await rest(100); return { card: $('.one-first') !== null, on: document.activeElement === $('.z8-prompt textarea'), floor: getComputedStyle($('.one-floor__empty')).visibility }`)
  await open('have=ready&keep=1')
  away.after = await js(`await until(() => $('.z8-prompt')); await rest(300); return $('.one-first') !== null`)
  ok('first-way.12 "Not now" puts the card away for good, and the floor says its own words again', !away.card && away.on && away.floor === 'visible' && !away.after, say(away))

  await open('have=missing')
  const steps = await js(`await until(() => $('.one-first__line')); Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { firstLog.copied = t } }, configurable: true })
    button('Copy').click(); await until(() => button('Copied')); const copied = card().buttons[0], onBoard = firstLog.copied === card().line; button('Check again').click(); await until(() => /^Looked again/.test(card().note)); const looked = card().note
    button('Use my own project').click(); await rest(50); const own = card().note; button('Check again').click(); await until(() => /^Looked again/.test(card().note)); button('Use my own project').click(); firstLog.have = 'signed-out'; window.dispatchEvent(new Event('focus')); await until(() => /Sign in/.test($('.one-first h1').textContent)); const signing = card().note, next = card().buttons[0]
    navigator.clipboard.writeText = async () => { throw new Error('no') }; button('Copy').click(); await until(() => /could not be copied/.test(card().note)); return { copied, onBoard, signing, looked, own, next, note: card().note }`)
  ok('first-way.13 each step says what just happened: another line is not called copied, looking again answers, and a copy that failed is said', steps.copied === 'Copied' && steps.onBoard && /not here yet/.test(steps.looked) && /once Claude Code is here/.test(steps.own) && /once you are signed in/.test(steps.signing) && steps.next === 'Copy' && /could not be copied/.test(steps.note), say(steps))

  await open('have=ready&save=no')
  const full = await js(`await settled(); button('Ask for it').click(); await until(() => $('.one-first__trouble').textContent !== ''); return { t: $('.one-first__trouble').textContent, places: firstLog.places.length, plans: firstLog.plans.length }`)
  await open('have=ready')
  const early = await js(`await settled(); button('Ask for it').click(); firstLog.move(); await rest(700); return { plans: firstLog.plans.length, places: firstLog.places.length }`)
  await open('have=ready&save=slow')
  const late = await js(`await settled(); button('Ask for it').click(); await rest(250); firstLog.move(); await rest(700); return { plans: firstLog.plans.length, places: firstLog.places.length }`)
  ok('first-way.14 a room that could not be kept is said on the card; somebody who went to another workspace meanwhile is not taken from it, and is charged for no plan they left before', /disk is full/.test(full.t) && full.places === 0 && full.plans === 0 && early.plans === 0 && early.places === 0 && late.places === 0 && late.plans === 1, say({ full, early, late }))

  await open('have=signed-out')
  const keys = await js(`await until(() => button('I am signed in')); button('I am signed in').focus(); button('I am signed in').click(); await rest(100); return document.activeElement.textContent`)
  await open('have=missing')
  const quiet = await js(`await until(() => $('.one-first__line')); firstLog.have = 'silent'; for (let i = 0; i < 20; i++) window.dispatchEvent(new Event('focus')); await rest(150); const c = card(); return { title: c.title, note: c.note, reports: firstLog.reports.length }`)
  ok('first-way.15 the keyboard goes to the next step\'s button; a look nobody answers keeps the step that was known, and a burst of returns is one look', keys === 'Ask for it' && quiet.title === 'Get Claude Code first.' && /did not answer/.test(quiet.note) && quiet.reports === 2, say({ keys, quiet }))

  await open('have=ready')
  const see = await js(`await settled(); button('Ask for it').click(); const hint = () => $('.one-hint'); await until(hint); const plan = hint().textContent; all('.lead-plan__acts button')[0].click(); await until(() => $('.lead-plan__steps li')); await until(() => !hint()); await firstLog.accept(); const b = await until(() => hint()?.querySelector('button')); const words = hint().textContent, before = firstLog.drawn.length; b.focus(); b.click(); await until(() => $('.one-first-see img')); return { plan, words, before, drawn: firstLog.drawn, focus: $('.one-first-see').contains(document.activeElement) }`)
  await shot('see')
  Object.assign(see, await js(`const put = (v) => { const i = $('.one-first-see input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, v); i.dispatchEvent(new Event('input', { bubbles: true })) }, form = () => $('.one-first-see form').requestSubmit()
    form(); await rest(120); const none = firstLog.drawn.length; put('  Grace Hopper '); await rest(30); form(); form(); await until(() => /Grace Hopper/.test($('.one-first-see img').alt)); const mine = firstLog.drawn.slice(1); put('no'); await rest(30); form(); await until(() => $('.one-first-see .one-first__trouble').textContent !== ''); const trouble = $('.one-first-see .one-first__trouble').textContent, stays = /Grace/.test($('.one-first-see img').alt)
    all('.one-first-see button').find((x) => x.textContent === 'Start on my own project').click(); await rest(500); return { none, mine, trouble, stays, places: firstLog.places.map((p) => p.level), left: $('.one-first-see') !== null || $('.one-hint') !== null, stored: localStorage.getItem('tc-first-steps'), on: document.activeElement === $('.z8-prompt textarea') }`))
  ok('first-way.17 after the first Accept the room offers to show the change working; the project is run on that press and not before, with the name of the first picture and then with yours', /Your change is in the project now/.test(see.words) && see.before === 0 && see.drawn.length === 1 && see.drawn[0][0].endsWith('/skyline') && see.drawn[0][1] === 'Ada Byron' && see.focus && see.none === 1 && see.mine.length === 1 && see.mine[0][1] === 'Grace Hopper' && /could not be drawn: the script did not finish/.test(see.trouble) && see.stays, say(see))
  ok('first-way.18 from there your own project is one press: the floor, with the keyboard in the bar, and nothing more is explained', see.places.at(-1) === 'floor' && !see.left && see.stored === 'null' && see.on, say(see))

  const fits = []
  for (const [w, h] of [[1280, 800], [1280, 645], [1280, 600], [1024, 640], [800, 600]]) {
    win.setContentSize(w, h)
    for (const have of ['ready', 'missing', 'signed-out']) { await open(`have=${have}`); fits.push(await js(`await settled(); await rest(150); const c = $('.one-first'), r = c.getBoundingClientRect(); return { at: '${w}x' + innerHeight + ' ${have}', cut: c.scrollHeight - c.clientHeight, over: r.bottom - $('.z8-prompt').getBoundingClientRect().top, wide: c.scrollWidth - c.clientWidth, top: r.top - $('.one-bar__path').getBoundingClientRect().bottom }`)) }
  }
  ok('first-way.10 at every size nothing on the card is cut off and it stays clear of the level bar and the prompt bar', fits.every((f) => f.cut <= 1 && f.wide <= 1 && f.over < 0 && f.top > 0), say(fits))
  ok('first-way.11 no error on the page', errors.length === 0, errors.join('\n'))

  clearTimeout(watchdog)
  page.close()
  const failed = results.filter((r) => !r.pass)
  console.log(`${results.length - failed.length}/${results.length} passed`)
  app.exit(failed.length ? 1 : 0)
}).catch((e) => { console.log(`verify-one-first-way threw: ${e.stack}`); app.exit(1) })
