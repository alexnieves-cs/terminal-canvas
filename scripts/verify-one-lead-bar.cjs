/* Run with: xvfb-run -a node_modules/electron/dist/electron --no-sandbox scripts/verify-one-lead-bar.cjs
   (macOS: npm run affected -- scripts/verify-one-lead-bar.cjs)
   M1132. The prompt bar, the lead's sheet and the plan column in a real window,
   over src/web/one-lead/. What a source check cannot see: a sentence that goes
   to the wrong place, a plan that starts before you said so, words lost when a
   room could not be made. */
// suite: electron
'use strict'
const { app, BrowserWindow } = require('electron')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openGallery } = require('./lib/eight-gallery.cjs')
const say = (x) => JSON.stringify(x)
const watchdog = setTimeout(() => { console.log('FAIL  lead.bar.watchdog did not finish in 90s'); app.exit(1) }, 90000)

app.whenReady().then(async () => {
  const page = await openGallery('one-lead')
  const win = new BrowserWindow({ width: 1280, height: 800, useContentSize: true, show: false, webPreferences: { backgroundThrottling: false, contextIsolation: true } })
  win.showInactive()
  const errors = []
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message) })
  const js = (code) => win.webContents.executeJavaScript(`(async () => {
    const $ = (s) => document.querySelector(s), all = (s) => [...document.querySelectorAll(s)]
    const until = async (f) => { for (let i = 0; i < 120; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 25)) } return null }
    const button = (t) => all('button').find((b) => b.textContent.trim() === t || b.getAttribute('aria-label') === t)
    const press = async (t) => { const b = await until(() => button(t)); if (!b) throw new Error('no button: ' + t); b.click(); await new Promise((r) => setTimeout(r, 60)) }
    const type = (el, t) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, t); el.dispatchEvent(new Event('input', { bubbles: true })) }
    const write = async (t) => { type($('.z8-prompt textarea'), t); await new Promise((r) => setTimeout(r, 60)) }
    const words = () => ({ ask: $('.z8-prompt textarea').getAttribute('aria-label'), send: all('.z8-prompt button').pop().textContent })
    ${code} })()`, true)
  const open = (q) => win.loadURL(page.url(q))

  await open('scene=empty')
  const quiet = await js(`await until(() => $('.z8-prompt')); return { ...words(), where: $('.lead__where') !== null }`)
  const wrote = await js(`await write('Members can take their recipes with them'); /* The list of agents' copies is read first. */ await until(() => /In/.test($('.lead__where').textContent)); return $('.lead__where').textContent`)
  ok('lead.bar.1 on the floor the bar offers to start something, and says where and when it asks once you write', quiet.ask === 'Say what you want done' && quiet.send === 'Start' && !quiet.where && /In\s*recipes/.test(wrote) && /Ask me/.test(wrote), say({ quiet, wrote }))
  const started = await js(`await press('Start'); await until(() => all('.lead-plan__tasks li').length === 3)
    return { ...words(), text: $('.z8-prompt textarea').value, tasks: all('.lead-plan__tasks li').length, steps: all('.lead-plan__steps li').length, start: button('Start with 3 agents') !== undefined, plans: leadLog.plans }`)
  ok('lead.bar.2 Start makes the room, takes you there and shows a plan that has not started', started.ask === 'Add something to “Members can take their recipes with them”' && started.send === 'Add' && started.text === '' && started.tasks === 3 && started.steps === 0 && started.start && started.plans[0].cwd === '/Users/me/code/recipes', say(started))
  const edited = await js(`const t = $('.lead-plan__row textarea'); t.focus(); type(t, 'Write the CSV'); await new Promise((r) => setTimeout(r, 40))
    await press('Take “Say in the guide how to take your recipes with you” out of the plan')
    const kept = document.activeElement.getAttribute('aria-label')
    await press('Start with 3 agents'); await until(() => all('.lead-plan__steps li').length > 0); await until(() => document.activeElement.tagName === 'H2')
    return { kept, on: document.activeElement.tagName, steps: all('.lead-plan__steps li').map((l) => l.textContent), draft: $('.lead-plan__draft') !== null }`)
  ok('lead.bar.3 what you change in the plan is what starts', edited.steps.length === 2 && edited.steps[0].startsWith('Write the CSV') && /After “Write the CSV”/.test(edited.steps[1]) && !edited.draft, say(edited))
  const undone = await js(`await press('What the lead has been doing'); const before = all('.lead__deeds li').map((l) => l.textContent)
    for (let i = 0; i < before.length; i++) { const b = all('.lead__deeds li:not([data-undone]) .z8-btn')[0]; if (!b) break; b.click(); await until(() => all('.lead__deeds li[data-undone]').length === i + 1) }
    return { before, left: all('.lead__deeds li:not([data-undone])').length, steps: all('.lead-plan__steps li').length, problem: $('.lead__problem')?.textContent }`)
  ok('lead.bar.4 the sheet names who came and why, and taking each thing back empties the plan', undone.before.length === 4 && undone.before.some((t) => /^Brought in [A-Z]/.test(t)) && undone.before[3].startsWith('Planned 2 tasks') && undone.left === 0 && undone.steps === 0 && undone.problem === undefined, say(undone))

  await open('scene=bare')
  const bare = await js(`const f = await until(() => $('.lead-plan__check input')); const start = button('Start with 3 agents'), dead = start.ariaDisabled === 'true'
    type(f, 'true'); await press('Use it'); const why = $('.lead-plan__check [role="alert"]')?.textContent, seen = $('.lead-plan__check [role="alert"]').getBoundingClientRect().bottom <= $('.lead-plan__acts').getBoundingClientRect().top, still = button('Start with 3 agents').ariaDisabled === 'true'
    type(f, 'make test'); await press('Use it'); await until(() => $('.lead-plan__check') === null)
    return { on: document.activeElement.tagName, dead, why, seen, still, live: button('Start with 3 agents').ariaDisabled !== 'true', codes: all('.lead-plan code').map((c) => c.textContent) }`)
  ok('lead.bar.5 with no check it cannot start, one that proves nothing is refused with the reason, and a real one opens it', bare.dead && bare.why && bare.seen && bare.still && bare.live && bare.codes.length === 3 && bare.codes.every((c) => c === 'make test'), say(bare))

  await open('scene=draft&think=60000')
  const stopped = await js(`const stop = await until(() => button('Stop')); await press('Stop'); const at = document.activeElement.tagName, kept = $('.z8-prompt textarea').value
    window.canvas.lead.plan = async () => { throw new Error('no answer') }; await write('Again'); await press('Add'); await until(() => button('Try again')); await press('Try again')
    return { stop: at, words: kept, again: document.activeElement.tagName }`)
  ok('lead.bar.11 the keyboard goes somewhere when what it was on is gone: a task, Start, a check, Try again and Stop', /^Take “Put an Export button/.test(edited.kept) && edited.on === 'H2' && bare.on === 'H2' && stopped.again === 'H2' && stopped.stop === 'TEXTAREA' && /recipes/.test(stopped.words), say([edited.on, bare.on, stopped]))

  await open('scene=running')
  const screen = await js(`await until(() => $('.lead-plan__steps [data-mark="check"]')); const marks = all('.lead-plan__steps li').map((l) => l.dataset.mark), n = leadLog.plans.length
    await press('A screen'); const w = words()
    const dt = new DataTransfer(); dt.items.add(new File(['x'], 'menu.pdf', { type: 'application/pdf' })); dt.items.add(new File([new Uint8Array(3)], 'Pasted picture.png', { type: 'image/png' }))
    $('.z8-prompt').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); await until(() => all('.z8-prompt__files li').length === 2)
    await write('Try it on a slow connection'); await press('Send'); await until(() => leadLog.sent.length > 0)
    return { marks, w, sent: leadLog.sent, puts: leadLog.puts, planned: leadLog.plans.length - n, left: $('.z8-prompt textarea').value, files: all('.z8-prompt__files li').length }`)
  ok('lead.bar.6 on a screen the words, a dropped file and a pasted picture go to that agent, and nothing is planned', screen.w.send === 'Send' && screen.sent.length === 1 && screen.sent[0] === 'Try it on a slow connection\n/Users/me/Desktop/menu.pdf\n/Users/me/.terminal-canvas/assets/a1.png' && screen.puts === 1 && screen.planned === 0 && screen.left === '' && screen.files === 0, say(screen))
  ok('lead.bar.7 a running plan says what is happening to each task', screen.marks.join() === 'check,build,idle', say(screen.marks))

  await open('scene=running')
  const torn = await js(`await until(() => $('.lead-plan__steps')); window.canvas.asset.put = async () => { await new Promise((r) => setTimeout(r, 200)); return { kind: 'refused', reason: 'is too large' } }
    const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(3)], 'Pasted picture.png', { type: 'image/png' })); const n = leadLog.plans.length
    $('.z8-prompt').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt })); await write('Make it look like this'); await press('Add'); await until(() => $('.lead__now[data-trouble]'))
    return { said: $('.lead__now').textContent, text: $('.z8-prompt textarea').value, asked: leadLog.plans.length - n }`)
  ok('lead.bar.12 a picture that could not be taken stops the send, and says so', /too large/.test(torn.said) && torn.text === 'Make it look like this' && torn.asked === 0, say(torn))

  await open('scene=stuck')
  const on = await js(`const b = await until(() => $('.lead-plan__steps .z8-btn')); const said = b.closest('li').textContent, name = b.getAttribute('aria-label'), many = all('.lead-plan__steps .z8-btn').length
    b.click(); b.click(); await new Promise((r) => setTimeout(r, 30)); const busy = { dead: $('.lead-plan__steps .z8-btn')?.getAttribute('aria-disabled'), says: $('.lead-plan__steps .z8-btn')?.textContent, left: all('.lead-plan__steps .z8-btn').length }; await until(() => $('.lead-plan__steps .z8-btn') === null); await new Promise((r) => setTimeout(r, 200)); return { busy, said, name, many, at: document.activeElement.tagName, now: $('.lead-plan__steps li').textContent, trouble: $('.lead__now[data-trouble]')?.textContent }`)
  const who = /^Give it to (\S+): Write a member/.exec(on.name)?.[1]
  ok('lead.bar.13 a task that came back broken three times is sent on by one press, to the one the button names', who !== undefined && on.many === 1 && /broken 3 times/.test(on.said) && on.at === 'H2' && on.now.endsWith(`${who} is fixing it`) && on.trouble === undefined, say(on))
  const still = say(on.busy) === say({ dead: 'true', says: 'Stopping the last one first', left: 1 })
  ok('lead.bar.17 while the last agent is still stopping the button says so, waits, and does not go', still, say(on.busy))

  await open('scene=held')
  const held = await js(`const b = await until(() => $('.lead-plan__steps .z8-btn')); const said = b.closest('li').textContent, name = b.getAttribute('aria-label')
    b.click(); b.click(); await until(() => $('.lead-plan__steps .z8-btn') === null); return { said, name, at: document.activeElement.tagName, now: $('.lead-plan__steps [data-mark]').textContent, trouble: $('.lead__now[data-trouble]')?.textContent }`)
  ok('lead.bar.18 finished work that could not land is tried again from the plan', /^Try again: Write a member/.test(held.name) && /could not be merged/.test(held.said) && held.at === 'H2' && !/could not be merged/.test(held.now) && held.trouble === undefined, say(held))

  await open('scene=halted')
  const halted = await js(`await until(() => /Stopped/.test($('.lead-plan__steps')?.textContent)); return { rows: all('.lead-plan__steps li').map((l) => [l.dataset.mark, l.querySelector('small').textContent]), buttons: all('.lead-plan__steps .z8-btn').length }`)
  const slow = await js(`const line = () => all('.lead-plan__steps small').map((x) => x.textContent).find((t) => /^(Ada|Stopped while Ada) /.test(t)), wait = () => new Promise((r) => setTimeout(r, 200)), said = []
    leadChat.seedChat('chat-a', { snapshot: { status: 'streaming', cwd: '/Users/me/code/recipes', pending: [], messages: [], sessionId: 's' } }); await wait(); said.push(line())
    leadChat.applyChatEvent({ id: 'chat-a', type: 'status', status: 'ready' }); await wait(); said.push(line()); return said`)
  await open('scene=halted')
  const names = await js(`await until(() => /Stopped/.test($('.lead-plan__steps')?.textContent)); const label = () => $('.lead-plan__steps .z8-btn')?.textContent, wait = () => new Promise((r) => setTimeout(r, 200)), said = []
    await leadPlay((now, tell) => { delete now.stopped; return tell(now, 2, { kind: 'blocked', why: 'It stopped' }) }); await wait(); said.push(label()); return said`)
  ok('lead.bar.21 the button says it in the words of the room\'s card', names[0] === 'Try again with Ada', say(names))
  ok('lead.bar.20 one that has not stopped yet is shown at work until it has', slow[0] === 'Ada is building it' && slow[1] === 'Stopped while Ada was building it', say(slow))
  ok('lead.bar.19 in a room you stopped the plan says who was stopped at what', halted.rows.filter(([m, t]) => m === 'idle' && /^Stopped while \S+ was (trying to break|building) it$/.test(t)).length === 2 && halted.rows.every(([m]) => m === 'idle') && halted.buttons === 0, say(halted))

  await open('scene=running')
  const asks = await js(`await until(() => $('.lead-plan__steps [data-mark="check"]')); const line = () => all('.lead-plan__steps li').map((l) => l.dataset.mark).join(), wait = () => new Promise((r) => setTimeout(r, 200)), said = [line()]
    leadChat.seedChat('chat-a', { snapshot: { status: 'streaming', cwd: '/Users/me/code/recipes', pending: [], messages: [], sessionId: 's' } })
    leadChat.applyChatEvent({ id: 'chat-a', type: 'permission-request', requestId: 'q1', toolName: 'Bash', input: { command: 'rm -rf /etc/x' }, request: { requestId: 'q1', toolName: 'Bash', input: { command: 'rm -rf /etc/x' } } }); await wait(); said.push(line())
    const told = $('.lead-plan__steps [data-mark="need"] small')?.textContent
    leadChat.markAnswered('chat-a', 'q1'); await wait(); said.push(line()); leadChat.applyChatEvent({ id: 'chat-a', type: 'permission-answered', requestId: 'q1', allow: true }); await wait(); said.push(line()); return { said, told }`)
  ok('lead.bar.14 an agent that asks you something shows in the plan at once, and no longer than until you answer', asks.said.join(' ') === 'check,build,idle need,check,idle check,build,idle check,build,idle' && /asking you something/.test(asks.told), say(asks))

  await open('scene=answers&more=6')
  const deep = await js(`const plan = () => $('.lead-plan__depth'), rows = () => all('.lead-plan__steps li').map((l) => l.dataset.mark).join(), news = () => getComputedStyle($('.lead-plan__depth .zd__line b + span')).visibility, still = () => until(() => plan().dataset.moving === undefined), mark = async (m) => { $('.lead-plan__depth .zd__marks [data-mark="' + m + '"]').click(); await new Promise((r) => setTimeout(r, 60)); await still() }
    await until(() => plan() && $('.lead-plan__steps [data-mark="build"]') && /1 done/.test(plan().textContent)); const see = () => [plan().dataset.depth, rows(), news()].join(' '), said = [see()], count = $('.lead-plan__depth .zd__line b').textContent, more = $('.lead-plan__depth .zd__more').textContent
    $('.lead-plan__depth .zd__more').click(); await new Promise((r) => setTimeout(r, 60)); await still(); said.push(see()); await mark('line'); await new Promise((r) => setTimeout(r, 400)); said.push(see()); return { said, count, more, news: $('.lead-plan__depth .zd__line b + span').textContent }`)
  ok('lead.plan.1 a long plan begins with what is left, opens to every task, and closes to one line that says what needs you', deep.said.join(' | ') === 'short need,build,idle,idle hidden | full need,build,idle,idle,idle,idle,idle,idle,done hidden | line  visible' && deep.count === '1 of 9 done' && deep.more === '4 to come, 1 done' && /Waiting for your answer$/.test(deep.news), say(deep))
  await open('scene=answers')
  const few = await js(`await until(() => $('.lead-plan__steps [data-mark="done"]')); return [$('.lead-plan__depth').dataset.depth, all('.lead-plan__steps li').length]`)
  ok('lead.plan.2 a plan of a few tasks is all there from the start', few.join() === 'full,3', say(few))

  await open('scene=stuck')
  const keys = await js(`const b = await until(() => $('.lead-plan__steps .z8-btn')), wait = () => new Promise((r) => setTimeout(r, 250)), at = () => document.activeElement.tagName + ' ' + document.activeElement.textContent, n = () => all('.lead-plan__steps li').length; b.focus(); const said = [at()]
    const more = (k) => leadPlay((now) => ({ ...now, plan: [...now.plan, ...Array.from({ length: k }, (_, i) => ({ itemId: 'late' + now.plan.length + i }))] })); await more(3); await wait(); said.push(at(), n()); await more(1); await wait(); said.push(at(), n()); await leadPlay((now) => ({ ...now, plan: now.plan.slice(0, 1) })); await wait(); said.push(at(), n()); await more(1); await wait(); said.push(at(), n()); return said`)
  ok('lead.plan.3 a plan that grows or shrinks by itself does not fold, and the keyboard stays on its button', keys.join('|') === ['BUTTON Give it to Cleo', 'BUTTON Give it to Cleo', 6, 'BUTTON Give it to Cleo', 7, 'BUTTON Give it to Cleo', 1, 'BUTTON Give it to Cleo', 2].join('|'), say(keys))
  await open('scene=answers&more=6')
  const gone = await js(`await until(() => $('.lead-plan__depth .zd__more')); const wait = () => new Promise((r) => setTimeout(r, 250)); $('.lead-plan__depth .zd__more').focus(); await leadPlay((now) => ({ ...now, handovers: [...now.handovers.filter((h) => h.itemId !== now.plan[1].itemId && h.itemId !== now.plan[2].itemId), ...now.plan.slice(1).map((w) => ({ itemId: w.itemId, events: [{ kind: 'dropped', at: 1, by: 'you', why: 'x' }] }))] })); await wait(); return { rows: all('.lead-plan__steps li').length, count: $('.lead-plan__depth .zd__line b').textContent, on: document.activeElement.className }`)
  ok('lead.plan.4 with nothing left every task is still there, and the keyboard is on the marks', gone.rows === 9 && gone.count === 'Done' && gone.on === 'zd__marks', say(gone))

  await open('scene=refused')
  const words = await js(`await until(() => $('.lead-plan__tasks')); return { note: $('.lead-plan').textContent, live: button('Start with 3 agents').ariaDisabled !== 'true' }`)
  ok('lead.bar.8 with no planner there is still a plan, and a sentence that says so', /Claude Code was not found/.test(words.note) && words.live, say(words))

  await open('scene=empty')
  const lost = await js(`await until(() => $('.z8-prompt')); await write('x'.repeat(2001)); await press('Start'); await until(() => $('.lead__now[data-trouble]')); return { said: $('.lead__now').textContent, kept: $('.z8-prompt textarea').value.length }`)
  ok('lead.bar.9 when it cannot be done the reason is on screen and your words are still there', /2000/.test(lost.said) && lost.kept === 2001, say(lost))
  ok('lead.bar.10 none of it logged an error', errors.length === 0, say(errors.slice(0, 3)))

  clearTimeout(watchdog)
  page.close()
  const passed = results.filter((r) => r.pass).length
  console.log(`\n${passed}/${results.length} passed`)
  app.exit(passed === results.length ? 0 : 1)
}).catch((e) => { console.log(`FAIL  lead.bar.crash ${e.stack}`); app.exit(1) })
