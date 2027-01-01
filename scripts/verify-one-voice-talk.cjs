// suite: electron
/* M1262. Hold to talk. First in the built app, with the real speech model and a
   recorded voice in place of the microphone (Chromium's own fake device, so the
   page opens it as it would a real one): from the press to a started room. Then
   the panel's page by itself, with what a recording cannot make happen.
   `TC_VOICE_PART=app` or `=page` runs one half. */
'use strict'
const { app: self, BrowserWindow } = require('electron')
const { buildSync } = require('esbuild')
const { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } = require('node:fs')
const http = require('node:http')
const { join } = require('node:path')
const { ok, results } = require('./lib/checks.cjs').createChecks()
const { openVoiceApp, press, typed } = require('./lib/voice-app.cjs')
const { speechModel } = require('./lib/speech-model.cjs')
const { sleep, waitUntil, ROOT } = require('./lib/real-app.cjs')
const say = (x) => JSON.stringify(x), SHOTS = process.env.TC_ONE_SHOTS
const watchdog = setTimeout(() => { console.log('FAIL  one-voice.talk.watchdog did not finish in 400s'); process.exit(1) }, 400000)
self.dock?.hide()
self.on('window-all-closed', () => {})
self.commandLine.appendSwitch('use-fake-device-for-media-stream')
let done = false
process.on('exit', () => { if (!done) { console.log('FAIL  one-voice.talk.ended it ended before its checks did'); process.exitCode = 1 } })
const until = (fn, ms = 10000) => waitUntil(async () => (await fn().catch(() => false)) || false, ms, 60)
const keep = (name, data) => { if (!SHOTS) return; mkdirSync(SHOTS, { recursive: true }); writeFileSync(join(SHOTS, `${name}.png`), data) }
const MIC = `[...document.querySelectorAll('.quick .z8-prompt button')].find((b) => b.getAttribute('aria-pressed') !== null)`

/** Silence around a 16-bit, 16 kHz recording: what a person leaves before and after they speak. */
function padded(from, to, before, after) {
  const wav = readFileSync(from), at = wav.indexOf('data') + 8, sound = wav.subarray(at), rate = 16000
  const body = Buffer.concat([Buffer.alloc(before * rate * 2), sound, Buffer.alloc(after * rate * 2)]), head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + body.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(body.length, 40)
  writeFileSync(to, Buffer.concat([head, body]))
}
/** Every stream the page opens, so a check can ask whether one still is. */
const WATCH = `(() => { const m = navigator.mediaDevices, g = m.getUserMedia.bind(m); window.mics = []; m.getUserMedia = async (c) => { const s = await (window.instead?.(c) ?? g(c)); window.mics.push(s); return s }; return true })()`
const LIVE = `window.mics.filter((s) => s.getTracks().some((t) => t.readyState === 'live')).length`

async function inTheApp() {
  const bundle = join(ROOT, 'out/verify/voice-speech.cjs')
  buildSync({ entryPoints: [join(ROOT, 'src/shared/voice-speech.ts')], outfile: bundle, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error' })
  const dir = await speechModel(require(bundle).SPEECH_MODEL)
  const gets = []
  const server = http.createServer((q, r) => { gets.push(q.url); createReadStream(join(dir, q.url.slice(1))).on('error', () => { r.statusCode = 404; r.end() }).pipe(r) }).listen(0, '127.0.0.1')
  await new Promise((r) => server.on('listening', r))
  const voice = join(ROOT, 'out/verify/said.wav')
  padded(join(ROOT, 'scripts/fixtures/voice/export-recipes.wav'), voice, 0.4, 30)
  // On a Mac Chromium's sound process may not read the recording, and then there is only silence.
  const v = await openVoiceApp({ env: { TC_VOICE_FROM: `http://127.0.0.1:${server.address().port}` }, args: ['--disable-features=AudioServiceSandbox', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${voice}%noloop`] })
  try {
    // The runner's own answer about the microphone is not what is checked here, except where a check sets it.
    const mac = process.platform === 'darwin'
    const mayUse = (word) => v.main.js(`(() => { const e = require('electron'); e.systemPreferences.getMediaAccessStatus = () => ${say(word)}; e.systemPreferences.askForMediaAccess = async () => true; return true })()`)
    if (mac) await mayUse('granted')
    await v.folder(); await v.tray()
    const p = await v.panel()
    await p.js(WATCH)
    const words = () => p.js(`document.querySelector('.quick').innerText`), field = () => p.js(`document.querySelector('.quick textarea').value`)
    const has = (t, ms) => until(async () => (await words()).includes(t), ms)
    const key = (type, k = [' ', 'Space', 32], more = {}) => p.send('Input.dispatchKeyEvent', { type, key: k[0], code: k[1], windowsVirtualKeyCode: k[2], ...more })
    const shot = async (name) => { if (SHOTS) keep(name, Buffer.from((await p.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')) }
    /** Holds Space as a finger does, until `fn` or for so long. */
    const hold = async (fn, ms) => { await key('rawKeyDown'); const end = Date.now() + ms; let got = false; while (Date.now() < end && !(got = await fn())) { await sleep(60); await key('rawKeyDown', undefined, { autoRepeat: true }) } return got }
    await has('Works in recipes')

    // ── Before there is a model ──
    await p.js(`${MIC}.click()`)
    await has('Talk instead of typing')
    const asks = await words()
    ok('one-voice.talk.1 the first press asks before it fetches: how much, from where, that no sound leaves, and that macOS may ask again', asks.includes('141 MB from huggingface.co') && /No sound leaves it/.test(asks) && /ask again after an update/.test(asks) && gets.length === 0 && await p.js(LIVE) === 0, say([asks, gets]))
    await shot('voice-setup')
    await p.js(press('Download 141 MB'))
    ok('one-voice.talk.2 then it comes, is checked and is ready', await has('It is ready', 40000) && gets.length === 3, say([gets, await words()]))
    await p.js(press('Done')); await sleep(200)

    // ── A goal, said ──
    const early = await hold(async () => /export/i.test(await field()), 15000)
    const during = { live: await p.js(LIVE), says: await words(), lit: await p.js(`document.querySelector('.z8-prompt').dataset.lit`), rooms: v.stored().length }
    await shot('voice-listening')
    ok('one-voice.talk.3 words are in the field while it is held, with the microphone open and shown to be', early === true && during.live === 1 && during.says.includes('Listening') && during.lit === 'high' && during.rooms === 0, say([await field(), during]))
    await hold(async () => /file/i.test(await field()), 12000)
    await key('keyUp')
    const shut = await until(async () => await p.js(LIVE) === 0, 1000)
    await until(async () => !/Listening|Writing down/.test(await words()), 20000)
    const heard = await field()
    await sleep(600)
    // All that was said, in order. How the model spells CSV depends on where its slices of the sound fall: "Cst", once in a full run.
    ok('one-voice.talk.4 let go, the microphone is closed and all of it is there to be read, and nothing was sent', shut && /members export their recipes to a c\S* file/i.test(heard) && v.stored().length === 0 && await p.js(`document.activeElement === document.querySelector('.quick textarea')`), say([shut, heard, v.stored().length]))
    await shot('voice-said')
    await key('rawKeyDown', ['Enter', 'Enter', 13]); await key('keyUp', ['Enter', 'Enter', 13])
    ok('one-voice.talk.5 Enter sends it, and a room starts', await until(async () => v.stored().length === 1, 10000) && /export their recipes/i.test(v.stored()[0].name), say(v.stored().map((r) => r.name)))

    // ── Put away in the middle ──
    await until(async () => await field() === '')
    await hold(async () => await p.js(LIVE) === 1, 8000)
    const was = await p.js(LIVE)
    await v.app.control?.({ verb: 'list' })
    await p.js(`window.quick.close()`)
    ok('one-voice.talk.6 put away while it is held, the microphone closes', was === 1 && await until(async () => await p.js(LIVE) === 0, 2000), say([was, await p.js(LIVE)]))
    await key('keyUp').catch(() => undefined)
    await v.tray(); await sleep(500)

    // ── macOS says no ──
    await v.main.js(`(() => { const e = require('electron'); window0 = process.platform; Object.defineProperty(process, 'platform', { value: 'darwin' }); e.systemPreferences.getMediaAccessStatus = () => 'denied'; return true })()`.replace('window0', 'globalThis.was0'))
    await p.js(`(() => { const t = document.querySelector('.quick textarea'); t.focus(); return true })()`); await p.js(typed('')); await sleep(100)
    const before = await p.js('window.mics.length')
    await p.js(`${MIC}.click()`)
    ok('one-voice.talk.7 not allowed by macOS, it says so and where to allow it, and opens nothing', await has('does not let Terminal Canvas use the microphone', 4000) && (await words()).includes('Open System Settings') && await p.js('window.mics.length') === before, await words())
    await shot('voice-denied')
    await v.main.js(`(() => { const e = require('electron'); e.systemPreferences.getMediaAccessStatus = () => 'not-determined'; e.systemPreferences.askForMediaAccess = async () => { e.BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel.html')).emit('blur'); return true }; return true })()`)
    await p.js(`${MIC}.click()`)
    ok('one-voice.talk.11 macOS’s own question takes the keyboard and the panel stays, and says to hold again', await has('The microphone is allowed now. Hold again', 4000) && await v.main.js(`require('electron').BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel.html')).isVisible()`), await words())
    await v.main.js(`(() => { Object.defineProperty(process, 'platform', { value: globalThis.was0 }); return true })()`)
    if (mac) await mayUse('granted')
    await p.js(typed('What is waiting for me?')); await sleep(150); await p.js(press('Ask'))
    ok('one-voice.talk.8 and typing still does everything', await until(() => p.js(`document.querySelector('.quick__answer')?.innerText.length > 5`), 15000), await words())

    // ── The speech process, stuck and then left alone. Main's own long waits are made short ──
    const speech = () => v.main.js(`require('electron').app.getAppMetrics().filter((m) => m.name === 'Terminal Canvas speech' || m.serviceName === 'Terminal Canvas speech').map((m) => m.pid)`)
    await v.main.js(`(() => { const real = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, ms === 45000 || ms === 180000 ? 700 : ms, ...a); return true })()`)
    await p.js(typed('')); await sleep(100)
    await p.js(`${MIC}.click()`); await until(async () => await p.js(LIVE) === 1); const stuck = (await speech())[0]; process.kill(stuck, 'SIGSTOP'); await p.js(`${MIC}.click()`)
    ok('one-voice.talk.12 if the last words never come it says so, and the process is ended', stuck > 0 && await has('The last words did not come', 6000) && await until(async () => !(await speech()).includes(stuck), 4000), say([stuck, await speech(), await words()]))
    await p.js(`${MIC}.click()`); await until(async () => await p.js(LIVE) === 1); const before3 = (await speech()).length
    await v.main.js(`(() => { require('electron').BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel.html')).webContents.forcefullyCrashRenderer(); return true })()`)
    ok('one-voice.talk.13 unused for three minutes it ends, also when the panel broke while it listened', before3 === 1 && await until(async () => (await speech()).length === 0, 5000), say([before3, await speech()]))

    const files = (at) => readdirSync(at, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(at, f.name)) : f.isFile() ? [join(at, f.name)] : []))
    const sounds = files(v.userData).filter((f) => /\.(wav|pcm|webm|ogg|mp3|raw)$/i.test(f) || readFileSync(f).subarray(0, 4).toString() === 'RIFF')
    const kept = readdirSync(join(v.userData, 'voice'), { recursive: true }).filter((f) => statSync(join(v.userData, 'voice', f)).isFile())
    ok('one-voice.talk.9 no sound file was written, and nothing else was asked of the server', sounds.length === 0 && kept.length === 3 && gets.length === 3, say([sounds, kept, gets]))

    // ── The app's settings ──
    const model = (act) => v.js(`window.canvas.voice.model(${say(act)})`)
    const now = (await model('look')).state
    await model('remove')
    ok('one-voice.talk.10 the settings see it and can remove it', now === 'ready' && (await model('look')).state === 'none' && !existsSync(join(v.userData, 'voice', 'moonshine-base-en-2026-02-27')), say([now, await model('look')]))
  } finally { await v.end(); server.close() }
}

/* The page by itself, over a bridge of this file's. The microphone is Chromium's fake one. */
async function byItself() {
  const preload = join(ROOT, 'out/verify/voice-talk-preload.cjs')
  mkdirSync(join(ROOT, 'out/verify'), { recursive: true })
  writeFileSync(preload, `const t = window.t = { asks: [], on: {}, closed: 0, acts: [], sound: 0, dones: [], drops: [], ids: [], gate: null, may: { ok: true }, answer: { ok: true, said: '' } }
    const on = (k) => (f) => { t.on[k] = f; return () => {} }
    window.quick = { hello: () => new Promise(() => {}), close: () => { t.closed += 1 }, size: () => {}, onState: on('state'), onShown: on('shown'), onGone: on('gone'), onHeard: on('heard'),
      ask: async (a) => { t.asks.push(a); return structuredClone(a.kind === 'look' ? t.look : t.answer) }, voice: (a) => { t.acts.push(a) }, listen: async (id) => { t.ids.push(id); await t.gate; return structuredClone(t.may) },
      sound: (id, s) => { if (s instanceof Float32Array) t.sound += s.length }, done: (id) => { t.dones.push(id) }, drop: (id) => { t.drops.push(id) } }`)
  const w = new BrowserWindow({ show: false, width: 560, height: 680, webPreferences: { preload, contextIsolation: false, sandbox: false, offscreen: true } })
  await w.loadFile(join(ROOT, 'out/renderer/one/voice/panel/panel.html'))
  const js = (x) => w.webContents.executeJavaScript(x), words = () => js(`document.querySelector('.quick').innerText`), field = () => js(`document.querySelector('.quick textarea').value`)
  const has = (t, ms = 4000) => until(async () => (await words()).includes(t), ms)
  const key = (type, keyCode, modifiers = []) => w.webContents.sendInputEvent({ type, keyCode, modifiers })
  const shot = async (name) => { if (SHOTS) { await sleep(400); keep(name, (await w.webContents.capturePage()).toPNG()) } }
  await js(WATCH)
  // What is spoken is listened to here, and not said: a runner has no speaker.
  await js(`(() => { window.spoken = []; const s = window.speechSynthesis; window.voices = [{ localService: false, lang: 'en-US', default: true, name: 'Far' }, { localService: true, lang: 'en-GB', default: false, name: 'Near' }]; Object.defineProperty(s, 'getVoices', { value: () => window.voices }); Object.defineProperty(s, 'speak', { value: (u) => window.spoken.push([u.text, window.picked]) }); Object.defineProperty(s, 'cancel', { value: () => { window.spoken.push(null) } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; Object.defineProperty(this, 'voice', { set: (v) => { window.picked = v.name } }) }; return true })()`)
  const wait = { id: 'a', room: 'Exports', line: 'Ann is done', place: { level: 'room', roomId: 'r' }, decide: 'work/t' }
  const state = (voice = {}, view = {}) => ({ app: 'here', stayed: false, voice: { model: { state: 'ready' }, aloud: false, ...voice }, view: { theme: 'light', contrast: false, folder: { path: '/w/recipes', name: 'recipes' }, rooms: [], waits: [wait], ...view } })
  const tell = async (s) => { await js(`t.on.state(${say(s)})`); await sleep(100) }
  const heard = async (text, o = {}) => { await js(`t.on.heard({ id: t.ids.at(-1), text: ${say(text)}, done: false, ...${say(o)} })`); await sleep(80) }
  const live = () => js(LIVE), open = () => until(async () => await js(`document.querySelector('.quick').dataset.listening === 'true'`), 4000)
  const focus = () => js(`document.querySelector('.quick textarea').focus()`)
  await until(() => js('t.on.state !== undefined'))
  await tell(state({ model: { state: 'getting', got: 52e6, of: 141300566 } }))

  // ── No model yet ──
  await focus(); key('keyDown', 'Space'); await sleep(400); key('keyUp', 'Space')
  ok('one-voice.setup.1 while it comes it says how far, and nothing listens', await has('52 of 141 MB') && !(await words()).includes('needs a download first') && (await js('t.ids')).length === 0 && await live() === 0, await words())
  await shot('voice-getting')
  await tell(state({ model: { state: 'failed', reason: 'There is no room left on the disk' } })); const failed = await words()
  await js(press('Try again')); await sleep(80)
  ok('one-voice.setup.2 when it did not come it says why, and can be asked again', failed.includes('There is no room left on the disk') && say(await js('t.acts')) === '["get"]', failed)
  await js(press('Not now')); await sleep(80); await tell(state())

  // ── Space ──
  await focus(); key('keyDown', 'Space'); await sleep(60); key('keyUp', 'Space'); await sleep(350)
  ok('one-voice.space.1 a tap of Space is neither a letter nor the microphone', await field() === '' && (await js('t.ids')).length === 0, say(await field()))
  key('keyDown', 'Space'); const up = await open(); await until(async () => await js('t.sound') > 4000)
  await heard('Put the'); const so = await field()
  key('keyDown', 'Return'); key('keyUp', 'Return'); await sleep(150)
  const held = (await js('t.asks')).length, hint = await js(`document.querySelector('.quick__said [aria-hidden]')?.textContent ?? ''`)
  key('keyUp', 'Space'); await until(async () => (await js('t.dones')).length === 1)
  const closed = await live(), writing = await words(); key('keyDown', 'Return'); key('keyUp', 'Return'); await sleep(150)
  ok('one-voice.space.2 held, it listens; Enter sends nothing while it does, nor before the last word is there', up && so === 'Put the' && held === 0 && closed === 0 && writing.includes('Writing down the last of it') && (await js('t.asks')).length === 0, say([up, so, held, closed, writing]))
  await heard('Put the date first.', { done: true })
  const line = await js(`document.querySelector('.quick__said').textContent`)
  ok('one-voice.space.5 a screen reader hears what was written and what sends it, and is not made to talk into the microphone', line === 'Put the date first. Read it, then press Enter' && hint.includes('Let go when'), say([line, hint]))
  ok('one-voice.space.3 then it can be read and sent', await field() === 'Put the date first.' && (await js('t.asks')).length === 0 && await js(`document.activeElement.tagName`) === 'TEXTAREA', await field())
  key('keyDown', 'Space'); key('char', ' '); await sleep(300); key('keyUp', 'Space'); await sleep(80)
  ok('one-voice.space.4 with words there Space is a space', await field() === 'Put the date first. ' && (await js('t.ids')).length === 1, say(await field()))

  await js(typed('')); await sleep(80); key('keyDown', 'Space'); await sleep(40); key('keyDown', 'a'); key('char', 'a'); await sleep(350); key('keyUp', 'a'); key('keyUp', 'Space'); await sleep(80)
  ok('one-voice.space.6 a letter typed before Space is up is kept, and nothing listens', await field() === 'a' && (await js('t.ids')).length === 1, say([await field(), await js('t.ids')]))
  await js(typed('Put the date first. ')); await sleep(80)

  // ── The button ──
  const where = () => js(`(() => { const r = ${MIC}.getBoundingClientRect(); return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } })()`)
  let box = await where()
  const mouse = (type) => w.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...box })
  mouse('mouseDown'); await open(); await heard('And keep the title.'); await sleep(400)
  const more = await field(); mouse('mouseUp'); await until(async () => (await js('t.dones')).length === 2); await heard('And keep the title.', { done: true })
  ok('one-voice.press.1 the microphone is held too, and adds to what is there', more === 'Put the date first. And keep the title.' && await live() === 0, say(more))
  mouse('mouseDown'); await sleep(60); mouse('mouseUp'); await open(); await sleep(500)
  const on = await live(); mouse('mouseDown'); mouse('mouseUp'); await until(async () => (await js('t.dones')).length === 3); await heard('', { done: true })
  ok('one-voice.press.2 pressed for a moment it goes on until it is pressed again, for whoever cannot hold', on === 1 && await live() === 0, say([on, await live()]))
  ok('one-voice.press.3 nothing heard is said, and what was there stays', (await words()).includes('I heard nothing') && await field() === more, say([await words(), await field()]))
  await js(`${MIC}.click()`); await open(); await heard('no no no'); key('keyDown', 'Escape'); await sleep(150)
  ok('one-voice.press.4 Escape throws away what is being said, closes the microphone, and closes nothing else', await field() === more && await live() === 0 && await js('t.closed') === 0 && (await js('t.drops')).length === 1, say([await field(), await live(), await js('t.closed')]))
  await js(`${MIC}.click()`); await open(); await heard('half of'); await js(`t.on.heard({ id: t.ids.at(-1), text: '', done: true, trouble: 'The part that turns speech into text stopped. Try again, or type it' })`); await sleep(150)
  ok('one-voice.press.5 if it breaks it says so, closes the microphone and keeps what was written', await has('stopped. Try again') && await live() === 0 && (await field()).endsWith('half of'), say([await words(), await field()]))
  await js(`window.instead = () => Promise.reject(new DOMException('x', 'NotFoundError')); 0`); await js(`${MIC}.click()`)
  ok('one-voice.press.6 with no microphone it says so', await has('There is no microphone'), await words())
  await js('window.instead = undefined; window.slow = null; 0'); await js(`window.instead = (c) => new Promise((r) => { window.slow = r }); 0`); await js(`${MIC}.click()`); await until(() => js('window.slow !== null')); await js('t.on.gone()')
  await js(`(async () => { window.instead = undefined; const n = window.mics.length; window.slow(await navigator.mediaDevices.getUserMedia({ audio: true })); return n })()`); await sleep(300)
  ok('one-voice.press.7 put away before the microphone was open, it is closed as it opens', await live() === 0, say(await live()))
  await js(`window.mics = []; t.drops = []; t.gate = new Promise((r) => { window.may = r }); 0`); await js(`${MIC}.click()`); await sleep(80); await js('t.on.gone()'); await js('window.may(); t.gate = null; 0'); await sleep(400)
  ok('one-voice.press.8 put away before it was known that it may, the microphone is never opened, and main hears that it is over', await js('window.mics.length') === 0 && (await js('t.drops')).at(-1) === (await js('t.ids')).at(-1), say([await js('window.mics.length'), await js('t.drops')]))
  await js(`t.gate = new Promise((r) => { window.may = r }); 0`); box = await where(); await js(`window.ups = 0; window.addEventListener('pointerup', () => { window.ups += 1 }); 0`); mouse('mouseDown'); await sleep(450); mouse('mouseUp'); await until(async () => await js('window.ups') === 1); await js('window.may(); t.gate = null; 0')
  ok('one-voice.press.9 let go before it listened, it says to hold it', await has('Hold it for as long as you talk') && await js('window.mics.length') === 0, say([await words(), await js('window.mics.length')]))
  await js(`(() => { const real = window.wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 60000 ? 300 : ms, ...a); return true })()`); const n = (await js('t.dones')).length
  await js(`${MIC}.click()`); await open(); await until(async () => (await js('t.dones')).length === n + 1); const most = await words(), off = await live(); await heard('so much', { done: true })
  ok('one-voice.press.10 after a minute it stops by itself, and says that this is the most', most.includes('One minute is the most at once') && off === 0 && (await words()).includes('One minute is the most at once') && (await field()).endsWith('so much'), say([most, off]))
  await js('window.setTimeout = window.wait; 0')

  // ── Into a sentence for Send back ──
  await js(`t.look = ${say({ ok: true, said: '', look: { key: 'k', short: { item: { id: 'work/t', kind: 'work', title: 'Write it', why: '' }, story: [], checks: [], open: [], landing: 'Merge it into main?', can: ['accept', 'send-back'] } } })}`)
  await js(typed('')); await sleep(80); await js(press('Read it')); await until(() => js(`[...document.querySelectorAll('.quick__look button')].some((b) => b.textContent === 'Send back')`)); await js(press('Send back')); await sleep(150)
  const inLook = `document.querySelector('.quick__backhead button')`
  await js(`${inLook}.click()`); await open(); await heard('Yes, accept it')
  const spoken = [await js(`document.querySelector('#quick-back').value`), await field(), await js(`[...document.querySelectorAll('.quick__look button')].find((b) => b.textContent === 'Send it back').disabled`)]
  await shot('voice-send-back')
  await js(`${inLook}.click()`); await until(async () => await live() === 0); await heard('Yes, accept it', { done: true }); await sleep(200)
  ok('one-voice.back.5 spoken into Send back it goes there, and no word of it answers anything', say(spoken) === say(['Yes, accept it', '', true]) && (await js('t.asks')).every((a) => a.kind === 'look'), say([spoken, await js('t.asks')]))
  await js(`${inLook}.click()`); await open(); await heard('and more'); await js(press('Not now')); await sleep(200)
  const quit = [await live(), await js(`document.querySelector('.quick').dataset.listening ?? ''`)]; await js(press('Send back')); await sleep(150)
  ok('one-voice.back.7 Not now closes the microphone, and what was being said is not kept', say(quit) === say([0, '']) && await js(`document.querySelector('#quick-back').value`) === 'Yes, accept it', say([quit, await js(`document.querySelector('#quick-back').value`)]))
  await js(`${inLook}.click()`); const listens = await open(); await tell(state({}, { waits: [] })); const late = await until(async () => await live() === 0, 2000); await heard('once more', { done: true })
  ok('one-voice.back.8 when it stops waiting the microphone closes, since its button no longer answers, and it does not say to send it', (await words()).includes('read that again first') && listens === true && late === true && (await words()).includes('It has changed since you read it'), say([listens, late, await words()]))
  await tell(state()); await js(press('Close')); await sleep(150)
  await js(press('Read it')); await until(() => js(`[...document.querySelectorAll('.quick__look button')].some((b) => b.textContent === 'Send back' || b.textContent === 'Not now')`)); await js(`[...document.querySelectorAll('.quick__look button')].find((b) => b.textContent === 'Send back')?.click()`); await sleep(150)
  await js(`${inLook}.click()`); await open(); await js(press('Close')); await sleep(200)
  ok('one-voice.back.6 with that card closed the microphone is too', await live() === 0, say(await live()))

  // ── Aloud ──
  const ask = async () => { await js(typed('What failed today?')); await sleep(80); await js(press('Ask')); await has('failed twice'); await sleep(80) }
  await js(`t.answer = ${say({ ok: true, said: '', told: { asked: 'What failed today?', said: 'npm test failed twice.', cards: [] } })}; window.spoken = []; 0`)
  await ask(); const quiet = (await js('window.spoken')).filter(Boolean)
  await tell(state({ aloud: true })); await ask(); const loud = (await js('window.spoken')).filter(Boolean)
  await js('t.on.gone()'); await sleep(50)
  ok('one-voice.aloud.1 an answer is read aloud only where that is turned on, by a voice of this Mac, and stops when the panel goes', quiet.length === 0 && say(loud) === say([['npm test failed twice.', 'Near']]) && (await js('window.spoken')).at(-1) === null, say([quiet, loud]))
  await tell(state({ aloud: true })); await js(`window.spoken = []; t.hold = new Promise((r) => { window.reply = r }); window.quick.ask = async (a) => { await t.hold; return structuredClone(t.answer) }; 0`)
  await js(typed('What failed today?')); await sleep(80); await js(press('Ask')); await sleep(80); await js(`${MIC}.click()`); await open(); await heard('and then', { done: true }); await js(`${MIC}.click()`); await open(); await heard('what now'); await js('window.reply(); 0'); await sleep(200)
  ok('one-voice.aloud.3 an answer that comes while you talk is not read into your microphone, and only what you say now is left to send', (await js('window.spoken')).filter(Boolean).length === 0 && await field() === 'and then what now', say([await js('window.spoken'), await field()]))
  await heard('what now', { done: true }); await js(typed(''))
  await js(`t.hold = new Promise((r) => { window.reply = r }); 0`)
  await js(typed('What failed today?')); await sleep(80); await js(press('Ask')); await sleep(80); await js(`${MIC}.click()`); await open(); await heard('and then', { done: true }); key('keyDown', 'Return'); key('keyUp', 'Return'); await sleep(100); await js('window.reply(); 0'); await sleep(200)
  ok('one-voice.aloud.4 Enter before that answer came changes nothing about it', await field() === 'and then', say(await field())); await js(typed(''))
  await js('window.voices.pop(); window.spoken = []'); await ask()
  ok('one-voice.aloud.2 with no voice of its own nothing is said: the others are a service somewhere', (await js('window.spoken')).filter(Boolean).length === 0)
  w.destroy()
}

self.whenReady().then(async () => {
  const part = process.env.TC_VOICE_PART
  if (part !== 'page') try { await inTheApp() } catch (e) { ok('one-voice.talk.0 the app was driven to the end', false, String(e?.stack ?? e)) }
  if (part !== 'app') try { await byItself() } catch (e) { ok('one-voice.talk.00 the page was driven to the end', false, String(e?.stack ?? e)) }
  clearTimeout(watchdog)
  const bad = results.filter((r) => !r.pass)
  done = true
  console.log(`\n${results.length - bad.length}/${results.length} passed`)
  process.exit(bad.length === 0 ? 0 : 1)
})
